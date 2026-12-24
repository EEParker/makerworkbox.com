import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { test, expect } from '@playwright/test';
test.use({ hasTouch: true, viewport: { width: 375, height: 812 }, isMobile: true });
test('draw resize move with touch and return to the planner', async ({ page }, info) => {
  await page.goto('/');
  await page.tap('header a[href="#planner"]');
  const grid = page.locator('#wb-board');
  await grid.scrollIntoViewIfNeeded();
  const c = await page.context().newCDPSession(page);
  async function drag(from, to) {
    const { x, y, width, height } = await grid.boundingBox();
    for (let j = 0; j <= 6; j++) {
      const at = (i) => from[i] + ((to[i] - from[i]) * j) / 6;
      await c.send('Input.dispatchTouchEvent', {
        type: j ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x + (width * at(0)) / 10, y: y + (height * at(1)) / 7 }],
      });
    }
    // Pause at the target so Chromium treats this as a deliberate drop, not a fling.
    await page.waitForTimeout(120);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await drag([2.5, 1.5], [0.5, 0.5]);
  await expect(grid.locator('.chosen')).toHaveText('3 × 2');
  await drag([2.8, 1.8], [3.5, 2.5]);
  await expect(grid.locator('.chosen')).toHaveText('4 × 3');
  await drag([0.5, 0.5], [2.5, 1.5]);
  await expect(page.getByLabel('Add at column 1 row 1', { exact: true })).toBeVisible();
  await drag([0.5, 0.5], [4.5, 3.5]);
  await expect(grid.locator('.tile')).toHaveCount(1);
  await c.detach();
  await page.selectOption('#scoops', '1');
  await page.locator('#edit').scrollIntoViewIfNeeded();
  await page.tap('#edit');
  const app = page.frameLocator('iframe[title=Bins]');
  await expect(app.locator('[name=scoop]')).toBeChecked();
  await app.locator('#width').fill('3');
  await app.locator('#columns').fill('2');
  await app.getByText('Return to layout').tap();
  await expect(grid.locator('.chosen')).toHaveText('3 × 3');
  await page.tap('#edit');
  await expect(app.locator('#columns')).toHaveValue('2');
});
test('rotated case sections and shared settings', async ({ page }, info) => {
  await page.goto('/#planner');
  await page.selectOption('#system', 'high');
  await expect(page.locator('#summary')).toContainText('48 empty');
  await page.selectOption('#label-type', 'snap');
  await page.selectOption('#scoops', '18');
  await page.locator('#left button').first().dragTo(page.locator('#left button').nth(1));
  await expect(page.locator('#left .tile')).toHaveText('1 × 2');
  await page.locator('#right button').first().dragTo(page.locator('#right button').nth(2));
  await expect(page.locator('#right .tile')).toHaveText('2 × 1');
  await page.reload();
  await expect(page.locator('#summary')).toContainText('44 empty');
  await page.locator('#left .tile').tap();
  await page.screenshot({ path: info.outputPath('hf.png') });
  await page.click('#edit');
  const app = page.frameLocator('iframe[title=Storehouse]');
  await expect(app.locator('[name=scoop]')).toHaveValue('18');
  await expect(app.locator('[name=label]')).toHaveValue('v2');
  await expect(app.locator('#depth')).toHaveValue('2');
  await app.locator('#across').fill('1');
  await app.getByText('Return to layout').tap();
  await expect(page.locator('#left .chosen')).toHaveText('1 × 2');
});
test('two-color shelf reaches the designer and print queue', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.text().includes('Shader Error')) errors.push(m.text());
  });
  await page.goto('/#planner');
  await page.selectOption('#system', 'high');
  await page.selectOption('#label-type', 'adhesive');
  await page.selectOption('[name=paint]', 'shelf');
  await page.click('#add');
  await page.click('#edit');
  const app = page.frameLocator('iframe[title=Storehouse]');
  await expect(app.locator('[name=paint]')).toHaveValue('shelf');
  await app.locator('[name=ledge]').selectOption('custom');
  await app.locator('[name=customTape]').fill('15');
  await expect(app.locator('#status')).toContainText('Ready', { timeout: 15000 });
  await page.screenshot({ path: info.outputPath('color.png') });
  await app.getByText('Return to layout').click();
  await page.click('#edit');
  await expect(app.locator('[name=ledge]')).toHaveValue('custom');
  await expect(app.locator('[name=customTape]')).toHaveValue('15');
  await app.getByText('Return to layout').click();
  await page.click('#batch');
  await page.click('#build-batch');
  await expect(page.locator('#result strong')).toBeVisible({ timeout: 15000 });
  const event = page.waitForEvent('download');
  await page.click('#result .primary');
  const files = unzipSync(readFileSync(await (await event).path()));
  const config = strFromU8(files['Metadata/model_settings.config']);
  expect(config).toContain('key="extruder" value="2"');
  expect(JSON.parse(strFromU8(files['Metadata/project_settings.config'])).filament_colour).toEqual([
    '#FFFFFF',
    '#2854BF',
  ]);
  expect(strFromU8(files['3D/3dmodel.model']).match(/<component objectid/g)).toHaveLength(2);
  expect(errors).toEqual([]);
});
test('custom socket widths and corrected divider counts survive a round trip', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add');
  await page.fill('#bw', '2');
  await page.fill('#caption', 'Parts');
  await page.click('#edit');
  const app = page.frameLocator('iframe[title=Bins]');
  await app.locator('#columns').fill('2');
  await app.locator('#units').fill('2');
  await app.getByText('Return to layout').click();
  await page.click('#copy');
  await page.fill('#bw', '1');
  await page.click('#edit');
  await expect(app.locator('#columns')).toHaveValue('1');
  await app.getByText('Return to layout').click();
  await page.click('#labels');
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem('makerworkbox.labels.v1') || '{}')
          .labels?.slice(-2)
          .map((l) => l.width_u),
      ),
    )
    .toEqual([2, 1]);
});
