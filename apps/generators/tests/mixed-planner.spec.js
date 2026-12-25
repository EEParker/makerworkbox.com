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

test('compact arrangements preserve tool settings and undo as one edit', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add-tool');
  await page.fill('[name=title]', 'Driver');
  await page.check('[name=grips]');
  await page.click('.pocket-dialog [type=submit]');
  await page.click('[aria-label="Add at column 9 row 1"]');
  await page.click('[aria-label="Add at column 9 row 2"]');
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('makerworkbox.layout.v1')));
  const before = await read();
  await page.click('#fit-bins');
  await page.locator('.suggestions button').filter({ hasText: 'Compact · 4 × 2' }).click();
  const plan = await read();
  expect(plan).toMatchObject({ width: 168, depth: 84 });
  expect(plan.bins[0].tool).toEqual(before.bins[0].tool);
  await page.click('#plan-undo');
  expect(await read()).toEqual(before);
  await page.click('#plan-redo');
  expect(await read()).toEqual(plan);
});
