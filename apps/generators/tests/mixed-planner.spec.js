import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';

test('planner reset can be cancelled, undone and persisted', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#planner');
  await page.fill('#wide', '168');
  await page.click('#apply');
  await page.click('#add');
  await page.fill('#caption', 'M3');
  const tiles = page.locator('#case-grid .tile');
  await page.click('#plan-reset');
  await page.keyboard.press('Escape');
  await expect(tiles).toHaveCount(1);
  await page.click('#plan-reset');
  await page.getByRole('button', { name: 'Clear bins' }).click();
  await expect(tiles).toHaveCount(0);
  await expect(page.locator('#wide')).toHaveValue('168');
  await page.click('#plan-undo');
  await expect(tiles).toContainText('M3');
  await page.click('#plan-reset');
  await page.getByRole('button', { name: 'Restore planner defaults' }).click();
  await expect(page.locator('#wide')).toHaveValue('420');
  await page.reload();
  await expect(page.locator('#wide')).toHaveValue('420');
  await expect(tiles).toHaveCount(0);
});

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

test('queue builds repeated designs once and keeps every copy after reload', async ({ page }) => {
  await page.goto('/#planner');
  const workers = [];
  page.on('worker', (w) => workers.push(w.url()));
  await page.evaluate(async () => {
    const settings = {
      width: 1,
      depth: 1,
      height: 4,
      lip: 'reduced',
      columns: 1,
      rows: 1,
      wall: 'back',
      position: 'center',
      style: 'disabled',
      units: 1,
      scoop: false,
      paint: 'plain',
    };
    await window.enqueuePrint(
      ...[1, 2, 1, 2].map((width, i) => ({
        name: 'Queue ' + i,
        kind: 'bin',
        model: 'bins',
        settings: { ...settings, width },
      })),
    );
  });
  await page.click('#build-batch');
  await expect(page.locator('#result details p')).toContainText('2 generated · 2 reused', {
    timeout: 20000,
  });
  expect(workers.filter((url) => url.includes('/bins/worker.js'))).toHaveLength(1);
  await expect(page.locator('#queue-status')).toContainText('Queue saved');
  await page.reload();
  await page.click('#wb [data-panel=queue]');
  await page.click('#build-batch');
  await expect(page.locator('#result details p')).toContainText('0 generated · 0 reused · 4 ready');
  expect(workers.filter((url) => url.includes('/bins/worker.js'))).toHaveLength(1);
});

test('named pockets are safe XML and separate files work even on a smaller bed', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add-tool');
  const name = 'Wrench & "ratchet" <kit> ../$&';
  await page.fill('[name=title]', name);
  await page.click('.pocket-dialog [type=submit]');
  await page.click('#batch');
  await page.fill('#jobs input', '2');
  const download = async (selector) => {
    const ready = page.waitForEvent('download', { timeout: 7000 });
    await page.click(selector);
    return unzipSync(readFileSync(await (await ready).path()));
  };
  await page.click('#build-batch');
  const bundle = await download('#result .primary');
  for (const key of ['Metadata/model_settings.config', '3D/3dmodel.model']) {
    const xml = strFromU8(bundle[key]);
    expect(xml).toContain('Wrench &amp; &quot;ratchet&quot; &lt;kit&gt;');
    expect(
      await page.evaluate(
        (xml) => !new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror'),
        xml,
      ),
    ).toBe(true);
  }
  await page.fill('#bedW', '');
  await page.fill('#bedD', '80');
  const zip = await download('#separate-files');
  const files = Object.keys(zip).filter((k) => k.endsWith('.3mf'));
  expect(files).toHaveLength(1);
  expect(files[0]).toContain('2x');
  expect(files[0]).not.toMatch(/[\/\\]/);
  expect(strFromU8(zip['Parts.txt'])).toContain(files[0]);
  expect(unzipSync(zip[files[0]])['3D/3dmodel.model']).toBeDefined();
});

test('separate colored projects keep the queued printer when another printer is active', async ({
  page,
}) => {
  await page.goto('/#planner');
  await page.evaluate(() => {
    const profile = {
      id: 'small',
      name: 'Small bed',
      height: 190,
      width: 180,
      depth: 180,
      nozzle: 0.6,
      layer: 0.2,
      ams: false,
      preset: '',
      slicer: '',
    };
    localStorage.setItem(
      'makerworkbox.printers.v1',
      JSON.stringify({ version: 1, active: profile.id, profiles: [profile] }),
    );
  });
  await page.reload();
  await page.selectOption('#planner-colors [name=paint]', 'single');
  await page.click('#add');
  await page.click('#batch');
  await expect(page.locator('#bedW')).toHaveValue('180');
  await expect(page.locator('#queue-status')).toContainText('Queue saved');
  await page.evaluate(() => localStorage.removeItem('makerworkbox.printers.v1'));
  await page.reload();
  await page.click('#wb [data-panel=queue]');
  await expect(page.locator('#jobs')).toContainText('Printer changed');
  const exportFile = page.waitForEvent('download', { timeout: 10000 });
  await page.click('#separate-files');
  const files = unzipSync(readFileSync(await (await exportFile).path()));
  const project = unzipSync(files[Object.keys(files).find((key) => key.endsWith('.3mf'))]);
  const profile = JSON.parse(strFromU8(project['Metadata/project_settings.config']));
  expect(profile.printable_area).toContain('180x180');
  expect(profile.nozzle_diameter).toEqual(['0.6']);
});

