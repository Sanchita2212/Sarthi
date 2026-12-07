import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';

const modal = (page) => page.locator('.modal-card');

test('Voice Log feedback is unique, linked both ways, protected from deletion and survives edits', async ({ page }) => {
  await page.goto('/#/field');
  await expect(page.getByRole('heading', { name: en.navVoice, exact: true })).toBeVisible();
  const logText = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('sarthi_state_v1'));
    const b = s.beneficiaries.find((x) => x.n === 'Deepak Jadhav');
    return `Visited ${b.n}'s home in ${s.communities[b.c].n}. Mother worried about safety at night.`;
  });
  await page.getByLabel(en.vl_textLabel).fill(logText);
  await page.getByRole('button', { name: en.vl_extract }).click();
  await expect(page.getByRole('heading', { name: en.vl_reviewTitle })).toBeVisible();
  await page.getByRole('button', { name: en.vl_review }).click();
  await expect(page.getByRole('heading', { name: en.vl_confirmTitle })).toBeVisible();
  await modal(page).getByRole('button', { name: en.vl_confirmBtn }).click();

  const saved = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('sarthi_state_v1'));
    const f = s.feedback.find((x) => x.vlid);
    return { feedbackId: f?.fid, voiceId: f?.vlid, matches: s.feedback.filter((x) => x.vlid === f?.vlid).length, logs: s.voiceLogs.length, originalLog: s.voiceLogs.find((x) => x.id === f?.vlid) };
  });
  expect(saved.feedbackId).toBeTruthy();
  expect(saved.matches).toBe(1);
  expect(saved.logs).toBeGreaterThan(0);

  await page.goto('/#/feedback');
  await page.getByLabel(en.fb_fSearch).fill(saved.feedbackId);
  await page.getByTestId('fb-row').first().getByRole('button', { name: en.fb_details }).click();
  await expect(modal(page).getByTestId('fb-open-voice')).toContainText(saved.voiceId);
  await expect(modal(page).getByRole('button', { name: en.fb_delete })).toHaveCount(0);
  await expect(modal(page)).toContainText(en.fb_deleteLocked);
  await modal(page).getByTestId('fb-open-voice').click();
  await expect(page).toHaveURL(/#\/field\?log=/);
  const entry = page.locator(`[id="${saved.voiceId}"]`);
  await expect(entry).toHaveAttribute('data-focused', 'true');
  await entry.getByTestId('vl-open-feedback').click();
  await expect(page).toHaveURL(new RegExp(`#\\/feedback\\?open=${saved.feedbackId}`));
  await expect(modal(page)).toContainText(saved.feedbackId);

  await modal(page).getByRole('button', { name: en.fb_edit }).click();
  await expect(modal(page).getByLabel(en.fb_source)).toBeDisabled();
  await modal(page).getByLabel(en.fb_notes).fill(`${logText} Edited in Feedback.`);
  await modal(page).getByRole('button', { name: en.fb_saveChanges }).click();
  await page.getByLabel(en.fb_fSearch).fill(saved.feedbackId);
  await page.getByTestId('fb-row').first().getByRole('button', { name: en.fb_details }).click();
  await modal(page).getByRole('button', { name: en.fb_resolve }).click();
  await modal(page).getByRole('button', { name: en.fb_resolve }).first().click();
  const after = await page.evaluate((id) => {
    const s = JSON.parse(localStorage.getItem('sarthi_state_v1'));
    return { feedback: s.feedback.filter((x) => x.vlid === id).length, voice: s.voiceLogs.filter((x) => x.id === id).length, originalLog: s.voiceLogs.find((x) => x.id === id) };
  }, saved.voiceId);
  expect(after).toEqual({ feedback: 1, voice: 1, originalLog: saved.originalLog });
});
