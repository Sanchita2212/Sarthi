import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';

const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));
const modal = (page) => page.locator('.modal-card');

test('Feedback filters, pagination, validation, beneficiary context and CRUD persist', async ({ page }) => {
  await page.goto('/#/feedback');
  await expect(page.getByRole('heading', { name: en.navFeedback, exact: true })).toBeVisible();
  const total = Number(await page.getByTestId('fb-total').innerText());
  const matched = Number((await page.getByTestId('fb-count').innerText()).match(/\d+/)[0]);
  expect(total).toBe(matched);
  const list = page.locator('.card').filter({ has: page.getByRole('heading', { name: en.fb_list }) });
  await expect(page.getByTestId('fb-row')).toHaveCount(25);
  await list.getByRole('button').last().click();
  await expect(page.getByTestId('fb-row')).toHaveCount(50);

  await page.getByLabel(en.fb_fCategory).selectOption('safety');
  await page.getByLabel(en.fb_fOutcome).selectOption('Safety concern');
  const filtered = await state(page);
  const knownSafety = filtered.feedback.find((f) => f.cat === 'safety' && f.o === 'Safety concern' && f.b >= 0);
  expect(knownSafety).toBeTruthy();
  await page.getByLabel(en.fb_fSearch).fill(knownSafety.fid);
  await expect(page.getByTestId('fb-row')).toHaveCount(1);
  await page.getByRole('button', { name: en.fb_clear }).click();
  await expect(page.getByTestId('fb-row')).toHaveCount(25);
  await page.getByLabel(en.fb_fSearch).fill(`missing-${Date.now()}`);
  await expect(page.getByText(en.fb_noResults)).toBeVisible();
  await expect(page.getByTestId('fb-row')).toHaveCount(0);
  await page.getByRole('button', { name: en.fb_clear }).click();

  const s = await state(page);
  const child = s.beneficiaries.find((b) => !b.d && !s.followups.some((f) => f.bid === b.id && f.reason === 'safety' && f.state === 'open'));
  expect(child).toBeTruthy();
  const longNote = `Browser QA long note ${Date.now()}: ${'Guardian described the concern in detail. '.repeat(5)}`;
  await page.getByRole('button', { name: en.fb_add }).click();
  await page.getByLabel(en.vl_searchBeneficiary).fill(child.n.slice(0, 6));
  await modal(page).getByRole('combobox').first().selectOption(String(child.id));
  await expect(modal(page).getByTestId('fb-guardian')).toContainText(s.guardians.find((g) => g.id === child.gid).n);
  await expect(modal(page).getByRole('combobox').nth(1)).toBeDisabled();
  await expect(modal(page).getByRole('combobox').nth(1)).toHaveValue(child.c);
  await modal(page).getByLabel(en.fb_category).selectOption('safety');
  await modal(page).getByLabel(en.fb_outcome).selectOption('Safety concern');
  await modal(page).getByLabel(en.fb_notes).fill(longNote);
  await expect(modal(page).getByTestId('fb-preview')).toContainText(en.fuReason_safety);
  await modal(page).getByRole('button', { name: en.fb_save }).click();
  await expect(page.getByTestId('fb-count')).toContainText('records match');
  await page.reload();

  await page.getByLabel(en.fb_fSearch).fill(longNote);
  const newRow = page.getByTestId('fb-row').filter({ hasText: child.n });
  await expect(newRow).toHaveCount(1);
  await newRow.getByRole('button', { name: en.fb_details }).click();
  await expect(modal(page)).toContainText(longNote);
  await expect(modal(page)).toContainText(en.fuReason_safety);

  await modal(page).getByRole('button', { name: en.fb_edit }).click();
  await modal(page).getByLabel(en.fb_notes).fill(`${longNote} Edited.`);
  await modal(page).getByRole('button', { name: en.fb_saveChanges }).click();
  await newRow.getByRole('button', { name: en.fb_details }).click();
  await expect(modal(page).getByTestId('fb-history').last()).toContainText('Updated');
  await modal(page).getByRole('button', { name: en.fb_resolve }).click();
  await modal(page).getByRole('button', { name: en.fb_resolve }).first().click();
  await newRow.getByRole('button', { name: en.fb_details }).click();
  await expect(modal(page)).toContainText(en.fb_st_resolved);

  await modal(page).getByRole('button', { name: en.fb_edit }).click();
  await modal(page).getByLabel(en.fb_outcome).selectOption('Undecided');
  await modal(page).getByRole('button', { name: en.fb_saveChanges }).click();
  await newRow.getByRole('button', { name: en.fb_details }).click();
  await expect(modal(page)).toContainText(en.fb_st_open);
  await modal(page).getByRole('button', { name: en.fb_delete }).click();
  await modal(page).getByRole('alert').getByRole('button', { name: en.fb_delete }).click();
  await expect(page.getByTestId('fb-row').filter({ hasText: child.n })).toHaveCount(0);

  await page.getByRole('button', { name: en.fb_add }).click();
  await modal(page).getByRole('button', { name: en.fb_save }).click();
  await expect(modal(page).getByRole('alert')).toBeVisible();
});
