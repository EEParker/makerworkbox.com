import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
const ready = async (page) => expect(page.locator('#status')).toHaveText('Ready', { timeout: 20000 });
test('rugged case and hardware, previews and downloadable set', async ({ page }, info) => {
  page.on('pageerror', (e) => console.log(e.message));
  await page.goto('/bins/cases/');
  await ready(page);
  await expect(page.locator('#summary')).toContainText('Open case');
  await expect(page.locator('#hardware')).toContainText('6 M3×30');
  const views = page.locator('#viewport #views');
  await expect(views.locator('[aria-pressed=true]')).toHaveText('Open');
  for (const name of ['Exploded', 'Closed', 'Open']) {
    await views.getByRole('button', { name: name + ' case' }).click();
    await expect(views.locator('[aria-pressed=true]')).toHaveText(name);
    await expect(page.locator('#summary')).toContainText(name + ' case');
  }
  await ready(page);

  await expect(page.locator('#mf')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('case.png') });
  const event = page.waitForEvent('download');
  await page.click('#kit');
  const files = unzipSync(readFileSync(await (await event).path()));
  expect(Object.keys(files).filter((k) => k.endsWith('.3mf'))).toHaveLength(4);
  expect(strFromU8(files['Parts.txt'])).toContain('2 × rugged-6x5-4u-2u-latch');
  for (const [k, data] of Object.entries(files))
    if (k.endsWith('.3mf')) {
      const xml = strFromU8(unzipSync(data)['3D/3dmodel.model']);
      expect(xml).toContain('CC BY-SA 4.0');
      expect(xml).toContain('<triangle v1=');
    }
  await page.getByText('Nameplate', { exact: true }).first().click();
  await expect(page.locator('#measure')).toContainText('× 4 mm');
  await page.fill('[name=text]', 'Bit set');
  await page.reload();
  await expect(page.locator('[name=text]')).toHaveValue('Bit set');
  await page.fill('[name=width]', '5');
  await page.click('button[type=reset]');
  await ready(page);
  await expect(page.locator('#summary')).toContainText('Open case');
  await expect(page.locator('#presets .covered')).toHaveCount(30);
  await page.getByRole('button', { name: 'Base', exact: true }).click();
  await ready(page);
  await expect(page.locator('#measure')).toHaveText('269 × 245.4 × 35.5 mm');
});
test.describe('Touch case editor', () => {
  test.use({ hasTouch: true });
  test('case footprint stays in sync with the controls, assembly view and saved links', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/bins/cases/');
    const grid = page.getByRole('group', { name: 'Footprint in grid units' });
    const cell = (name) => grid.getByRole('button', { name, exact: true });
    await cell('1 × 1').tap();
    await expect(page.locator('#summary')).toHaveText('Open case · 1 × 1');
    await expect(page.locator('#contents')).toContainText('1 × Front latch');
    await expect(page.locator('#hardware')).toContainText('3 M3×30');
    await ready(page);
    await cell('2 × 2').tap();
    await expect(page.locator('#summary')).toHaveText('Open case · 2 × 2');
    await expect(page.locator('#hardware')).toContainText('3 M3×30');
    await expect(grid.getByRole('button')).toHaveCount(49);
    await cell('7 × 7').click();
    await expect(grid.locator('.covered')).toHaveCount(49);
    await page.fill('[name=width]', '12');
    await page.fill('[name=depth]', '12');
    await expect(grid.locator('.covered')).toHaveCount(0);
    await expect(page.locator('#summary')).toHaveText('Open case · 12 × 12');
    await expect(page.locator('#status')).toHaveText('Ready', { timeout: 45000 });
    await page.fill('[name=width]', '13');
    await expect(page.locator('#notice')).toBeVisible();
    await cell('4 × 3').tap();
    await expect(page.locator('[name=width]')).toHaveValue('4');
    await expect(page.locator('[name=depth]')).toHaveValue('3');
    await ready(page);
    await expect(page.locator('#summary')).toHaveText('Open case · 4 × 3');
    await page.fill('[name=depth]', '2');
    await expect(cell('4 × 2')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Closed case', exact: true }).click();
    await page.reload();
    await expect(grid.locator('.covered')).toHaveCount(8);
    await expect(page.locator('#summary')).toHaveText('Closed case · 4 × 2');
  });
});
test('phone clear lid and printer queue', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#cases');
  const app = page.frameLocator('iframe[title=Cases]');
  await app.locator('[name=text]').fill('HiddenText');
  await app.locator('[name=label]').uncheck();
  await app.locator('[name=width]').fill('4');
  await app.locator('[name=depth]').fill('3');
  await app.locator('#lid-style').selectOption('window');
  await ready(app);
  expect(await app.locator('body').evaluate((el) => el.ownerDocument.location.search)).not.toContain(
    'HiddenText',
  );
  await expect(app.locator('#sheet-note')).toContainText('154 × 112 × 1.5875 mm');
  await expect(app.locator('#sheet-note')).toContainText('layer 12 at Z = 2.4 mm');
  await expect(app.locator('#lid-style')).toHaveValue('window');
  await page.screenshot({ path: info.outputPath('clear.png') });
  const cut = page.waitForEvent('download');
  await app.locator('#svg').click();
  expect(readFileSync(await (await cut).path(), 'utf8')).toContain('width="154mm" height="112mm"');
  await app.getByText('Lid', { exact: true }).click();
  await ready(app);
  const kit = page.waitForEvent('download');
  await app.locator('#kit').click();
  // Only the acrylic lid should carry the native pause.
  const files = unzipSync(readFileSync(await (await kit).path()));
  expect(strFromU8(files['Panel.svg'])).toContain('rx="3"');
  expect(strFromU8(files['Parts.txt'])).toContain('Pause after layer 12');
  for (const [name, data] of Object.entries(files).filter(([key]) => key.endsWith('.3mf'))) {
    const project = unzipSync(data);
    const pause = project['Metadata/custom_gcode_per_layer.xml'];
    if (!name.includes('-top-')) expect(pause).toBeUndefined();
    else {
      expect(strFromU8(pause)).toContain('<plate_info id="1"/><layer top_z="2.6" type="1"');
      expect(JSON.parse(strFromU8(project['Metadata/project_settings.config']))).toMatchObject({
        layer_height: '0.2',
        initial_layer_print_height: '0.2',
      });
    }
  }
  await app.locator('#queue').click();
  await expect(page.locator('#jobs input')).toHaveCount(3, { timeout: 20000 });
  await expect(page.locator('#jobs')).toContainText('Pause after layer 12');
  await page.click('#build-batch');
  await expect(page.locator('#result strong')).toBeVisible({ timeout: 15000 });
  const download = page.waitForEvent('download');
  await page.click('#result .primary');
  const bundle = unzipSync(readFileSync(await (await download).path()));
  expect(strFromU8(bundle['3D/3dmodel.model'])).toContain('CC BY-SA 4.0');
  const separate = page.waitForEvent('download');
  await page.click('#separate-files');
  const archive = unzipSync(readFileSync(await (await separate).path()));
  const lid = Object.keys(archive).find((name) => name.includes('Pause after layer 12'));
  expect(lid).toContain('0.2 mm layers');
  const project = unzipSync(archive[lid]);
  expect(strFromU8(project['Metadata/custom_gcode_per_layer.xml'])).toEqual(
    strFromU8(bundle['Metadata/custom_gcode_per_layer.xml']).replace(
      /<plate_info id="\d+"/,
      '<plate_info id="1"',
    ),
  );
  expect(strFromU8(archive['Parts.txt'])).toContain('pause after layer 12');
});

