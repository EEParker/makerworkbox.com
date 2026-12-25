import { test, expect } from '@playwright/test';

const printer = {
  id: 'a',
  name: 'Garage mini',
  width: 180,
  depth: 180,
  nozzle: 0.4,
  layer: 0.16,
  ams: false,
  slicer: 'bambu',
  preset: '',
};
const use = (page, ...profiles) =>
  page.evaluate(
    (profiles) =>
      localStorage.setItem(
        'makerworkbox.printers.v1',
        JSON.stringify({ version: 1, active: profiles[0].id, profiles }),
      ),
    profiles,
  );

test('saved printers are chosen, edited and removed with the keyboard', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => currentPrinter())).toBeNull();
  await page.locator('header a[href="#about"]').focus();
  await page.evaluate(() => {
    window.changes = [];
    addEventListener('printerchange', () => changes.push(currentPrinter()?.name ?? null));
    openPrinters();
  });
  const dialog = page.getByRole('dialog', { name: 'Printer' });
  await dialog.getByLabel('Start from').selectOption({ label: 'Bambu Lab X1C · 256 × 256 mm' });
  await expect(dialog.getByLabel('Bed width (mm)')).toHaveValue('256');
  await dialog.getByLabel('Layer height (mm)').fill('0.36');
  await expect(dialog.getByRole('status')).toContainText('0.32 mm');
  await dialog.getByLabel('Layer height (mm)').fill('0.2');
  await dialog.getByLabel('Preferred slicer').selectOption('orca');
  await dialog.getByLabel('Name').fill('<b>Shop</b>');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('header a[href="#about"]')).toBeFocused();
  expect(await page.evaluate(() => currentPrinter())).toEqual({
    name: '<b>Shop</b>',
    width: 256,
    depth: 256,
    height: 256,
    nozzle: 0.4,
    layer: 0.2,
    ams: true,
    slicer: 'orca',
    preset: 'x1c',
  });
  await page.reload();
  await page.evaluate(() => openPrinters());
  await expect(dialog.getByLabel('Saved printers')).toContainText('<b>Shop</b> · 256 × 256 mm · in use');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => openPrinters());
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Delete' }).click();
  expect(await page.evaluate(() => currentPrinter())).toBeNull();
});

test('larger printer presets show full beds and set usable baseplate space', async ({page}) => {
  await page.goto('/#gridclick');
  const grid = page.frameLocator('iframe[title=Baseplates]');
  await expect(grid.locator('#settings:not([inert])')).toBeVisible();
  await page.evaluate(() => openPrinters());
  const dialog = page.getByRole('dialog', {name:'Printer'});
  for (const [name, bed, height] of [
    ['Elegoo Neptune 4 Max', 420, 480], ['Prusa CORE One L', 300, 330], ['Prusa XL', 360, 360],
  ]) {
    await dialog.getByLabel('Start from').selectOption({label: name + ' · ' + bed + ' × ' + bed + ' mm'});
    await expect(dialog.getByLabel('Bed width (mm)')).toHaveValue(String(bed));
    await expect(dialog.getByLabel('Bed depth (mm)')).toHaveValue(String(bed));
    await expect(dialog.getByLabel('Build height (mm)')).toHaveValue(String(height));
  }
  await dialog.locator('input[name=name]').press('Enter');
  await expect(grid.locator('[name=printer] option:checked')).toHaveText('Prusa XL · 360 × 360 mm');
  await expect(grid.locator('[name=bed_size_0]')).toHaveValue('350');
  await expect(grid.locator('[name=bed_size_1]')).toHaveValue('350');
});

test('damaged printer data is ignored', async ({ page }) => {
  await page.goto('/');
  for (const value of [
    '{',
    'null',
    '{"active":"a","profiles":[{"id":"a","name":"x","width":"9"}]}',
    '{"profiles":5}',
  ]) {
    await page.evaluate((v) => localStorage.setItem('makerworkbox.printers.v1', v), value);
    expect(await page.evaluate(() => currentPrinter())).toBeNull();
  }
});

