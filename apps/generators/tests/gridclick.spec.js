import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
test('common printer beds retain dimensions and model after reload', async ({ page }) => {
  await page.goto('/gridclick/?plate_size=84,84');
  const select = page.locator('[name=printer]');
  await select.selectOption({label:'Elegoo Neptune 4 Pro · 225 × 225 mm'});
  await expect(page.locator('[name=bed_size_0]')).toHaveValue('215');
  await select.selectOption({label:'Anycubic Kobra 3 Max · 420 × 420 mm'});
  await expect(page.locator('[name=bed_size_1]')).toHaveValue('410');
  await expect(page).toHaveURL(/bed_model=Anycubic/);
  await expect(page.locator('#status')).toHaveText('Preview ready', {timeout: 20000});
  await page.reload();
  await expect(select).toHaveValue('Anycubic Kobra 3 Max');
  await expect(page.locator('[name=printer_bed_0]')).toHaveValue('420');
  await page.selectOption('[name=original_part]', 'stack');
  await expect(page.locator('#printer-warning')).toContainText('Stacks print two materials');
  await page.selectOption('[name=original_part]', 'body');
  await expect(page.locator('#printer-warning')).toBeHidden();
});

test('copies drive the preview without an extra click', async ({ page }) => {
  await page.goto('/gridclick/?plate_size=84,84&original_copies=3');
  await expect(page.locator('[name=original_chamfer]')).toBeEnabled();
  const copies = page.getByLabel('Copies per stack');
  const output = page.locator('[name=original_part]');
  const models = page.locator('#model');
  await expect(models).toHaveAttribute('data-model-count', '1', { timeout: 20000 });
  await expect(copies).toBeEnabled();
  await expect(copies).toHaveValue('1');
  await expect(page.locator('[name=original_grid]')).toHaveCount(0);
  await copies.fill('3');
  await expect(output).toHaveValue('stack');
  await expect(models).toHaveAttribute('data-model-count', '5');
  await copies.blur();
  await expect(page.locator('#status')).toHaveText('Preview ready');
  await page.reload();
  await expect(models).toHaveAttribute('data-model-count', '5', { timeout: 20000 });
  await copies.fill('1');
  await expect(models).toHaveAttribute('data-model-count', '1');
  await expect(output).toHaveValue('body');
  await output.selectOption('stack');
  await expect(models).toHaveAttribute('data-model-count', '3');
  await output.selectOption('peel');
  await expect(models).toHaveAttribute('data-model-count', '1');
});

