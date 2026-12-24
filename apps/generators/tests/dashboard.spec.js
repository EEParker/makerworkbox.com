import { test, expect } from '@playwright/test';

test('Workshop keeps the configured bin open while editing labels', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main img')).toHaveCount(4);
  await expect.poll(() => page.locator('main img').evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true);
  await page.locator('main a[href="#storehouse"]').click();
  await expect(page.locator('header button:not(#workbox), header [target=_blank]')).toHaveCount(0);
  await expect(page.locator('header nav')).toBeInViewport();
  const storage = page.frameLocator('iframe[title="Storehouse"]');
  await expect(storage.locator('#measure')).toContainText('49.25 mm', { timeout: 20000 });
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

test('About explains local processing and temporary transfers', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'What are you making?'})).toBeVisible();
  await page.getByRole('link', {name:'About'}).click();
  const about = page.frameLocator('iframe[title="About"]');
  await expect(about.getByText('Your browser does the work')).toBeVisible();
  await expect(about.getByText(/five minutes/)).toBeVisible();
  await expect(about.getByText('Credits and source')).toBeVisible();
});

test('the integrated planner and optimizer load under the dashboard', async ({ page }) => {
  await page.goto('/#labels');
  const labels = page.frameLocator('iframe[src="/labels/"]');
  await expect(labels.getByRole('heading', { name: 'Label planner' })).toBeVisible();
  expect((await page.request.get('/api/labels')).status()).toBe(404);
  await page.locator('header [href="#kerfpath"]').click();
  await expect(page.frameLocator('iframe[src="/cut-optimizer/"]').locator('#project-picker')).toBeVisible();
});

test('system theme and saved changes follow every open tool', async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/')
  const theme = page.getByLabel('Color theme')
  await expect(theme).toHaveValue('system')
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  await page.emulateMedia({colorScheme:'light'})
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
  for (const tool of ['bins','storehouse','labels','gridclick','kerfpath','about']) {
    await page.locator('header [href="#'+tool+'"]').click()
    await expect(page.frameLocator('iframe:not([inert])').locator('html')).toHaveAttribute('data-theme','light')
  }
  await theme.selectOption('dark')
  for(const frame of page.frames())
    await expect(frame.locator('html')).toHaveAttribute('data-theme','dark')
  await page.reload()
  await expect(theme).toHaveValue('dark')
  await theme.selectOption('system')
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
})
