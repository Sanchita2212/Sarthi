import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';
import hi from '../src/i18n/locales/hi.js';
import mr from '../src/i18n/locales/mr.js';

test('Intelligence dashboard filters records and opens evidence on mobile in all locales', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/intelligence');

  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: locale.navIntelligence, exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const search = page.getByLabel(locale.intelSearchBeneficiary);
    await search.fill('Sana Shaikh');
    const row = page.getByTestId('intelligence-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Sana Shaikh');
    await row.getByRole('button', { name: locale.intelInspectEvidence }).click();

    const dialog = page.getByRole('dialog', { name: locale.intelEvidenceTitle });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(locale.intelAttendanceEvidence);
    await expect(dialog).toContainText('AR-');
    const bounds = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: element.clientHeight, contentHeight: element.scrollHeight };
    });
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(667);
    expect(bounds.contentHeight).toBeGreaterThanOrEqual(bounds.height);
    await dialog.getByRole('button', { name: locale.close }).click();
  }
});

test('Intelligence dashboard renders community and mobilizer indicators without ranking', async ({ page }) => {
  await page.goto('/#/intelligence');
  await expect(page.getByRole('heading', { name: en.opCommunityHealthTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: en.opMobilizerOperationsTitle })).toBeVisible();
  await expect(page.getByRole('list', { name: en.intelEngagementDistribution })).toHaveCount(4);
  await expect(page.getByText(en.intelCompletedVisits).first()).toBeVisible();
  await expect(page.getByText(/productivity|ranked|top mobilizer/i)).toHaveCount(0);
});

test('community and mobilizer operational evidence remains usable on mobile in all locales', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/intelligence');

  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const communityFilter = page.getByLabel(locale.opFilterCommunity);
    await communityFilter.selectOption({ index: 1 });
    const communityCard = page.locator('.intelligence-community-card').first();
    await communityCard.getByTestId('operational-community-evidence').click();
    const communityEvidence = page.getByRole('dialog', { name: new RegExp(locale.opCommunityEvidenceTitle.split(' · ')[0]) });
    await expect(communityEvidence).toContainText(locale.opSectionParticipation);
    await expect(communityEvidence).toContainText(locale.opComparedPeriods.split(' · ')[0]);
    await expect(communityEvidence.locator('.operational-evidence-row').first()).toBeVisible();
    const communityBounds = await communityEvidence.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: element.clientHeight, contentHeight: element.scrollHeight };
    });
    expect(communityBounds.top).toBeGreaterThanOrEqual(0);
    expect(communityBounds.bottom).toBeLessThanOrEqual(667);
    await communityEvidence.getByRole('button', { name: locale.close }).click();

    await page.getByLabel(locale.opFilterCommunity).selectOption('');
    await page.getByLabel(locale.opFilterMobilizer).selectOption({ index: 1 });
    const mobilizerRow = page.locator('.intelligence-mobilizer-row').first();
    await mobilizerRow.getByTestId('operational-mobilizer-evidence').click();
    const mobilizerEvidence = page.getByRole('dialog', { name: new RegExp(locale.opMobilizerEvidenceTitle.split(' · ')[0]) });
    await expect(mobilizerEvidence).toContainText(locale.opSectionAssignmentCoverage);
    await expect(mobilizerEvidence).toContainText(locale.opSectionFieldActivity);
    await expect(mobilizerEvidence).toContainText(locale.opComparedPeriods.split(' · ')[0]);
    const mobilizerBounds = await mobilizerEvidence.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: element.clientHeight, contentHeight: element.scrollHeight };
    });
    expect(mobilizerBounds.top).toBeGreaterThanOrEqual(0);
    expect(mobilizerBounds.bottom).toBeLessThanOrEqual(667);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await mobilizerEvidence.getByRole('button', { name: locale.close }).click();
  }
});

test('community health and evidence dialog remain readable in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/intelligence');
  const badge = page.locator('.community-health-badge').first();
  await expect(badge).toBeVisible();
  const badgeColors = await badge.evaluate((element) => {
    const style = getComputedStyle(element);
    return { text: style.color, background: style.backgroundColor };
  });
  expect(badgeColors.text).not.toBe(badgeColors.background);

  await page.locator('.intelligence-community-card').first().getByTestId('operational-community-evidence').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const dialogColors = await dialog.evaluate((element) => {
    const style = getComputedStyle(element);
    return { text: style.color, background: style.backgroundColor };
  });
  expect(dialogColors.text).not.toBe(dialogColors.background);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('recommendation review workflow is localized and retains its history', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/intelligence');
  await expect(page.getByTestId('recommendation-card').first()).toBeVisible({ timeout: 20_000 });

  let firstAcceptedId;
  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const newRecommendation = page.locator('[data-testid="recommendation-card"][data-status="New"]').first();
    await expect(newRecommendation).toBeVisible();
    const recommendationId = await newRecommendation.getAttribute('data-recommendation-id');
    firstAcceptedId = firstAcceptedId || recommendationId;
    const category = await newRecommendation.getAttribute('data-category');
    const card = page.locator(`[data-recommendation-id="${recommendationId}"]`);
    await expect(card).toContainText(locale[`recTitle_${category}`]);
    await card.getByRole('button', { name: locale.recViewEvidence }).click();
    const evidence = page.getByRole('dialog', { name: locale.recEvidenceTitle });
    await expect(evidence.locator('.intelligence-evidence-row').first()).toBeVisible();
    const bounds = await evidence.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: element.clientHeight, contentHeight: element.scrollHeight };
    });
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(667);
    await evidence.getByRole('button', { name: locale.close }).click();
    await card.getByRole('button', { name: locale.recMarkReviewed }).click();
    await expect(card).toHaveAttribute('data-status', 'Reviewed');
    await card.getByRole('button', { name: locale.recAccept }).click();
    await expect(card).toHaveAttribute('data-status', 'Accepted');
  }

  const accepted = page.locator(`[data-recommendation-id="${firstAcceptedId}"]`);
  await accepted.getByRole('button', { name: mr.recComplete }).click();
  await expect(accepted).toHaveAttribute('data-status', 'Completed');
  await accepted.getByRole('button', { name: mr.recViewHistory }).click();
  const history = page.getByRole('dialog', { name: mr.recReviewHistory });
  await expect(history).toContainText(mr.recAction_reviewed);
  await expect(history).toContainText(mr.recAction_accepted);
  await expect(history).toContainText(mr.recAction_completed);
  await history.getByRole('button', { name: mr.close }).click();
  await expect.poll(() => page.evaluate((id) => {
    const saved = JSON.parse(localStorage.getItem('sarthi_state_v1'));
    return saved?.recommendations?.find((item) => item.id === id)?.status;
  }, firstAcceptedId)).toBe('Completed');
  const savedRecommendationCount = await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).recommendations.length);
  await page.reload();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).recommendations.length)).toBe(savedRecommendationCount);
  const persisted = page.locator(`[data-recommendation-id="${firstAcceptedId}"]`);
  await expect(persisted).toHaveAttribute('data-status', 'Completed');
  await persisted.getByRole('button', { name: mr.recViewEvidence }).click();
  await expect(page.getByRole('dialog', { name: mr.recEvidenceTitle }).locator('.intelligence-evidence-row').first()).toBeVisible();
  await page.getByRole('dialog', { name: mr.recEvidenceTitle }).getByRole('button', { name: mr.close }).click();
  await persisted.getByRole('button', { name: mr.recViewHistory }).click();
  await expect(page.getByRole('dialog', { name: mr.recReviewHistory })).toContainText(mr.recAction_completed);
});