test('show generation progress and recover from cancellation and large splits', async ({
  page,
}) => {
  // Catch the first measured step even when rendering finishes between Playwright polls.
  await page.addInitScript(() => {
    if (location.search !== '?original_part=stack') return;
    const observer = new MutationObserver(() => {
      const bar = document.querySelector('#generation');
      if (bar?.value > 0 && bar.getClientRects().length) {
        observer.disconnect();
        window.measuredProgress = bar.value;
        document.querySelector('#cancel').click();
      }
    });
    observer.observe(document, {subtree:true, attributes:true, attributeFilter:['value']});
  });
  await page.goto('/gridclick/?original_part=stack');
  const bar = page.getByRole('progressbar');
  await expect.poll(() => page.evaluate(() => window.measuredProgress), {timeout:20000}).toBeGreaterThan(0);
  await expect(bar).toBeHidden();
  await expect(page.locator('#error')).toContainText('canceled');
  await page.goto('/gridclick/?plate_size=420,420&bed_size=50,50');
  await expect(page.locator('#error')).toContainText('36 segments', { timeout: 20000 });
  await expect(bar).toBeHidden();
  await page.selectOption('[name=original_segment]', '0');
  await page.click('#preview-button');
  await expect(page.locator('#status')).toHaveText('Preview ready', { timeout: 20000 });
});
test('build a local multicolor drawer project', async ({ page }, info) => {
  const bad = [];
  const scad = /\/(lib\/openscad\/.*|model\.zip)(\?|$)/;
  const blocked = [];
  await page.route(scad, (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('request', (r) => {
    if (r.method() !== 'GET' || r.url().includes('/api/')) bad.push(r.url());
  });
  await page.goto(
    '/gridclick/?plate_size=84,84&bed_size=50,100&original_part=stack&printer=x2d&body_material=PETG',
  );
  const ready = async (text) => {
    await expect(page.locator('#status')).toHaveText(text, { timeout: 30000 });
    await expect(page.locator('#error')).toBeHidden();
    await expect(page.getByRole('progressbar')).toBeHidden();
  };
  await ready('Preview ready');
  await expect(page.locator('#breakdown')).toContainText('Rust + Manifold');
  await expect(page.locator('#model')).toHaveAttribute('data-model-count', '6');
  await page.screenshot({ path: info.outputPath('stack.png') });
  await page.locator('[name=original_copies]').fill('3');
  await page.click('#export-button');
  await ready('3MF project ready');
  await expect(page.locator('#summary')).toContainText('2 build plates');
  await expect(page.locator('#model')).toHaveAttribute('data-model-count', '10');
  await page.click('#timing');
  const statsDownload = page.waitForEvent('download');
  await page.click('#report');
  const report = JSON.parse(readFileSync(await (await statsDownload).path()));
  expect(report.runs).toHaveLength(2);
  const [preview, exported] = report.runs;
  expect(preview.steps.some((s) => s.stage === 'Build plate and borders')).toBe(true);
  expect(preview.steps.some((s) => s.stage === 'Slice peel')).toBe(true);
  expect(exported.steps.some((s) => s.stage === 'Reuse body' && s.cacheHit)).toBe(true);
  expect(exported.packagingMs).toBeGreaterThan(0);
  expect(exported.steps.some((s) => s.stage === '3MF compression')).toBe(true);
  expect(exported.totalMs).toBeGreaterThanOrEqual(exported.workerMs);
  expect(exported.meshes).toHaveLength(4);
  await page.click('#timing');
  const event = page.waitForEvent('download');
  await page.click('#project');
  const download = await event;
  expect(download.suggestedFilename()).toBe('gridclick-project.3mf');
  const path = info.outputPath('gridclick-project.3mf');
  await download.saveAs(path);
  const z = unzipSync(readFileSync(path));
  const config = strFromU8(z['Metadata/model_settings.config']);
  expect(config.match(/<plate>/g)).toHaveLength(2);
  expect(config.match(/key="extruder" value="2"/g)).toHaveLength(2);
  await page.selectOption('[name=original_segment]', '1');
  await expect(page.locator('#project')).not.toHaveAttribute('href', /.+/);
  await page.click('#export-button');
  await ready('3MF project ready');
  await expect(page.locator('#summary')).toContainText('1 build plate');
  await page.selectOption('[name=printer]', 'h3c');
  await expect(page.locator('[name=original_segment]')).toHaveValue('-1');
  await expect(page.locator('#summary')).toHaveText('—');
  expect(blocked).toEqual([]);
  await page.unroute(scad);
  await page.click('#diagnostics summary');
  await page.selectOption('#engine', 'scad');
  await page.click('#preview-button');
  await ready('Preview ready');
  await expect(page.locator('#breakdown')).toContainText('OpenSCAD');
  expect(bad).toEqual([]);
});
test('border cards and dimensions refresh automatically',async({page})=>{
  await page.goto('/gridclick/?plate_size=73,42&alignment=0,0');
  const status=page.locator('#status');
  await expect(status).toHaveText('Preview ready',{timeout:15000});
  for(const value of ['partial','half','solid']){
    await page.check('[name=original_border_style][value='+value+']');
    await expect(status).toHaveText('Preview ready',{timeout:10000});
    expect(new URL(page.url()).searchParams.get('original_border_style')??'solid').toBe(value);
  }
  await page.fill('[name=plate_size_0]','68');
  await expect(page.locator('#border-summary')).toContainText('Right 26 mm');
});