test('open tools follow the shared printer', async ({ page }) => {
  await page.goto('/#gridclick');
  const grid = page.frameLocator('iframe[src="/gridclick/"]');
  await expect(grid.locator('[name=printer]')).toHaveValue('h3c');
  await page.evaluate(() => {
    location.hash = '#labels';
  });
  const labels = page.frameLocator('iframe[src="/labels/"]');
  await expect(labels.getByLabel('Bed width (mm)')).toHaveValue('250');
  await page.evaluate(() => {
    location.hash = '#bins';
  });
  const bins = page.frameLocator('iframe[src="/bins/"]');
  await bins.locator('#width').fill('5');
  await expect(bins.locator('#bed-warning')).toBeHidden();
  await use(page, printer);
  await expect(bins.locator('#bed-warning')).toContainText('Too large for Garage mini');
  await expect(grid.locator('[name=printer]')).toHaveValue('custom');
  await expect(grid.locator('[name=bed_size_0]')).toHaveValue('170');
  await expect(grid.locator('[name=original_layer]')).toHaveValue('0.16');
  await expect(labels.getByLabel('Bed width (mm)')).toHaveCount(0);
  await expect(labels.getByText('Garage mini · 180 × 180')).toHaveCount(1);
  await expect(labels.getByLabel('Print surface')).toHaveValue('');
  await use(page, {
    ...printer,
    name: 'X1C',
    width: 256,
    depth: 256,
    layer: 0.2,
    ams: true,
    preset: 'x1c',
  });
  await expect(grid.locator('[name=printer]')).toHaveValue('x1c');
  await expect(bins.locator('#bed-warning')).toBeHidden();
  await expect(labels.getByLabel('Print surface')).toHaveValue('flush');
});

test('a shared printer never overrides settings in a link', async ({ page }) => {
  await page.goto('/');
  await use(page, printer);
  await page.goto('/gridclick/?plate_size=84,84&printer=x2d&bed_size=60,100');
  await expect(page.locator('[name=printer]')).toHaveValue('x2d');
  await expect(page.locator('[name=bed_size_0]')).toHaveValue('60');
  await expect(page.locator('#printer-warning')).toContainText('differ from your shared printer');
});

