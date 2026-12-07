import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';

test('Knowledge Base search, detail, Q&A and mobile layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/kb');
  await expect(page.getByRole('heading', { name: en.navKB, exact: true })).toBeVisible();
  await expect(page.getByTestId('knowledge-demo-indicator')).toContainText(en.kbSyntheticLabel);

  await page.getByLabel(en.kbSearchLabel).fill('rainy season');
  await expect(page.getByRole('heading', { name: /Rainy Season Session Plan/ })).toBeVisible();

  await page.getByLabel(en.kbSearchLabel).fill('');
  await page.getByLabel(en.kbCategoryLabel).selectOption('Safeguarding');
  await expect(page.getByRole('heading', { name: /Safeguarding Escalation Steps/ })).toBeVisible();

  await page.getByRole('button', { name: /Safeguarding Escalation Steps/ }).click();
  await expect(page.getByRole('dialog', { name: en.kbDocumentDetails })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: en.kbClearFilters }).click();
  await page.getByLabel(en.kbQuestionLabel).fill('How do safety concerns escalate?');
  await page.getByRole('button', { name: en.kbFindEvidence }).click();
  await expect(page.getByRole('heading', { name: en.kbSources })).toBeVisible();

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
});
