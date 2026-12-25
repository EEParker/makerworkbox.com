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
    await expect(c.locator('#bin-hold')).toBeVisible({ visible: style === 'stack' || style === 'both' });
    await expect(c.locator('#clips-help')).toContainText('centers ' + mm + ' mm');
  }
  await expect(c.locator('[name=holdBins]')).toBeChecked();
  await expect(c.locator('#bin-fit')).toContainText('4 U bins');
  await c.locator('[name=holdBins]').uncheck();
  await expect(c.locator('#bin-fit')).toContainText('Leave space');
  await c.locator('[name=holdBins]').check();
  await expect(c.locator('#sheet-note')).toContainText('layer 42');
  await c.locator('[name=layer]').fill('0.28');
  await c.locator('#assembly summary').click();
  await c.locator('#opening').press('Home');
  await c.locator('#hardware-view').uncheck();
  await c.getByRole('button', {name:'Exploded case'}).click();
  await expect(c.locator('#summary')).toContainText('Exploded case');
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
  const plates = strFromU8(files['Metadata/model_settings.config']).split('<plate>').slice(1);
  const lid = plates.findIndex((plate) => plate.includes('Pause after layer 31'));
  expect(lid).toBeGreaterThanOrEqual(0);
  const pauses = strFromU8(files['Metadata/custom_gcode_per_layer.xml']);
  expect(pauses.match(/<layer /g)).toHaveLength(1);
  expect(pauses).toContain('<plate_info id="' + (lid + 1) + '"/><layer top_z="8.96" type="1"');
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
test('insert retains a local SVG, exports its pocket and rejects a missing profile', async ({
  page,
}) => {
  await page.goto('/bins/cases/?width=2&depth=2');
  await page.click('#case-insert');
  const status = page.locator('dialog[open] [role=status]');
  await page.getByLabel('Pocket profile').setInputFiles({
    name: 'part.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="20mm" height="10mm" viewBox="0 0 20 10"><defs/><style>.cut{fill:red}</style><sodipodi:namedview/><rect class="cut" width="20" height="10"/></svg>',
    ),
  });
  await expect(status).toContainText('20 × 10 mm', { timeout: 12000 });
  await page.reload();
  await page.click('#case-insert');
  await expect(status).toContainText('83 × 83 × 12 mm', { timeout: 12000 });
  const dl = page.waitForEvent('download');
  await page.click('[data-format=stl]');
  const bytes = readFileSync(await (await dl).path());
  const { measure } = await import('../../dashboard/measure.js');
  expect(measure(bytes).volume).toBeCloseTo(
    (83 * 83 - 64 + 512 * Math.sin(Math.PI / 32)) * 12 - (200 + 18 + 0.09 * Math.PI) * 10,
    0,
  );
  await page
    .getByLabel('Pocket profile')
    .setInputFiles({ name: 'part.stl', mimeType: 'model/stl', buffer: bytes });
  await expect(status).toContainText('Reduce its width');
  await page.getByLabel('Profile width', { exact: false }).fill('30');
  await page.click('#render-pocket');
  await expect(status).toContainText('30 × 30 mm');
  await page.goto('/bins/cases/?profileId=missing');
  await page.click('#case-insert');
  await expect(status).toContainText('missing');
  await expect(page.locator('[data-format="3mf"]')).toBeDisabled();
});
test('a fresh offline tab can generate parts and excludes transfer paths', async ({ page, context }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await page.evaluate(async () => {
    const old = await caches.open('workbox-site-previous');
    const original = await fetch('/measure.js');
    await old.put(
      '/measure.js',
      new Response(await original.text(), {
        headers: { 'content-type': 'text/javascript', 'x-from-previous': 'yes' },
      }),
    );
    await old.put('/bench.js', new Response('obsolete'));
    await caches.open('makerworkbox-scad-independent');
  });
  await page.click('#offline');
  await expect(page.locator('#offline-note')).toContainText('Available offline', { timeout: 65000 });
  const upgrade = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = await caches.keys(),
      cache = await caches.open(names.find((k) => k.startsWith('workbox-site-')));
    return {
      names,
      copied: (await cache.match('/measure.js')).headers.get('x-from-previous'),
      fresh: (await cache.match('/bench.js')).headers.get('content-type'),
    };
  });
  expect(upgrade.names).not.toContain('workbox-site-previous');
  expect(upgrade.names).toContain('makerworkbox-scad-independent');
  expect(upgrade.copied).toBe('yes');
  expect(upgrade.fresh).toContain('javascript');
  const keys = await page.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)),
    ),
  );
  expect(keys.flat().length).toBeGreaterThan(100);
  expect(keys.flat().some((s) => s.includes('?') || s.includes('/slicer/'))).toBeFalsy();
  await context.setOffline(true);
  const tab = await context.newPage();
  await tab.goto('/#planner');
  const grid = await tab.evaluate(async () => {
    const data = await (await fetch('/planner/calibration-letter.pdf')).arrayBuffer();
    return new TextDecoder().decode(data.slice(0, 5));
  });
  expect(grid).toEqual('%PDF-');
  await tab.click('#add-tool');
  await tab.click('.pocket-dialog [type=submit]');
  await tab.click('#preview-layout');
  await expect(tab.locator('.layout-preview [role=status]')).toContainText('1 rendered', {
    timeout: 15000,
  });
  await tab.keyboard.press('Escape');
  for (const path of [
    '/',
    '/bins/',
    '/bins/storehouse.html',
    '/bins/cases/?width=2&depth=2',
    '/gridclick/',
    '/cut-optimizer/',
    '/labels/',
    '/cad/?embed=site',
  ]) {
    await tab.goto(path);
    await expect(tab.locator('body')).not.toBeEmpty();
    if (path.startsWith('/bins/cases'))
      await expect(tab.locator('#status')).toHaveText('Ready', { timeout: 18000 });
    if (path === '/bins/' || path.includes('storehouse')) {
      await expect(tab.locator('#stl')).toBeEnabled({ timeout: 15000 });
      const out = tab.waitForEvent('download');
      await tab.click('#stl');
      expect((await out).suggestedFilename()).toMatch(/stl$/);
    }
    if (path.startsWith('/cad/'))
      await expect(tab.locator('canvas').first()).toBeAttached({ timeout: 12000 });
  }
});