test('return to a linked clear stacking case after reloading the planner', async ({ page }) => {
  // Ensure a cached child frame can't initialize ahead of the dashboard modules.
  await page.route('**/workbox.js', async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.fulfill({ response });
  });
  await page.goto('/#cases');
  const c = page.frameLocator('iframe[title=Cases]');
  await c.locator('[name=width]').fill('3');
  await c.locator('[name=depth]').fill('2');
  await c.locator('#lid-style').selectOption('both');
  await expect(c.locator('#plan-case')).toBeVisible({ timeout: 6000 });
  await c.locator('#plan-case').click();
  await page.click('#add-tool');
  await page.click('.pocket-dialog [type=submit]');
  await page.reload();
  await page.click('#return-case');
  await expect(c.locator('[name=width]')).toHaveValue('3');
  await expect(c.locator('[name=depth]')).toHaveValue('2');
  await expect(c.locator('#lid-style')).toHaveValue('both');
  await expect(c.locator('#interior-note')).toContainText('1 planned bin');
  await expect
    .poll(
      () => c.locator('body').evaluate((el) => el.ownerDocument.defaultView.printModel?.interior?.count),
      { timeout: 25000 },
    )
    .toBe(1);
});

test('toolbar navigation follows the linked shell and prompts before replacing a different case', async ({
  page,
}) => {
  await page.goto('/#cases');
  const c = page.frameLocator('iframe[title=Cases]');
  await c.locator('[name=width]').fill('3');
  await c.locator('[name=depth]').fill('2');
  await c.locator('#plan-case').click();
  await page.click('#add');
  await page.click('#return-case');
  await c.locator('#lid-style').selectOption('both');
  await page.click('header a[href="#planner"]');
  await page.reload();
  await page.click('header a[href="#cases"]');
  await expect(c.locator('#lid-style')).toHaveValue('both');
  await expect(c.locator('[name=width]')).toHaveValue('3');
  await c.locator('[name=width]').fill('5');
  await page.click('header a[href="#planner"]');
  const prompts = [];
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.message());
    if (prompts.length === 1) await dialog.dismiss();
    else await dialog.accept();
  });
  await page.click('#return-case');
  expect(prompts).toHaveLength(1);
  await expect(page).toHaveURL(/#planner$/);
  await expect(c.locator('[name=width]')).toHaveValue('5');
  await page.click('#return-case');
  await expect(c.locator('[name=width]')).toHaveValue('3');
  await expect(c.locator('#lid-style')).toHaveValue('both');
});

test('printable layout map and parts CSV agree on tool and bin identifiers', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add-tool');
  await page.fill('[name=title]', '=Probe <script> & "tip"');
  await page.click('.pocket-dialog [type=submit]');
  await page.click('#rotate');
  await page.click('#add');
  const get = async (selector) => {
    const ready = page.waitForEvent('download', { timeout: 6000 });
    await page.click(selector);
    return readFileSync(await (await ready).path(), 'utf8');
  };
  const svg = await get('#assembly-map'),
    csv = await get('#csv');
  expect(csv).toContain('1,capsule,100,22,12,0.5,90,0');
  expect(csv).toContain("'=Probe");
  const details = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    return {
      bad: doc.querySelectorAll('parsererror,script').length,
      width: doc.documentElement.getAttribute('width'),
      names: [...doc.querySelectorAll('g title')].map((el) => el.textContent),
    };
  }, svg);
  expect(details).toEqual({
    bad: 0,
    width: '420mm',
    names: ['1 · =Probe <script> & "tip" · 1 × 3', '2 · Bin · 1 × 1'],
  });
});

test('linked case edits stay out of planner undo and same-size replacements require relinking', async ({
  page,
}) => {
  await page.goto('/#cases');
  const frame = page.frameLocator('iframe[title=Cases]');
  await frame.locator('[name=width]').fill('3');
  await frame.locator('[name=depth]').fill('2');
  await frame.locator('[name=bottom]').fill('6');
  await frame.locator('#plan-case').click();
  await expect(page.locator('#high')).toHaveValue('6');
  await page.fill('#high', '4');
  await page.click('#apply');
  await page.click('#add');
  await page.click('#return-case');
  await frame.locator('#plan-case').click();
  await expect(page.locator('#high')).toHaveValue('4');
  await page.click('#return-case');
  await frame.locator('#lid-style').selectOption('both');
  await page.click('header a[href="#planner"]');
  await page.click('#plan-undo');
  await expect(page.locator('#case-grid .tile')).toHaveCount(0);
  await page.click('#plan-redo');
  await expect(page.locator('#case-grid .tile')).toHaveCount(1);
  const linked = await page.evaluate(async () => {
    const { snapshot, loadLayout } = await import('/layout.js');
    const plan = snapshot();
    const query = new URLSearchParams(plan.caseQuery);
    query.set('lid', '8');
    loadLayout({ ...plan, caseQuery: query.toString() });
    return new URLSearchParams(plan.caseQuery).get('stack');
  });
  expect(linked).toBe('true');
  await page.click('header a[href="#cases"]');
  await expect(frame.locator('#interior-note')).toContainText('another case');
  await expect(frame.locator('#queue-case')).toBeHidden();
});
