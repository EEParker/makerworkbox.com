import { test, expect } from '@playwright/test';

const editor = (page) => page.frameLocator('iframe[title="SCAD editor"]');
// The size of the model in the corner of the view.
const size = async (page) =>
  (await editor(page).locator('.readout output').allTextContents()).map(Number);
const source = (page) => editor(page).locator('.cm-content').innerText();

test('the SCAD editor follows the theme and puts models into the print queue', async ({ page }) => {
  await page.goto('/#cad');
  const cad = editor(page);
  await expect(cad.locator('.cm-content')).toBeVisible({ timeout: 20000 });
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(cad.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(cad.locator('html')).toHaveAttribute('data-theme', 'light');
  await cad.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText('color("red") cube([30, 20, 10]);');
  await expect.poll(() => size(page)).toEqual([30, 20, 10]);
  await cad.getByRole('button', { name: 'Export' }).click();
  await cad.getByText('Add to print queue').click();
  const queue = page.getByRole('dialog');
  await expect(queue).toBeVisible();
  await expect(queue.locator('#wb-body')).toContainText('Parts box');
  await queue.getByRole('button', { name: /Build/ }).click();
  await expect(queue.locator('#wb-body')).toContainText(/1 (build )?plate/, { timeout: 20000 });
});

for (const [hash, title, call] of [
  ['bins', 'Bins', 'gridfinity_cup'],
  ['storehouse', 'Storehouse', 'difference'],
])
  test('a bin from ' + title + ' can be changed in the SCAD editor', async ({ page }) => {
    await page.goto('/#' + hash);
    const designer = page.frameLocator('iframe[title="' + title + '"]');
    await expect(designer.locator('#status')).toContainText('Ready', { timeout: 30000 });
    const expected = (await designer.locator('#measure').innerText()).match(/[\d.]+/g).map(Number);
    await designer.getByRole('button', { name: 'Edit in SCAD' }).click();
    await expect.poll(() => size(page), { timeout: 30000 }).toEqual(expected);
    // The call is the user's own code, so that the view can change it.
    await expect(editor(page).getByRole('treeitem', { name: call }).first()).toBeVisible();
    expect(await source(page)).toContain('/* [Settings] */');
    await expect(editor(page).locator('.log')).not.toContainText(/WARNING|ERROR/);
  });

test('every model that is sent reaches the editor', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const model = (name, size) => ({
      name,
      files: { 'part.scad': 'module part() cube(size);\n' },
      library: 'part.scad',
      settings: { size },
      call: 'part();',
    });
    // Before the editor is there, and with the name of the library.
    editModel(model('first', [1, 2, 3]));
    editModel(model('part', [0.13333333333333333, 5, 6]));
  });
  await expect.poll(() => size(page), { timeout: 20000 }).toEqual([0.13, 5, 6]);
  expect(await source(page)).toContain('size = [0.13333333333333333,5,6];');
  // While its frame loads again.
  const reloaded = page.waitForEvent('framenavigated', (frame) => frame.url().includes('/cad/'));
  await page.evaluate(() => {
    document.querySelector('iframe[title="SCAD editor"]').contentWindow.location.reload();
    editModel({
      name: 'third',
      files: { 'part.scad': 'module part() cube(size);' },
      library: 'part.scad',
      settings: { size: 7 },
      call: 'part();',
    });
  });
  await reloaded;
  await expect.poll(() => size(page), { timeout: 20000 }).toEqual([7, 7, 7]);
  await editor(page).getByRole('button', { name: 'Open or create a project' }).click();
  for (const name of ['first', 'part', 'third · Current'])
    await expect(
      editor(page).getByRole('dialog').getByText(name, { exact: true }).first(),
    ).toBeVisible();
});

test('baseplates and labels can be changed in the SCAD editor', async ({ page }) => {
  await page.goto('/#gridclick');
  await page
    .frameLocator('iframe[src="/gridclick/"]')
    .getByRole('button', { name: 'Edit in SCAD' })
    .click();
  await expect.poll(async () => (await size(page))[2], { timeout: 30000 }).toBe(4);
  expect(await source(page)).toContain('include <gridflock.scad>');
  await page.evaluate(() => {
    openTool('#gridclick', { plate_size: '84,84', original_part: 'stack', original_copies: '3' });
  });
  await page
    .frameLocator('iframe[src^="/gridclick/?"]')
    .getByRole('button', { name: 'Edit in SCAD' })
    .click();
  await expect.poll(async () => (await size(page))[2], { timeout: 30000 }).toBeCloseTo(12.4, 1);

  await page.locator('header [href="#labels"]').click();
  const labels = page.frameLocator('iframe[title="Labels"]');
  await labels.getByRole('button', { name: 'Edit label', exact: true }).click();
  await labels.locator('#nl-surface').selectOption('emboss');
  await labels.getByRole('button', { name: 'Save changes' }).click();
  await labels.getByRole('button', { name: 'More', exact: true }).click();
  await labels.getByRole('button', { name: 'Edit label in SCAD' }).click();
  await expect.poll(() => source(page)).toContain('include <Cullenect.scad>');
  await expect.poll(async () => (await size(page))[1], { timeout: 30000 }).toBe(11);
  // The planner makes this text smaller, so that it fits beside the screw.
  expect(await source(page)).not.toContain('Text1_Font_Size = 5;');
  await expect(editor(page).locator('.log')).not.toContainText(/WARNING|ERROR/);
  // Plates for the AMS have flush labels, whatever the label itself says.
  const surface = async () => /label_surface = (\d)/i.exec(await source(page))?.[1];
  expect(await surface()).toBe('2');
  await page.locator('header [href="#labels"]').click();
  await labels.getByLabel('Print surface').selectOption('');
  await labels.getByRole('button', { name: 'More', exact: true }).click();
  await labels.getByRole('button', { name: 'Edit label in SCAD' }).click();
  await expect.poll(surface).toBe('0');
});

