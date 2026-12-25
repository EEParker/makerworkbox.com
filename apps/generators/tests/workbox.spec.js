import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
const panel = (page, id) => page.locator('#wb [data-panel=' + id + ']').click();
async function project(page) {
  await page.click('#build-batch');
  await expect(page.locator('#result strong')).toBeVisible({ timeout: 30000 });
  const event = page.waitForEvent('download');
  await page.click('#result .primary');
  const files = unzipSync(readFileSync(await (await event).path()));
  const xml = strFromU8(files['3D/3dmodel.model']);
  const config = strFromU8(files['Metadata/model_settings.config']);
  const ids = [...xml.matchAll(/<object id="(\d+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const [, id] of xml.matchAll(/objectid="(\d+)"/g)) expect(ids).toContain(id);
  expect(config.match(/<model_instance>/g).length).toBe(xml.match(/<item /g).length);
  return { xml, config, settings: JSON.parse(strFromU8(files['Metadata/project_settings.config'])) };
}
test('layout rejects overlaps, restores named designs, backs up and builds plates', async ({ page }) => {
  await page.goto('/#labels');
  await expect(page.frameLocator('iframe[title=Labels]').locator('.library li')).toHaveCount(6);
  await page.click('header a[href="#kerfpath"]');
  await expect(
    page.frameLocator('iframe[src="/cut-optimizer/"]').locator('#project-picker'),
  ).toBeVisible();
  await page.click('header a[href="#home"]');
  await page.click('main a[href="#planner"]');
  await page.click('#add');
  await page.fill('#bw', '2');
  await page.keyboard.press('Tab');
  await page.fill('#caption', 'M3');
  await page.click('#copy');
  await page.locator('.chosen').press('ArrowLeft');
  await expect(page.locator('#wb-note')).toContainText('overlaps');
  await page.click('#rotate');
  await expect(page.locator('#wb #summary')).toContainText('66 empty');
  await page.click('#save');
  await page.getByLabel('Project name').fill('Parts');
  await page.click('#wb form button');
  await page.getByRole('button', { name: 'Favorite' }).click();
  const event = page.waitForEvent('download');
  await page.click('#backup');
  const backup = await (await event).path();
  await panel(page, 'layout');
  await page.click('#add');
  await panel(page, 'projects');
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.tile')).toHaveCount(2);
  await page.click('#batch');
  await page.fill('#bedW', '95');
  await page.fill('#bedD', '95');
  const { config } = await project(page);
  expect(config.match(/<plate>/g)).toHaveLength(2);
  await panel(page, 'projects');
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.evaluate(() => localStorage.removeItem('makerworkbox.labels.v1'));
  const reloaded = page.waitForEvent('domcontentloaded');
  await page
    .locator('#wb [type=file]')
    .setInputFiles({ name: 'workbox.json', mimeType: 'application/json', buffer: readFileSync(backup) });
  await reloaded;
  await expect(page.locator('#wb.planning #wb-board')).toBeVisible({ timeout: 10000 });
  await page.click('#workbox');
  await expect(page.locator('#recent')).toContainText('Parts');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('makerworkbox.labels.v1')).labels.length),
  ).toBe(6);
});
test('phone case layout persists and hands off matching labels', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.click('main a[href="#planner"]');
  await page.selectOption('#system', 'high');
  await page.click('#add');
  await page.fill('#caption', 'M4');
  expect(await page.locator('#wb').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.reload();
  await expect(page.locator('header a[href="#planner"]')).toHaveAttribute('aria-current','page');
  await expect(page.locator('.tile')).toHaveText('M4');
  await page.click('#labels');
  const labels = page.frameLocator('iframe[title=Labels]');
  await expect(labels.locator('.library li')).toHaveCount(7);
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem('makerworkbox.labels.v1')).labels.at(-1).target,
      ),
    )
    .toBe('hf');
});
test('merge finished baseplate stack, bin copies and flush label without losing materials', async ({
  page,
}) => {
  await page.goto('/#storehouse');
  const bin = page.frameLocator('iframe[title=Storehouse]');
  await bin.getByText('+ Queue', { exact: true }).click();
  await page.locator('#jobs input').fill('2');
  await page.click('#dismiss');
  await page.evaluate(() => {
    openTool('#gridclick', {
      plate_size: '84,84',
      original_part: 'stack',
      original_copies: 2,
      printer: 'x1c',
      peel_material: 'Support',
    });
  });
  const grid = page.frameLocator('iframe[title=Baseplates]');
  await grid.locator('#export-button').click();
  await grid.locator('#queue-base').click();
  await page.click('#dismiss');
  await page.click('header a[href="#labels"]');
  const labels = page.frameLocator('iframe[title=Labels]');
  await labels.locator('.library li input[type=checkbox]').first().check();
  await labels.getByRole('button', { name: 'More', exact: true }).click();
  await labels.getByRole('button', { name: 'Add plate to queue' }).click();
  await expect(page.locator('#jobs .card')).toHaveCount(3, { timeout: 20000 });
  await expect(page.locator('#queue-status')).toHaveText('Queue saved in this browser.');
  await page.reload();
  await page.click('#workbox');
  await panel(page, 'queue');
  await expect(page.locator('#jobs input')).toHaveCount(3);
  await expect(page.locator('#jobs input').first()).toHaveValue('2');
  await panel(page, 'projects');
  await page.getByLabel('Project name').fill('Stack and labels');
  await page.click('#wb form button');
  await expect(page.locator('#recent')).toContainText('4 queued');
  const backupEvent = page.waitForEvent('download');
  await page.click('#backup');
  const buffer = readFileSync(await (await backupEvent).path());
  expect(buffer.toString()).not.toContain('queueId');
  page.once('dialog', (d) => d.accept());
  const reload = page.waitForEvent('domcontentloaded');
  await page
    .locator('#wb [type=file]')
    .setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer });
  await reload;
  await page.click('#workbox');
  await expect(page.locator('#recent')).toContainText('4 queued');
  await panel(page, 'queue');
  await page.locator('#jobs button').first().click();
  await expect(page.locator('#queue-status')).toHaveText('Queue saved in this browser.');
  await page.reload();
  await page.click('#workbox');
  await panel(page, 'queue');
  await expect(page.locator('#jobs input')).toHaveCount(2);
  await panel(page, 'projects');
  page.once('dialog', (d) => d.accept());
  await page.locator('#recent').getByText('Open', { exact: true }).click();
  await expect(page.locator('#wb-board')).toBeVisible();
  await panel(page, 'queue');
  await expect(page.locator('#jobs input')).toHaveCount(3);
  await expect(page.locator('#jobs input').first()).toHaveValue('2');
  const { xml, config, settings } = await project(page);
  expect(settings.printer_model).toBe('Bambu Lab X1C');
  const support = settings.filament_is_support.indexOf('1');
  expect(support).toBeGreaterThan(0);
  expect(settings.filament_settings_id[support]).toContain('Bambu Support');
  expect(settings.flush_volumes_matrix).toContain('900');
  expect(settings.enable_prime_tower).toBe('1');
  expect(config.match(/<plate>/g)).toHaveLength(3);
  expect(xml).toContain('Flush text and icons');
  expect(xml).toContain('PEEL');
  expect(config).toContain('key="extruder" value="2"');
  expect(xml.match(/<item /g)).toHaveLength(9);
  await page.locator('#jobs .card').nth(1).getByRole('button').click();
  await page.fill('#bedW', '180');
  await page.click('#build-batch');
  await expect(page.locator('#wb-note')).toContainText('Label plate exceeds');
});

