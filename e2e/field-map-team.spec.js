import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';
import hi from '../src/i18n/locales/hi.js';
import mr from '../src/i18n/locales/mr.js';
import { buildInitialState } from '../src/store/initialState.js';
import { toDateInput } from '../src/domain/dates.js';

test.beforeEach(async ({ page }) => {
  await page.route('https://*.tile.openstreetmap.org/**', (route) => route.abort());
});

test('Field Map renders offline with the synthetic disclaimer and community marker details', async ({ page }) => {
  await page.goto('/#/map');
  await expect(page.getByTestId('field-map')).toBeVisible();
  await expect(page.getByText(en.mapDisclaimer)).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.getByRole('button', { name: `${en.mapSelectCommunity}: Mandala` }).click();
  await expect(page.getByRole('region', { name: en.mapCommunityDetails })).toBeVisible();
  await expect(page.getByText(en.mapBeneficiaryCoverage)).toBeVisible();
});

test('Field Map markers open their popup and details from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/map');
  const marker = page.locator('.leaflet-interactive[role="button"]').first();
  await expect(marker).toHaveAttribute('tabindex', '0');
  await expect(marker).toHaveAttribute('aria-label', /Mandala/);
  await marker.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: en.mapCommunityDetails })).toBeVisible();
  await expect(page.locator('.leaflet-popup')).toBeVisible();
});

test('Team assignment changes are auditable and removal preserves assignment history', async ({ page }) => {
  await page.goto('/#/team');
  await page.getByLabel(en.teamAddMobilizer).selectOption('1');
  await page.getByRole('button', { name: en.teamAssign, exact: true }).click();
  await expect(page.getByText(en.teamAssignmentAdded)).toBeVisible();
  const active = page.locator('#team-assignments .assignment-row');
  const added = active.filter({ hasText: 'Rahul Pawar' });
  await expect(added).toHaveCount(1);
  await added.getByRole('button', { name: en.teamRemoveAssignment }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(en.teamRemoveAssignmentTitle);
  await dialog.getByRole('button', { name: en.teamRemoveAssignment }).click();
  await page.locator('#team-assignments details').locator('summary').click();
  await expect(page.locator('#team-assignments details')).toContainText('Rahul Pawar · Mandala');
  const audit = await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));
  expect(audit.mobilizerAssignments.some((a) => a.mob === 1 && a.community === 'm' && a.endedAt)).toBe(true);
  expect(audit.audit.some((a) => a.action === 'mobilizer.assignment_removed')).toBe(true);
});

test('repeat visit is warned, existing visit details are shown, and explicit confirmation records it', async ({ page }) => {
  const seed = buildInitialState(Date.now());
  const beneficiary = seed.beneficiaries.find((b) => b.n === 'Deepak Jadhav');
  const visits = seed.visits.filter((v) => v.bid === beneficiary.id);
  const visit = visits.find((v) => visits.some((other) => other.mob !== v.mob));
  const existing = visits.find((other) => other.mob !== visit.mob);
  const repeat = { ...visit, mob: existing.mob, res: 'Met guardian' };
  await page.goto('/#/team');
  await page.getByRole('button', { name: en.teamRecordVisit }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(en.teamBeneficiary).selectOption(String(repeat.bid));
  await dialog.getByLabel(en.teamMobilizer).selectOption(String(repeat.mob));
  await dialog.getByLabel(en.teamVisitType).selectOption(repeat.type);
  await dialog.getByLabel(en.teamVisitOutcome).selectOption(repeat.res);
  await dialog.getByLabel(en.teamVisitDate).fill(toDateInput(repeat.ts));
  await dialog.getByRole('button', { name: en.teamSaveVisit }).click();
  await expect(dialog.getByRole('alert')).toContainText(en.teamDuplicateVisitTitle);
  await expect(dialog.getByRole('alert')).toContainText('Deepak Jadhav');
  await expect(dialog.getByRole('alert')).toContainText(seed.mobilizers.find((m) => m.i === visit.mob).n);
  await dialog.getByRole('button', { name: en.teamConfirmRepeatVisit }).click();
  await expect(page.getByText(en.teamVisitSaved)).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));
  expect(saved.visits).toHaveLength(seed.visits.length + 1);
  expect(saved.visits.at(-1)).toMatchObject({ bid: repeat.bid, mob: repeat.mob, type: repeat.type, res: repeat.res });
});

test('map and team remain localized and fit a short mobile viewport in all supported languages', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/#/map');
  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByText(locale.mapDisclaimer)).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/#/team');
    await expect(page.getByRole('heading', { name: locale.navTeam, exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const body = await page.evaluate(() => ({ text: getComputedStyle(document.body).color, background: getComputedStyle(document.body).backgroundColor }));
    expect(body.text).not.toBe(body.background);
    await page.goto('/#/map');
  }
});
