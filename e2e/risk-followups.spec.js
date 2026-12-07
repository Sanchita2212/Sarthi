import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';
import { feedbackRiskSignals } from '../src/domain/feedback.js';
import { assessRisk } from '../src/domain/risk.js';

const modal = (page) => page.locator('.modal-card');
const readState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));

test('Safety risk, the three-concern cap and conditional follow-ups update in the browser', async ({ page }) => {
  await page.goto('/#/feedback');
  const initial = await readState(page), now = Date.now();
  const child = initial.beneficiaries.find((b) =>
    !b.d &&
    assessRisk(b, now).score === 2 &&
    !feedbackRiskSignals(initial.feedback, now).has(b.id) &&
    !initial.feedback.some((f) => f.b === b.id && ['Undecided', 'Refused', 'Safety concern'].includes(f.o))
  );
  expect(child).toBeTruthy();

  const add = async (category, outcome, suffix) => {
    await page.getByRole('button', { name: en.fb_add }).click();
    await page.getByLabel(en.vl_searchBeneficiary).fill(child.n.slice(0, 6));
    await modal(page).getByRole('combobox').first().selectOption(String(child.id));
    await modal(page).getByLabel(en.fb_category).selectOption(category);
    await modal(page).getByLabel(en.fb_outcome).selectOption(outcome);
    await modal(page).getByLabel(en.fb_notes).fill(`Browser risk QA ${suffix} ${Date.now()}`);
    await modal(page).getByRole('button', { name: en.fb_save }).click();
  };
  const openFollowups = async (reason) => {
    const s = await readState(page);
    return s.followups.filter((f) => f.bid === child.id && f.reason === reason && f.state === 'open');
  };

  await add('safety', 'Safety concern', 'safety');
  expect(feedbackRiskSignals((await readState(page)).feedback, Date.now()).get(child.id).points).toBe(1);
  expect(await openFollowups('safety')).toHaveLength(1);
  expect((await openFollowups('safety'))[0].priority).toBe('High');

  await add('transport', 'Refused', 'transport');
  expect(await openFollowups('transport')).toHaveLength(1);
  expect((await openFollowups('transport'))[0].priority).toBe('Medium');
  await add('timing', 'Undecided', 'timing-one');
  expect(await openFollowups('timing')).toHaveLength(0);

  await page.goto('/#/risk');
  const personCard = page.getByTestId('risk-person-card').filter({ hasText: child.n });
  await expect(personCard).toContainText(child.n);
  await expect(personCard).toContainText('unresolved safety concern in feedback');
  await expect(personCard).toContainText(en.riskWhy);

  await page.goto('/#/feedback');
  await add('timing', 'Refused', 'timing-two');
  expect(await openFollowups('timing')).toHaveLength(1);
  await add('safety', 'Safety concern', 'safety-duplicate-followup');
  expect(await openFollowups('safety')).toHaveLength(1);
  expect(feedbackRiskSignals((await readState(page)).feedback, Date.now()).get(child.id).points).toBe(2);

  const stateBeforeResolve = await readState(page);
  const safetyFeedback = stateBeforeResolve.feedback.find((f) => f.b === child.id && f.cat === 'safety' && f.o === 'Safety concern');
  await page.getByLabel(en.fb_fSearch).fill(safetyFeedback.fid);
  await page.getByTestId('fb-row').first().getByRole('button', { name: en.fb_details }).click();
  await modal(page).getByRole('button', { name: en.fb_resolve }).click();
  await modal(page).getByRole('button', { name: en.fb_resolve }).first().click();
  expect(feedbackRiskSignals((await readState(page)).feedback, Date.now()).get(child.id).points).toBe(1);

  await page.goto('/#/risk');
  const updatedPersonCard = page.getByTestId('risk-person-card').filter({ hasText: child.n });
  await expect(updatedPersonCard).toContainText(child.n);
  await expect(updatedPersonCard).not.toContainText('unresolved safety concern in feedback');
});