test('save unsliced edits, restore links in place, and reject stale writes', async ({ page }) => {
  await page.goto('/#gridclick');
  const base = page.frameLocator('iframe[title=Baseplates]');
  await expect(base.locator('#settings:not([inert])')).toBeVisible();
  await expect(base.locator('[name=plate_size_0]')).toHaveValue('575.5');
  await base.locator('[name=plate_size_0]').fill('125');
  await page.click('#workbox');
  await page.getByLabel('Project name').fill('Drawer');
  await page.click('#wb form button');
  const project = await page.evaluate(
    () => JSON.parse(localStorage.getItem('makerworkbox.projects.v1'))[0],
  );
  expect(new URLSearchParams(project.tools['#gridclick']).get('plate_size')).toBe('125,364.5');
  await page.evaluate(() => localStorage.setItem('makerworkbox.projects.v1', '[]'));
  await page.getByRole('button', { name: 'Favorite' }).click();
  await expect(page.locator('#wb-note')).toContainText('another tab');
  await page.click('#dismiss');
  await base.locator('[name=plate_size_0]').fill('90');
  page.once('dialog', (d) => d.accept());
  await page.evaluate((p) => {
    location.hash = '#design=' + encodeURIComponent(JSON.stringify(p));
  }, project);
  await expect(page.locator('#wb-note')).toContainText('Opened Drawer');
  await expect(base.locator('[name=plate_size_0]')).toHaveValue('125');
});
test('drag a bin, rotate it to fit a narrow print bed and reject damaged backups', async ({ page }) => {
  await page.goto('/');
  await page.click('main a[href="#planner"]');
  await page.click('#add');
  await page.locator('.tile').dragTo(page.getByLabel('Add at column 3 row 2', { exact: true }));
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('makerworkbox.layout.v1')).bins[0].x),
    )
    .toBe(2);
  await page.fill('#bw', '2');
  await page.keyboard.press('Tab');
  await page.click('#batch');
  await page.fill('#bedW', '60');
  await page.fill('#bedD', '100');
  const { xml } = await project(page);
  expect(xml).toContain('transform="0 1 0 -1 0 0 0 0 1 ');
  await panel(page, 'projects');
  const backupEvent = page.waitForEvent('download');
  await page.click('#backup');
  const backup = JSON.parse(readFileSync(await (await backupEvent).path()));
  backup.data['makerworkbox.labels.v1'] = '{"labels":[{}]}';
  await page.locator('#wb [type=file]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.locator('#wb-note')).toContainText('Restore failed');
  expect(await page.evaluate(() => localStorage.getItem('makerworkbox.labels.v1'))).toBeNull();
});