test('a clear case lid keeps its window geometry and dimensions in SCAD', async ({ page }) => {
  await page.goto('/#cases');
  const tool = page.frameLocator('iframe[title=Cases]');
  await tool.locator('#lid-style').selectOption('window');
  await tool.getByRole('button', { name: 'Lid', exact: true }).click();
  await expect(tool.locator('#status')).toHaveText('Ready', { timeout: 20000 });
  const dims = (await tool.locator('#measure').innerText()).match(/[\d.]+/g).map(Number);
  await tool.getByRole('button', { name: 'Edit in SCAD' }).click();
  await expect.poll(() => size(page), { timeout: 20000 }).toEqual(dims);
  await expect(editor(page).locator('.log')).toContainText(/238, 196/);
  await editor(page).getByRole('spinbutton', { name: 'Width', exact: true }).fill('5');
  await expect.poll(() => size(page), { timeout: 15000 }).toEqual([dims[0] - 42, dims[1], dims[2]]);
  await expect(editor(page).locator('.log')).toContainText(/196, 196/);
  await expect(editor(page).locator('.log')).not.toContainText(/ERROR/);
});

test('SCAD card and toolbar share a themed editor on phones and desktop', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('main a[href="#cad"]').click();
  const cad = editor(page);
  await expect(cad.locator('.cm-content')).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => (await size(page))[0], { timeout: 20000 }).toBeGreaterThan(0);
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(cad.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(cad.locator('.toolbar')).toHaveCSS(
        'background-color',
        theme === 'dark' ? 'rgb(37, 43, 47)' : 'rgb(255, 255, 255)',
      );
      await cad
        .locator('.toolbar')
        .evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
      expect(await cad.locator('.toolbar .run').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
        true,
      );
      await page.screenshot({ path: info.outputPath('cad-' + width + '-' + theme + '.png') });
      expect(await cad.locator('.toolbar').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
        true,
      );
    }
  }
});

test('edit template as a copy without replacing the original generator', async ({ page }) => {
  await page.goto('/#bins');
  const bins = page.frameLocator('iframe[title=Bins]');
  await bins.locator('#width').fill('3');
  await bins.getByRole('button', { name: 'Edit in SCAD' }).click();
  const templates = page.locator('#scad-templates button').first();
  await expect.poll(async () => (await size(page))[0], { timeout: 20000 }).toBeCloseTo(125.5, 0);
  await templates.click();
  await page.locator('#scad-picker section button').first().click();
  const draft = page.frameLocator('#scad-draft');
  await expect(draft.locator('#width')).toHaveValue('3');
  await draft.locator('#width').fill('4');
  await page.locator('header a[href="#bins"]').click();
  await expect(bins.locator('#width')).toHaveValue('3');
  await page.locator('header a[href="#cad"]').click();
  await expect(draft.locator('#width')).toHaveValue('4');
  await draft.getByRole('button', { name: 'Open copy in SCAD' }).click();
  await expect.poll(async () => (await size(page))[0], { timeout: 20000 }).toBeCloseTo(167.5, 0);
  await page.locator('header a[href="#bins"]').click();
  await expect(bins.locator('#width')).toHaveValue('3');
  await page.locator('header a[href="#cad"]').click();
  await templates.click();
  await page.locator('#scad-picker').getByRole('button', { name: 'Labels' }).click();
  await expect(draft.getByRole('button', { name: 'Open copy in SCAD' })).toBeVisible();
  await templates.click();
  await expect(page.locator('#scad-draft')).toBeHidden();
  await page.getByRole('button', { name: 'Resume draft' }).click();
  await expect(draft.getByRole('button', { name: 'Open copy in SCAD' })).toBeVisible();
  await templates.click();
  await expect(editor(page).locator('.cm-content')).toBeVisible();
});

test('built-in example exposes working controls on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#cad');
  const cad = editor(page);
  await expect(cad.locator('.cm-content')).toBeVisible();
  await page.locator('#scad-templates').getByText('Examples…').click();
  await cad.getByRole('button', { name: 'Combine shapes' }).click();
  await cad.getByRole('button', { name: 'Parameters', exact: true }).click();
  const radius = cad.getByRole('spinbutton', { name: 'Radius', exact: true });
  await expect(radius).toHaveValue('10');
  await radius.fill('11');
  await expect(radius).toHaveValue('11');
  await cad.getByRole('button', { name: 'Model', exact: true }).click();
  await expect.poll(async () => (await size(page))[0], { timeout: 10000 }).toBeCloseTo(66.5, 1);
});

test('copy a tool pocket to SCAD without changing the planner',async({page})=>{
  await page.goto('/#planner');
  await page.click('#add-tool');
  await page.fill('[name=title]','Driver');
  await page.check('[name=grips]');
  await page.click('.pocket-dialog [type=submit]');
  await page.click('#plan-scad');
  await expect.poll(async()=> (await size(page))[0],{timeout:20000}).toBeCloseTo(125.5,1);
  await expect.poll(async()=> (await size(page))[1]).toBeCloseTo(83.5,1);
  await expect(editor(page).locator('.log')).not.toContainText(/WARNING|ERROR/);
  await expect(editor(page).getByRole('treeitem',{name:'difference'}).first()).toBeVisible();
  await page.click('header a[href="#planner"]');
  await expect(page.locator('.tool-tile')).toContainText('Driver');
});
