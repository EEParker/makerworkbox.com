import { test, expect } from '@playwright/test';
test('bin history retains the planner edit and its initial settings', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add');
  await page.click('#edit');
  const bin = page.frameLocator('iframe[title=Bins]');
  await expect(bin.locator('[name=lip]')).toHaveValue('reduced');
  await bin.locator('#width').fill('2');
  await bin.locator('#undo-edit').click();
  await expect(bin.locator('#width')).toHaveValue('1');
  await expect(bin.getByText('Return to layout')).toBeVisible();
  await bin.locator('#redo-edit').click();
  await expect(bin.locator('#width')).toHaveValue('2');
  await bin.getByText('Return to layout').click();
  await expect(page.locator('#bw')).toHaveValue('2');
});
test('reopening Cases from the toolbar refreshes changed interiors', async ({ page }) => {
  await page.goto('/#cases');
  const c = page.frameLocator('iframe[title=Cases]');
  await c.locator('#plan-case').click();
  await page.click('#add');
  await page.click('#return-case');
  await expect(c.locator('#interior-note')).toContainText('1 planned');
  await page.click('header a[href="#planner"]');
  await page.click('#add');
  await page.click('header a[href="#cases"]');
  await expect(c.locator('#interior-note')).toContainText('2 planned');
});
test('case labels split across small plates without changing the library', async ({ page }) => {
  await page.goto('/');
  const jobs = await page.evaluate(async () => {
    localStorage.setItem(
      'makerworkbox.labels.v1.plate',
      JSON.stringify({ plate_x: 60, plate_y: 90, gap: 3 }),
    );
    const { caseLabels } = await import('/labels/nameplate.js');
    const jobs = await caseLabels(Array.from({ length: 7 }, (_, i) => ({ text: 'M' + i, units: 1 })));
    return {
      count: jobs.length,
      complete: jobs.every((j) => j.blob.size > 0),
      library: localStorage.getItem('makerworkbox.labels.v1'),
    };
  });
  expect(jobs.count).toBeGreaterThan(1);
  expect(jobs.complete).toBe(true);
  expect(jobs.library).toBeNull();
});
test('legacy backup leaves local presets intact', async ({ page }) => {
  await page.goto('/');
  await page.click('#workbox');
  const key = 'makerworkbox.presets.v1';
  const presets = JSON.stringify([{ name: 'Spare', query: '?width=2', tool: '/bins/' }]);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, presets]);
  const dl = page.waitForEvent('download');
  await page.click('#backup');
  const { readFileSync } = await import('node:fs');
  const backup = JSON.parse(readFileSync(await (await dl).path(), 'utf8'));
  delete backup.data[key];
  page.on('dialog', (d) => d.accept());
  const reloaded = page.waitForEvent('domcontentloaded', { timeout: 9000 });
  await page
    .locator('#wb [type=file]')
    .setInputFiles({
      name: 'old.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });
  await reloaded;
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(presets);
});