test('queue settings survive reloads, stale tabs and a failed workbox restore', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.click('main a[href="#planner"]');
  await page.click('#add');
  await page.click('#batch');
  await page.fill('#bedW', '191');
  await page.fill('#jobs input', '4');
  await expect(page.locator('#queue-status')).toContainText('Queue saved');
  const stale = await context.newPage();
  await stale.goto('/');
  await stale.click('main [data-panel=queue]');
  await expect(stale.locator('#bedW')).toHaveValue('191');
  await page.fill('#jobs input', '5');
  await expect(page.locator('#queue-status')).toContainText('Queue saved');
  await stale.fill('#jobs input', '3');
  await expect(stale.locator('#queue-status')).toContainText('another tab');
  await stale.close();
  await panel(page, 'projects');
  await page.getByLabel('Project name').fill('Storage');
  await page.click('#wb form button');
  await expect(page.locator('#recent')).toContainText('5 queued');
  const event = page.waitForEvent('download');
  await page.click('#backup');
  const buffer = readFileSync(await (await event).path());
  const before = await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'makerworkbox.layout.v1') {
        Storage.prototype.setItem = original;
        throw new DOMException('Full', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
    return localStorage.getItem('makerworkbox.projects.v1');
  });
  page.once('dialog', (d) => d.accept());
  await page
    .locator('#wb [type=file]')
    .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer });
  await expect(page.locator('#wb-note')).toContainText('Restore failed');
  expect(await page.evaluate(() => localStorage.getItem('makerworkbox.projects.v1'))).toBe(before);
  await page.reload();
  await panel(page, 'queue');
  await expect(page.locator('#jobs input')).toHaveValue('5');
});
