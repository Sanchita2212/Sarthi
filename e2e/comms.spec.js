import { test, expect } from '@playwright/test';

test('AI Comms workspace renders and creates a template draft locally', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/messages');
  await expect(page.getByRole('heading', { name: 'AI Comms', exact: true })).toBeVisible();
  await expect(page.getByTestId('comms-demo-indicator')).toContainText('DEMO');
  await page.getByRole('button', { name: 'Create communication draft' }).click();
  await page.getByLabel('Context type').selectOption('beneficiary');
  await page.getByLabel('Source record').selectOption('1');
  await page.getByRole('button', { name: 'Generate draft' }).click();
  await expect(page.getByRole('heading', { name: 'Message preview' })).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText(/CM-/).first()).toBeVisible();
});
