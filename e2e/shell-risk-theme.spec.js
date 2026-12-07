import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';
import { assessRisk } from '../src/domain/risk.js';
import { withFeedbackRisk } from '../src/domain/feedback.js';

const readState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')));

test('brand returns to Today and theme choice survives refresh', async ({ page }) => {
  await page.goto('/#/risk');
  await page.getByRole('link', { name: /Sarthi.*Magic Bus/ }).first().click();
  await expect(page.getByRole('heading', { name: en.todayTitle })).toBeVisible();

  const toggle = page.locator('.theme-toggle');
  const initialPressed = await toggle.getAttribute('aria-pressed');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', initialPressed === 'true' ? 'false' : 'true');
  const selectedTheme = await page.locator('html').getAttribute('data-theme');
  expect(selectedTheme).toBe(initialPressed === 'true' ? 'light' : 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', selectedTheme);
  await expect(page.locator('.theme-toggle')).toHaveAttribute('aria-pressed', initialPressed === 'true' ? 'false' : 'true');
});

test('Risk Board search, horizontal category filters and community filter compose', async ({ page }) => {
  await page.goto('/#/risk');
  const state = await readState(page);
  const enriched = withFeedbackRisk(state, Date.now());
  const beneficiary = enriched.find((b) => {
    const risk = assessRisk(b, Date.now());
    return !b.d && (risk.level === 'High' || risk.level === 'Medium') && risk.reasons.length > 0;
  });
  expect(beneficiary).toBeTruthy();

  const search = page.getByLabel(en.riskSearchLabel);
  await search.fill(beneficiary.n);
  await page.getByRole('button', { name: en.riskSearchButton }).click();
  let card = page.getByTestId('risk-person-card').filter({ hasText: beneficiary.n });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(en.riskWhy);

  const level = assessRisk(beneficiary, Date.now()).level;
  await page.getByRole('tab', { name: level === 'High' ? en.riskFilterHigh : en.riskFilterMedium }).click();
  card = page.getByTestId('risk-person-card').filter({ hasText: beneficiary.n });
  await expect(card).toHaveAttribute('data-risk-level', level);
  await page.getByLabel(en.riskCommunityFilter).selectOption(String(beneficiary.c));
  await expect(card).toHaveCount(1);
  await expect(page.getByRole('tablist', { name: en.riskCategories }).getByRole('tab')).toHaveCount(5);
});

test('mobile theme button and Risk Board controls remain in the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/risk');
  const layout = await page.evaluate(() => {
    const theme = document.querySelector('.theme-toggle').getBoundingClientRect();
    const search = document.querySelector('.risk-search-input button').getBoundingClientRect();
    return {
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      themeRight: theme.right,
      themeBottom: theme.bottom,
      viewportHeight: innerHeight,
      searchRight: search.right,
    };
  });
  expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.themeRight).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.themeBottom).toBeLessThanOrEqual(layout.viewportHeight - 56);
  expect(layout.searchRight).toBeLessThanOrEqual(layout.viewportWidth);
  await expect(page.getByRole('tablist', { name: en.riskCategories })).toBeVisible();
});

test('mobile navigation drawer opens, closes and routes with keyboard support', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/today');
  const trigger = page.locator('#menuBtn');
  await expect(trigger).toHaveAccessibleName(en.openNavigation);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(page.getByRole('button', { name: en.closeNavigation }).first()).toBeVisible();
  await expect(trigger).toHaveAccessibleName(en.closeNavigation);
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.sidebar-close')).toBeFocused();
  const drawer = await page.locator('#sb').boundingBox();
  expect(drawer.width).toBeLessThanOrEqual(375 * 0.82);

  await page.locator('#sb .br').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#sb a').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sb .br')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toHaveAccessibleName(en.openNavigation);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.locator('.menu-backdrop').click({ position: { x: 350, y: 300 } });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await page.locator('#sb').getByRole('link', { name: en.navRisk }).click();
  await expect(page).toHaveURL(/#\/risk$/);
  await expect(page.getByRole('heading', { name: en.navRisk, exact: true })).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('mobile theme switch and modal remain keyboard accessible in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/feedback');
  const themeToggle = page.locator('.theme-toggle');
  await expect(themeToggle).toHaveAttribute('aria-label', en.themeSwitchDark);
  await page.locator('#menuBtn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sb')).not.toHaveAttribute('aria-hidden', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sb')).toHaveAttribute('aria-hidden', 'true');
  await themeToggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(themeToggle).toHaveAttribute('aria-label', en.themeSwitchLight);
  await page.locator('#menuBtn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sb')).not.toHaveAttribute('aria-hidden', 'true');
  await page.keyboard.press('Escape');
  await themeToggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const addButton = page.getByRole('button', { name: en.fb_add });
  await addButton.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: en.fb_add });
  await expect(dialog).toBeVisible();
  const focusable = dialog.locator('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]');
  const count = await focusable.count();
  expect(count).toBeGreaterThan(1);
  await focusable.first().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(focusable.last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(focusable.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(addButton).toBeFocused();
});
