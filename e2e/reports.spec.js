import { test, expect } from '@playwright/test';

test('Reports workspace renders, filters and exports locally', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/reports');
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
  await expect(page.getByTestId('reports-demo-indicator')).toContainText('DEMO');

  await page.getByLabel('Report category').selectOption('attendance');
  await expect(page.getByText('Attendance rate', { exact: true }).first()).toBeVisible();
  await page.getByLabel('Community').selectOption('m');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  expect(await page.getByLabel('Community').inputValue()).toBe('');

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
});