test('the preferred slicer comes first', async ({ page }) => {
  await page.goto('/bins/');
  await use(page, printer);
  await page.locator('#slicer').click({ timeout: 20000 });
  await page.getByRole('button', { name: 'Prepare slicer links' }).click();
  await expect(page.locator('.slicer-links a').first()).toHaveText('Open in Bambu Studio');
  await expect(page.locator('.slicer-links a')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await use(page, { ...printer, slicer: 'prusa' });
  await page.locator('#slicer').click();
  await expect(page.locator('.slicer-picker .primary')).toHaveText('Download 3MF for PrusaSlicer');
});

test('bins open a matching label draft without losing an unfinished one', async ({ page }) => {
  await page.goto('/#storehouse');
  const bin = page.frameLocator('iframe[title="Storehouse"]');
  await bin.locator('[name=label]').selectOption('v2');
  await bin.locator('[name=units]').selectOption('0.8');
  await bin.getByRole('button', { name: /Make matching label/ }).click();
  const labels = page.frameLocator('iframe[src="/labels/"]');
  const dialog = labels.getByRole('dialog', { name: 'New label' });
  await expect(dialog.getByRole('button', { name: 'Harbor Freight' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByText('27.6 × 11 mm')).toHaveCount(1);
  await dialog.locator('#nl-t1').fill('M5');
  await page.evaluate(() => {
    location.hash = '#bins';
  });
  const gf = page.frameLocator('iframe[src="/bins/"]');
  await gf.locator('#units').fill('2');
  await gf.getByRole('button', { name: /Make matching label/ }).click();
  await expect(dialog.locator('#nl-t1')).toHaveValue('M5');
  await dialog.getByRole('button', { name: 'Add label' }).click();
  await expect(dialog.getByRole('button', { name: 'Gridfinity' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByText('78.0 × 11 mm')).toHaveCount(1);
  await expect(dialog.locator('#nl-t1')).toHaveValue('');
  await page.reload();
  await expect(labels.getByText('M5', { exact: true })).toHaveCount(1);
  await expect(dialog).toHaveCount(0);
});

test('makeLabels adds a batch once, whether the planner is open or not', async ({ page }) => {
  await page.goto('/');
  await use(page, printer);
  await page.evaluate(() => makeLabels({ system: 'hf', units: 1, texts: ['M3', ' M4 ', ''] }));
  const labels = page.frameLocator('iframe[src="/labels/"]');
  await expect(labels.locator('.library li')).toHaveCount(8);
  await page.evaluate(() => makeLabels({ system: 'gf', units: 2, texts: ['M3'] }));
  await expect(labels.locator('.library li')).toHaveCount(9);
  await page.reload();
  await expect(labels.locator('.library li')).toHaveCount(9);
  const added = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('makerworkbox.labels.v1')).labels.slice(-3),
  );
  expect(added.map((l) => [l.text1.text, l.target, l.width_u, l.surface])).toEqual([
    ['M3', 'hf', 1, 'emboss'],
    ['M4', 'hf', 1, 'emboss'],
    ['M3', 'gridfinity', 2, 'emboss'],
  ]);
  for (const bad of [
    { system: 'x', units: 1 },
    { system: 'gf', units: 99 },
  ])
    expect(
      await page.evaluate((v) => {
        try {
          makeLabels(v);
        } catch (e) {
          return e.message;
        }
      }, bad),
    ).toMatch(/Choose/);
});

test('a bin with several sockets opens that many drafts, and cancel discards them', async ({ page }) => {
  await page.goto('/#storehouse');
  const bin = page.frameLocator('iframe[title="Storehouse"]');
  await bin.locator('[name=label]').selectOption('v2');
  await bin.locator('#width').fill('3');
  await bin.locator('#across').fill('2');
  await bin.locator('[name=distribution]').selectOption('columns');
  const send = bin.getByRole('button', { name: 'Make 3 matching labels →' });
  await send.click();
  const labels = page.frameLocator('iframe[src="/labels/"]');
  const grid = labels.getByRole('dialog', { name: 'Quick edit and defaults' });
  await expect(grid.getByLabel('Row 7 text1')).toBeFocused();
  await expect(grid.locator('tbody tr')).toHaveCount(9);
  await grid.getByRole('button', { name: 'Cancel' }).click();
  await expect(labels.locator('.library li')).toHaveCount(6);
  await page.evaluate(() => {
    location.hash = '#storehouse';
  });
  await send.click();
  await grid.getByLabel('Row 7 text1').fill('M3');
  await grid.getByLabel('Row 8 text1').fill('M4');
  // A batch that arrives now must wait, or saving this grid would fail.
  await page.evaluate(() => makeLabels({ system: 'gf', units: 1, texts: ['Later'] }));
  await expect(labels.getByText('Your matching labels open next.')).toHaveCount(1);
  await grid.getByRole('button', { name: 'Save changes' }).click();
  await expect(grid).toHaveCount(0);
  await expect(labels.locator('.library li')).toHaveCount(10);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('makerworkbox.labels.v1')).labels.slice(-4),
  );
  expect(saved.map((l) => [l.text1.text, l.target])).toEqual([
    ['M3', 'hf'],
    ['M4', 'hf'],
    ['', 'hf'],
    ['Later', 'gridfinity'],
  ]);
  await expect(labels.getByRole('button', { name: 'Download plate 3MF (10)' })).toBeVisible();
});

test('typing in a label dialog keeps focus while the planner updates', async ({ page }) => {
  await page.goto('/labels/');
  await page.getByRole('button', { name: '+ New label' }).click();
  const text = page.locator('#nl-surface');
  await text.focus();
  await page.evaluate(() => dispatchEvent(new CustomEvent('label-progress', { detail: 0.5 })));
  await expect(page.getByRole('progressbar', { name: 'Generating labels' })).toHaveCount(1);
  await page.waitForTimeout(200);
  await expect(text).toBeFocused();
});

test('a low build height warns on the actual mesh and prevents queue export', async ({ page }) => {
  await page.goto('/');
  await use(page, { ...printer, height: 40 });
  await page.click('header a[href="#storehouse"]');
  const bin = page.frameLocator('iframe[title="Storehouse"]');
  await expect(bin.locator('#height-warning')).toContainText('40 mm', { timeout: 15000 });
  await bin.getByText('+ Queue', { exact: true }).click();
  await page.click('#build-batch');
  await expect(page.locator('#wb-note')).toContainText('build height');
  await page.click('#dismiss');
  await use(page, { ...printer, height: 100 });
  await expect(bin.locator('#height-warning')).toBeHidden();
});

test('case layer follows the shared profile until edited locally', async ({ page }) => {
  await page.goto('/');
  await use(page, printer);
  await page.goto('/#cases');
  const tool = page.frameLocator('iframe[title=Cases]');
  await expect(tool.locator('[name=layer]')).toHaveValue('0.16');
  await tool.locator('#lid-style').selectOption('window');
  await tool.locator('[name=layer]').fill('0.18');
  await use(page, { ...printer, layer: 0.24 });
  await expect(tool.locator('[name=layer]')).toHaveValue('0.18');
  await page.evaluate(() =>
    window.makeLabels({
      system: 'case',
      units: 1,
      nameplate: { width: 80, height: 14 },
      size: 6,
      title: 'Bits',
    }),
  );
  const labels = page.frameLocator('iframe[title=Labels]');
  await expect(labels.locator('#nl-surface')).toHaveValue('emboss');
});
