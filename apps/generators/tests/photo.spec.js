import { test, expect } from '@playwright/test';

async function photograph(page, sheet) {
  const base64 = await page.evaluate((sheet) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 660;
    const c = canvas.getContext('2d');
    c.fillStyle = sheet ? 'white' : '#106f53';
    c.fillRect(0, 0, 900, 660);
    c.fillStyle = sheet ? '#ddd' : '#eee';
    for (let i = 90; i <= 810; i += 30) c.fillRect(i, 90, 1, 480);
    for (let i = 90; i <= 570; i += 30) c.fillRect(90, i, 720, 1);
    if (sheet)
      for (const x of [90, 810])
        for (const y of [90, 570]) {
          for (const [side, color] of [
            [27, 'black'],
            [15, 'white'],
            [5, 'black'],
          ]) {
            c.fillStyle = color;
            c.fillRect(x - side / 2, y - side / 2, side, side);
          }
        }
    c.fillStyle = '#182e3c';
    c.fillRect(300, 300, 300, 60);
    c.fillRect(300, 240, 90, 180);
    return canvas.toDataURL().split(',')[1];
  }, sheet);
  await page.setInputFiles('[name=photo]', {
    name: 'tool.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  });
}

test('trace a tool locally, rotate the pocket and export with parts bins', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add-tool');
  await page.fill('.pocket-dialog [name=title]', 'T handle');
  await page.click('#trace-photo');
  const grid = await page.request.get('/planner/calibration-letter.pdf');
  expect((await grid.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await photograph(page, true);
  await expect(page.locator('.photo-dialog .primary')).toBeEnabled();
  await page.click('.photo-dialog canvas');
  await expect(page.locator('.photo-dialog .primary')).toBeEnabled();
  await page.click('.photo-dialog .primary');
  await page.click('.photo-dialog canvas');
  await page.selectOption('[name=method]', 'manual');
  await expect(page.locator('.photo-dialog .primary')).toBeEnabled();
  await page.click('.clear-points');
  await expect(page.locator('.photo-dialog .primary')).toBeDisabled();
  await page.click('.undo-point');
  await page.click('.photo-dialog .primary');
  const pocket = page.locator('.pocket-dialog');
  expect(+(await pocket.locator('[name=width]').inputValue())).toBeCloseTo(100, 0);
  expect(+(await pocket.locator('[name=length]').inputValue())).toBeCloseTo(60, 0);
  await pocket.locator('[name=depth]').fill('22');
  await expect(pocket.locator('[type=submit]')).toBeDisabled();
  await pocket.locator('[name=depth]').fill('12');
  await pocket.locator('[name=grips]').check();
  await pocket.locator('[type=submit]').click();
  await page.click('#rotate');
  await expect(page.locator('#bw')).toHaveValue('2');
  await page.fill('#bw', '1');
  await page.locator('#bw').blur();
  await expect(page.locator('#bw')).toHaveValue('2');
  await page.click('#add');
  await page.reload();
  await expect(page.locator('.tool-tile polygon')).toHaveCount(1);
  const plan = await page.evaluate(() => localStorage.getItem('makerworkbox.layout.v1'));
  expect(plan).not.toContain('data:image');
  expect(JSON.parse(plan).bins[0].tool).toMatchObject({ turn: 1, shape: 'trace', grips: true });
  await expect(page.locator('#labels')).toBeDisabled();
  await page.click('#batch');
  await page.click('#build-batch');
  await expect(page.locator('#result .primary')).toBeVisible({ timeout: 25000 });
  const jobs = await page.evaluate(async () =>
    (await import('/queue.js')).queueSnapshot().jobs.map((j) => j.blob.size),
  );
  expect(jobs).toHaveLength(2);
  expect(jobs.every((n) => n > 1000)).toBeTruthy();
});

test('calibrate an inch mat and manually trace on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  });
  try {
    await page.goto('/#planner');
    await page.tap('#add-tool');
    await page.tap('#trace-photo');
    await page.selectOption('[name=reference]', 'mat');
    await page.selectOption('[name=units]', '25.4');
    await page.fill('[name=across]', '9');
    await page.fill('[name=down]', '6');
    await photograph(page, false);
    const canvas = page.locator('.photo-dialog canvas');
    const tap = async (u, v) => {
      await canvas.scrollIntoViewIfNeeded();
      const rect = await canvas.boundingBox();
      await canvas.tap({ position: { x: u * rect.width, y: v * rect.height } });
    };
    for (const x of [0.1, 0.9]) await tap(x, 90 / 660);
    for (const x of [0.9, 0.1]) await tap(x, 570 / 660);
    await page.tap('.photo-dialog .primary');
    await page.selectOption('[name=method]', 'manual');
    for (const xy of [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ])
      await tap(...xy);
    await page.tap('.photo-dialog .primary');
    const width = await page.locator('.pocket-dialog [name=width]').inputValue();
    expect(Math.abs(Number(width) - 114.3)).toBeLessThan(1);
    await page.tap('.pocket-dialog [type=submit]');
    await expect(page.locator('.tool-tile')).toHaveCount(1);
  } finally {
    await page.close();
  }
});

test('four-point correction and decoded image limits', async ({ page }) => {
  await page.goto('/#planner');
  const result = await page.evaluate(async () => {
    const { projection } = await import('/planner/calibration.js');
    const { photoSize } = await import('/planner/photo-size.js');
    const corners = [
      [100, 100],
      [700, 100],
      [600, 500],
      [200, 500],
    ];
    const map = projection(corners);
    let rejected = false;
    try {
      projection([corners[0], corners[2], corners[1], corners[3]]);
    } catch {
      rejected = true;
    }
    const bytes = new Uint8Array(64),
      v = new DataView(bytes.buffer);
    v.setUint32(0, 0x89504e47);
    v.setUint32(12, 0x49484452);
    v.setUint32(16, 8000);
    v.setUint32(20, 8000);
    let error = '';
    try {
      await photoSize(new Blob([bytes], { type: 'image/png' }));
    } catch (e) {
      error = e.message;
    }
    const canvas = document.createElement('canvas');
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      const file = await new Promise((r) => canvas.toBlob(r, type));
      await photoSize(file);
    }
    return { center: map(0.5, 0.5), rejected, error };
  });
  expect(result.center).toEqual([400, 340]);
  expect(result.rejected).toBeTruthy();
  expect(result.error).toContain('32 megapixels');
});

