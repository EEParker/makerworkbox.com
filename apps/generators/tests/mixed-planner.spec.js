import { test, expect } from '@playwright/test';

test('batch placement is atomic and carries into a fitted case', async ({ page }) => {
  await page.goto('/#planner');
  await page.fill('#wide', '168');
  await page.fill('#deep', '126');
  await page.click('#apply');
  await page.click('#add-parts');
  const form = page.locator('.parts-dialog'),
    add = form.locator('[type=submit]');
  await form.locator('[name=names]').fill('M3 screws\nM3 nuts');
  await form.locator('[name=copies]').fill('7');
  await expect(add).toBeDisabled();
  const tiles = page.locator('#case-grid .tile');
  await expect(tiles).toHaveCount(0);
  await form.locator('[name=copies]').fill('2');
  await add.click();
  await expect(tiles).toHaveCount(4);
  await page.click('#plan-undo');
  await expect(tiles).toHaveCount(0);
  await page.click('#plan-redo');
  await expect(tiles.nth(3)).toHaveText('M3 nuts');
  await page.click('#add-parts');
  await form.locator('[name=mode]').selectOption('fill');
  await add.click();
  await expect(tiles).toHaveCount(12);
  await page.click('#make-case');
  const frame = page.frameLocator('iframe[title="Cases"]');
  await expect(frame.locator('[name=width]')).toHaveValue('4');
  await expect(frame.locator('[name=depth]')).toHaveValue('3');
  await frame.locator('#plan-case').click();
  await expect(tiles).toHaveCount(12);
});