test('side clips, handle and case label can be previewed individually', async ({ page }) => {
  await page.goto('/bins/cases/');
  await page.locator('#fit-handle').click();
  await expect(page.locator('[name=bottom]')).toHaveValue('6');
  await page.locator('[name=clips]').check();
  await expect(page.locator('#hardware')).toContainText('16 M3×30 + 2 M3×44');
  await expect(page.locator('#contents')).toContainText('4 × Stacking clip');
  await page.getByRole('button', { name: 'Stacking clip', exact: true }).click();
  await ready(page);
  await page.getByRole('button', { name: 'Handle', exact: true }).click();
  await ready(page);
  await page.fill('[name=text]', 'Drivers');
  await ready(page);
  await expect(page.locator('#summary')).toContainText('Nameplate');
  await page.getByRole('button', { name: 'Closed case', exact: true }).click();
  await ready(page);
});

test('case nameplate goes through Labels and returns to the assembly', async ({ page }, info) => {
  await page.goto('/#cases');
  const tool = page.frameLocator('iframe[title=Cases]');
  await ready(tool);
  await tool.locator('#design-label').click();
  const labels = page.frameLocator('iframe[title=Labels]');
  const dialog = labels.getByRole('dialog');
  await expect(dialog).toContainText('Slide-in nameplate');
  const [w, h] = (await dialog.innerText())
    .match(/([\d.]+) × ([\d.]+) × 2 mm/)
    .slice(1)
    .map(Number);
  await dialog.getByLabel('Include a fastener icon').check();
  await dialog.getByRole('button', { name: 'Add label' }).click();
  await labels.getByRole('button', { name: 'Apply to case' }).click();
  await expect(page).toHaveURL(/#cases$/, { timeout: 15000 });
  await ready(tool);
  await expect(tool.locator('#applied')).toContainText('Tool kit');
  await page.screenshot({ path: info.outputPath('insert.png') });
  const frame = page.frames().find((f) => f.url().includes('/bins/cases/'));
  expect(new URL(frame.url()).searchParams.has('nameplate')).toBe(true);
  await Promise.all([
    page.waitForEvent('framenavigated', (f) => f === frame),
    frame.evaluate(() => location.reload()),
  ]);
  await expect(tool.locator('#applied')).toContainText('Tool kit', { timeout: 25000 });
  await ready(tool);
  await tool.getByRole('button', { name: 'Nameplate', exact: true }).click();
  const event = page.waitForEvent('download');
  await tool.locator('#mf').click();
  const xml = strFromU8(unzipSync(readFileSync(await (await event).path()))['3D/3dmodel.model']);
  for (const [i, key] of ['x', 'y', 'z'].entries()) {
    const values = [...xml.matchAll(new RegExp(' ' + key + '="([^"]+)"', 'g'))].map((m) => Number(m[1]));
    expect(Math.min(...values)).toBeCloseTo(0, 3);
    expect(Math.max(...values)).toBeCloseTo([w, h, 2][i], 3);
  }
  expect(xml.match(/<mesh>/g)).toHaveLength(2);

  await tool.locator('[name=base]').selectOption('thick');
  await expect(tool.locator('#applied')).toBeHidden();
  await expect(tool.locator('#label-help')).toContainText('Case changed');
});
