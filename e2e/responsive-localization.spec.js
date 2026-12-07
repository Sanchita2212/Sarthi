import { test, expect } from '@playwright/test';
import en from '../src/i18n/locales/en.js';
import hi from '../src/i18n/locales/hi.js';
import mr from '../src/i18n/locales/mr.js';

const modal = (page) => page.locator('.modal-card');

test('Feedback form and details remain reachable at mobile size in English, Hindi and Marathi', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/feedback');

  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: locale.navFeedback, exact: true })).toBeVisible();
    await expect(page.getByTestId('demo-indicator')).toContainText(locale.demoMode);
    await expect(page.getByTestId('demo-indicator')).toContainText(locale.demoNotice);
    await expect(page.locator('main > p.mut').filter({ hasText: 'DEMO / SYNTHETIC' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.getByRole('button', { name: locale.fb_add }).click();
    const box = await modal(page).boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(667);
    await expect.poll(() => modal(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const saveButton = modal(page).getByRole('button', { name: locale.fb_save });
    await saveButton.scrollIntoViewIfNeeded();
    await expect(saveButton).toBeInViewport();
    await modal(page).getByRole('button', { name: locale.cancel }).click();

    await page.getByTestId('fb-row').first().getByRole('button', { name: locale.fb_details }).click();
    const details = modal(page);
    const detailsBox = await details.boundingBox();
    expect(detailsBox.y + detailsBox.height).toBeLessThanOrEqual(667);
    const closeButton = details.getByRole('button', { name: locale.fb_close });
    await closeButton.scrollIntoViewIfNeeded();
    await expect(closeButton).toBeInViewport();
    await closeButton.click();
  }
});

test('demo reset confirmation is localized and the indicator itself does not reset data', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await page.goto('/#/feedback');
  for (const [label, locale] of [['EN', en], ['हिन्दी', hi], ['मराठी', mr]]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const indicator = page.getByTestId('demo-indicator');
    await expect(indicator).toContainText(locale.demoNotice);
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback.length);
    await indicator.getByText(locale.demoNotice).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback.length)).toBe(before);
    await indicator.getByRole('button', { name: locale.resetDemo }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(locale.resetDemoConfirm);
    await dialog.getByRole('button', { name: locale.cancel }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sarthi_state_v1')).feedback.length)).toBe(before);
  }
});

test('dark mode keeps readable text contrast and modal content scrollable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 667 });
  await page.goto('/#/feedback');
  await expect(page.getByRole('heading', { name: en.navFeedback, exact: true })).toBeVisible();
  const colors = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const card = getComputedStyle(document.querySelector('main .card'));
    return { bodyText: body.color, bodyBg: body.backgroundColor, cardText: card.color, cardBg: card.backgroundColor };
  });
  expect(colors.bodyText).not.toBe(colors.bodyBg);
  expect(colors.cardText).not.toBe(colors.cardBg);
  await page.getByRole('button', { name: en.fb_add }).click();
  const card = modal(page);
  const dimensions = await card.evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, height: el.clientHeight, contentHeight: el.scrollHeight }));
  expect(dimensions.bottom).toBeLessThanOrEqual(667);
  expect(dimensions.contentHeight).toBeGreaterThan(dimensions.height);
});

test('shared layout fits desktop, tablet and mobile viewports across core screens', async ({ page }) => {
  const viewports = [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
  ];
  const routes = ['today', 'dashboard', 'people', 'risk', 'followups', 'communities', 'attendance', 'field', 'feedback', 'map', 'team', 'planner', 'messages', 'reports', 'kb', 'intelligence'];
  test.setTimeout(60_000);
  await page.route('https://**/*', (route) => route.abort());

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      await page.goto(`/#/${route}`);
      const main = page.locator('main');
      await expect(main.locator('h1')).toBeVisible();
      const layout = await page.evaluate(() => {
        const mainRect = document.querySelector('main').getBoundingClientRect();
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          mainLeft: mainRect.left,
          mainRight: mainRect.right,
        };
      });
      expect(layout.scrollWidth, `${route} overflows at ${viewport.width}px`).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.mainLeft, `${route} starts outside the viewport`).toBeGreaterThanOrEqual(0);
      expect(layout.mainRight, `${route} content extends outside the viewport at ${viewport.width}px`).toBeLessThanOrEqual(layout.clientWidth);
      if (viewport.width >= 820) {
        const sidebar = await page.locator('#sb').boundingBox();
        expect(sidebar, `${route} sidebar is not visible at ${viewport.width}px`).not.toBeNull();
        expect(sidebar.x, `${route} sidebar is offscreen at ${viewport.width}px`).toBe(0);
      } else {
        await expect(page.locator('#sb')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.getByRole('button', { name: en.openNavigation })).toBeVisible();
      }
      if (route === 'feedback' && viewport.width === 1440) {
        await expect(page.locator('main label').first()).toBeVisible();
        await expect(page.locator('main input').first()).toBeVisible();
        const typeScale = await page.evaluate(() => ({
          title: parseFloat(getComputedStyle(document.querySelector('main h1')).fontSize),
          label: parseFloat(getComputedStyle(document.querySelector('main label')).fontSize),
          control: parseFloat(getComputedStyle(document.querySelector('main input')).minHeight),
        }));
        expect(typeScale.title).toBeGreaterThanOrEqual(24);
        expect(typeScale.label).toBeGreaterThanOrEqual(14);
        expect(typeScale.control).toBeGreaterThanOrEqual(44);
      }
    }
  }
});

test('Field Map, Feedback filters and Risk Board controls fit narrow viewports', async ({ page }) => {
  await page.route('https://**/*', (route) => route.abort());
  for (const viewport of [{ width: 768, height: 1024 }, { width: 375, height: 667 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/#/map');
    const map = page.locator('.leaflet-container');
    await expect(map).toBeVisible();
    const mapBox = await map.boundingBox();
    expect(mapBox.width).toBeLessThanOrEqual(viewport.width);
    expect(mapBox.height).toBeGreaterThanOrEqual(320);
    await expect(page.locator('.leaflet-control-zoom-in')).toBeVisible();

    await page.goto('/#/feedback');
    const feedbackControls = await page.locator('main details.card .row').boundingBox();
    expect(feedbackControls.x + feedbackControls.width).toBeLessThanOrEqual(viewport.width);
    await expect(page.getByLabel(en.fb_fSearch)).toBeVisible();

    await page.goto('/#/risk');
    await expect(page.getByRole('tablist', { name: en.riskCategories })).toBeVisible();
    const riskControls = await page.locator('.risk-controls').boundingBox();
    expect(riskControls.x + riskControls.width).toBeLessThanOrEqual(viewport.width);
  }
});
