import { test, expect } from '@playwright/test';

test('Workshop keeps the configured bin open while editing labels', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="#storehouse"]').click();
  const storage = page.frameLocator('iframe[title="Storehouse"]');
  await expect(storage.locator('#measure')).toContainText('46.25 mm', { timeout: 20000 });
  await page.locator('header a[href="#gridclick"]').click();
  const grid = page.frameLocator('iframe[src="/gridclick/"]');
  await expect(grid.getByRole('progressbar')).toBeVisible();
  await grid.locator('#cancel').click();
  await expect(grid.getByRole('progressbar')).toBeHidden();
  await page.locator('header [href="#bins"]').click();
  const bin = page.frameLocator('iframe[title="Bins"]');
  await expect(bin.locator('#status')).toContainText('Ready', { timeout: 20000 });
  await bin.locator('#width').fill('3');
  await expect(bin.locator('#status')).toContainText('Ready', { timeout: 20000 });
  await bin.locator('#planner').click();
  await expect(page.locator('iframe[title="Labels"]')).toBeVisible();
  await page.locator('header [href="#bins"]').click();
  await expect(bin.locator('#width')).toHaveValue('3');
  await expect(bin.locator('#measure')).toContainText('125.');
  await page.setViewportSize({ width: 320, height: 720 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await expect(bin.locator('#stl')).toBeInViewport();
});

test('the integrated planner and optimizer load under the dashboard', async ({ page }) => {
  await page.goto('/#labels');
  const labels = page.frameLocator('iframe[src="/labels/"]');
  await expect(labels.getByRole('heading', { name: 'Label planner' })).toBeVisible();
  expect((await page.request.get('/api/labels')).status()).toBe(404);
  await page.locator('header [href="#kerfpath"]').click();
  await expect(page.frameLocator('iframe[src="/cut-optimizer/"]').locator('#project-picker')).toBeVisible();
});
