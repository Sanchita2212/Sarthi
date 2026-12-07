import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';

test('legacy saved feedback migrates, persists on refresh, and is backed up before demo reset', async ({ page }) => {
  await page.goto('/#/feedback');
  const marker = `Checkpoint 2 saved record ${Date.now()}`;
  await page.evaluate((note) => {
    const key = 'sarthi_state_v1', s = JSON.parse(localStorage.getItem(key));
    s.schemaVersion = 1;
    s.feedback = s.feedback.slice(0, 250).map(({ cat, src, vlid, ...old }) => old);
    s.feedback[0] = { ...s.feedback[0], note };
    delete s.guardians;
    delete s.attendanceSessions;
    delete s.attendanceRecords;
    delete s.followups;
    delete s.riskSnapshots;
    delete s.events;
    delete s.audit;
    localStorage.setItem(key, JSON.stringify(s));
  }, marker);
  await page.reload();
  await expect(page.getByRole('heading', { name: en.navFeedback, exact: true })).toBeVisible();
  const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));
  expect(migrated.schemaVersion).toBe(3);
  expect(migrated.feedback).toHaveLength(250);
  expect(migrated.feedback[0].note).toBe(marker);
  expect(migrated.guardians.length).toBeGreaterThan(0);
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback[0].note)).toBe(marker);

  const demoNotice = page.getByTestId('demo-indicator');
  await expect(demoNotice).toContainText(en.demoNotice);
  await demoNotice.getByText(en.demoNotice).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback[0].note)).toBe(marker);

  await page.getByRole('button', { name: en.resetDemo }).click();
  const resetDialog = page.getByRole('dialog');
  await expect(resetDialog).toContainText(en.resetDemoConfirm);
  await resetDialog.getByRole('button', { name: en.cancel }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback[0].note)).toBe(marker);
  await page.getByRole('button', { name: en.resetDemo }).click();
  await page.getByRole('dialog').getByRole('button', { name: en.resetDemo }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback.length)).toBeGreaterThan(300);
  const reset = await page.evaluate(() => ({
    current: JSON.parse(localStorage.getItem('sarthi_state_v1')),
    backup: JSON.parse(localStorage.getItem('sarthi_state_pre_reset_backup')),
  }));
  expect(reset.backup.feedback[0].note).toBe(marker);
  expect(reset.current.feedback.some((f) => f.note === marker)).toBe(false);
  expect(reset.current.feedback.length).toBeGreaterThan(300);
});
