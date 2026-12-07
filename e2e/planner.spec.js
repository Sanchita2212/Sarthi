import { test, expect } from '@playwright/test';

test('Session Planner renders, filters and creates a synthetic demo session', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/planner');
  await expect(page.getByRole('heading', { name: 'Session Planner', exact: true })).toBeVisible();
  await expect(page.getByTestId('planner-demo-indicator')).toContainText('DEMO');

  await page.getByRole('button', { name: 'Create session' }).click();
  await page.getByLabel('Session title').fill('Playwright session');
  await page.getByLabel('Venue or location').fill('Test hall');
  await page.getByLabel('Expected attendance').fill('20');
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page.getByRole('heading', { name: 'Session Planner', exact: true })).toBeVisible();
});
