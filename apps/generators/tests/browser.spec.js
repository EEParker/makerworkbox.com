import { test, expect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';

test('7 by 7 footprint follows clicks, steppers, saved links and reset', async ({ page }) => {
  await page.goto('/bins/');
  const grid = page.getByRole('group', { name: 'Footprint in grid units' });
  await expect(grid.getByRole('button')).toHaveCount(49);
  await grid.getByRole('button', { name: '7 × 7' }).click();
  await expect(grid.locator('.covered')).toHaveCount(49);
  await expect(page.locator('#width')).toHaveValue('7');
  await expect(page.locator('#depth')).toHaveValue('7');
  await expect(page.getByLabel('Increase Width', {exact:true})).toBeDisabled();
  await grid.getByRole('button', { name: '3 × 2' }).click();
  await page.reload();
  await expect(grid.locator('.covered')).toHaveCount(6);
  await page.getByLabel('Decrease Width', {exact:true}).click();
  await expect(grid.locator('[aria-pressed=true]')).toHaveAttribute('aria-label', '2 × 2');
  await page.click('#restore');
  await expect(grid.locator('[aria-pressed=true]')).toHaveAttribute('aria-label', '2 × 1');
});

test('shelf placement and stacking fit survive a reload', async ({ page }) => {
  await page.goto('/bins/');
  await expect(page.getByLabel('Fill', { exact: true })).toBeChecked();
  await page.locator('[name=position][value=left]').check({ force: true });
  await page.selectOption('[name=lip]', 'reduced_double');
  await page.locator('#lip-fit summary').click();
  await page.selectOption('[name=clip]', 'both');
  await expect(page.locator('[name=notches]')).not.toBeChecked();
  await page.check('[name=notches]');
  await page.fill('[name=sideY]', '2');
  await page.check('[name=relief]');
  await page.fill('[name=topWidth]', '8');
  await page.reload();
  await expect(page.locator('#status')).toContainText('Ready', { timeout: 16000 });
  await expect(page.locator('[name=position][value=left]')).toBeChecked();
  await expect(page.locator('[name=notches]')).toBeChecked();
  await expect(page.locator('[name=clip]')).toHaveValue('both');
  await expect(page.locator('[name=topWidth]')).toHaveValue('8');
  await page.selectOption('[name=lip]', 'none');
  await expect(page.locator('#lip-fit')).toBeHidden();
  await page.click('#restore');
  await expect(page.locator('[name=notches]')).not.toBeChecked();
  await expect(page.getByLabel('Fill', { exact: true })).toBeChecked();
});

test('design, preview and export a Cullenect bin', async ({ page }, info) => {
  page.on('pageerror', (e) => console.error(e.message));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 160));
  });
  const requests = [];
  page.on('request', (r) => requests.push(r));
  await page.goto('/bins/');
  const ready = async () => {
    await expect(page.locator('#status')).toContainText('Ready', { timeout: 16000 });
    console.log(
      await page.locator('#status').innerText(),
      await page.locator('#measure').innerText(),
    );
  };
  await ready();
  await expect(page.locator('#notice')).toBeHidden();
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: info.outputPath('bin.png') });
  await page.click('[data-view=top]');
  await page.click('[aria-label="Increase Label width (U)"]');
  await expect(page.locator('#mf')).toBeDisabled();
  await ready();
  await expect(page.locator('#size')).toContainText('78 × 11');
  const fetchFile = async (id) => {
    const event = page.waitForEvent('download');
    await page.click(id);
    return readFileSync(await (await event).path());
  };
  const stl = await fetchFile('#stl');
  const archive = await fetchFile('#mf');
  const timing = await page.evaluate(
    () => performance.getEntriesByName('bins:complete').at(-1).detail,
  );
  expect(timing.projectBytes).toBe(archive.length);
  expect(timing.totalMs).toBeGreaterThanOrEqual(timing.packagingMs);
  const model = strFromU8(unzipSync(archive)['3D/3dmodel.model']);
  expect(model.match(/<triangle /g).length).toBe(stl.readUInt32LE(80));
  await page.selectOption('[name=style]', 'adhesive');
  await expect(page.locator('#size')).toContainText('9.4 mm inset');
  await page.selectOption('[name=ledge]', 'custom');
  await page.fill('[name=customTape]', '12.5');
  await page.reload();
  await expect(page.locator('#size')).toContainText('12.9 mm inset');
  await expect(page.locator('[name=units]')).toHaveValue('2');
  await ready();
  await page.selectOption('[name=style]', 'cullenect');
  await page.fill('#units', '');
  await expect(page.locator('#mf')).toBeDisabled();
  await page.selectOption('[name=style]', 'disabled');
  await ready();
  await expect(page.locator('#stl')).toBeEnabled();
  await page.selectOption('[name=style]', 'cullenect');
  await page.fill('#height', '2');
  await expect(page.locator('#notice')).toContainText('3U');
  await expect(page.locator('#stl')).toBeDisabled();
  await page.selectOption('[name=style]', 'disabled');
  await ready();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.click('#restore');
  await expect(page.locator('#summary')).toHaveText('2 × 1 × 4 U');
  await ready();
  await expect(page.locator('#measure')).toContainText('31.74');
  await expect(page.locator('#socket')).toBeVisible();
  await expect(page.locator('#size')).toContainText('36 × 11');
  await page.screenshot({ path: info.outputPath('mobile.png') });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  const { base, integrity } = (await import('../dist/bins/lib/scadlite-v1/pins.js')).default;
  const allowed = new Set(Object.keys(integrity).map(name => base + name));
  for (const r of requests) {
    expect(r.method()).toBe('GET');
    if (new URL(r.url()).origin !== new URL(page.url()).origin) {
      expect(allowed.has(r.url())).toBe(true);
      expect(r.headers().referer).toBeFalsy();
    }
  }
});