test('fit check exports a Letter PDF at actual size and tiles large tools', async ({ page }) => {
  await page.goto('/#planner');
  await page.click('#add-tool');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#fit-sheet')]);
  expect(download.suggestedFilename()).toBe('pocket-fit-check.pdf');
  const result = await page.evaluate(async () => {
    const { fitSheet } = await import('/planner/fit-sheet.js');
    const { defaultTool } = await import('/bins/tool-bin.js');
    const read = (tool) => new TextDecoder().decode(fitSheet(tool));
    const small = read(defaultTool),
      big = read({ ...defaultTool, width: 280, length: 280 });
    return {
      pages: big.match(/\/Type \/Page /g).length,
      letter: small.includes('/MediaBox [0 0 792 612]'),
      scale: small.includes('2.83464567 0 0 -2.83464567'),
    };
  });
  expect(result).toEqual({ pages: 4, letter: true, scale: true });
});

test('straightening uses millimeter coordinates even on a rectangular mat', async ({ page }) => {
  await page.goto('/#planner');
  const result = await page.evaluate(async () => {
    const { straighten } = await import('/planner/calibration.js');
    const a = 0.55,
      c = Math.cos(a),
      s = Math.sin(a);
    const trace = [
      [0, 0],
      [100, 0],
      [100, 20],
      [50, 15],
      [0, 20],
    ].map(([x, y]) => [(x * c - y * s + 30) / 240, (y * c + x * s + 25) / 160]);
    return straighten(trace, 240, 160);
  });
  expect(result).toEqual({
    width: 100,
    length: 20,
    points: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.5, 0.75],
      [0, 1],
    ],
  });
});
