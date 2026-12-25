import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
test('stacking case uses matched clip seats, preview and isolated acrylic pause with bins', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/#cases');
  const c = page.frameLocator('iframe[title=Cases]');
  await c.locator('[name=width]').fill('3');
  await c.locator('[name=depth]').fill('2');
  await c.locator('[name=label]').uncheck();
  await c.locator('[name=clips]').check();
  for (const [style, mm] of [
    ['smooth', '10'],
    ['stack', '8.4'],
    ['window', '10'],
    ['both', '8.4'],
  ]) {
    await c.locator('#lid-style').selectOption(style);
    await expect(c.locator('#clips-help')).toContainText('centers ' + mm + ' mm');
  }
  await expect(c.locator('#sheet-note')).toContainText('layer 42');
  await c.locator('[name=layer]').fill('0.28');
  await c.locator('#assembly summary').click();
  await c.locator('#opening').press('Home');
  await c.locator('#hardware-view').uncheck();
  await c.locator('#explode').check();
  await expect(c.locator('#status')).toHaveText('Ready', { timeout: 20000 });
  await c.locator('#plan-case').click();
  await page.click('#add');
  await page.fill('#caption', 'M3');
  await page.click('#return-case');
  await expect(c.locator('#interior-note')).toContainText('1 planned');
  await c.locator('#queue-case').click();
  await expect(page.locator('#jobs')).toContainText('Case bin labels', { timeout: 25000 });
  await page.click('#build-batch');
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.locator('#result .primary').click({ timeout: 19000 });
  const files = unzipSync(readFileSync(await (await dl).path()));
  expect(JSON.parse(strFromU8(files['Metadata/project_settings.config'])).layer_height).toBe('0.28');
  expect(strFromU8(files['Metadata/model_settings.config'])).toContain('Pause after layer 31');
});
test('presets, undo, redo and mesh inspection', async ({ page }) => {
  await page.goto('/bins/');
  const width = page.locator('#width'),
    before = await width.inputValue();
  await width.fill('5');
  await page.click('#undo-edit');
  await expect(width).toHaveValue(before);
  await page.click('#redo-edit');
  await expect(width).toHaveValue('5');
  await page.click('#presets-open');
  await page.getByPlaceholder('Preset name').fill('Tray');
  await page.getByText('Save preset').click();
  await expect(page.getByText('Tray', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#stl')).toBeEnabled({ timeout: 20000 });
  await page.click('#inspect-open');
  await expect(page.locator('#mass')).toContainText('min');
  await expect(page.locator('#draft svg')).toHaveCount(1);
});
