import { test, expect } from '@playwright/test';

test('case previews share repeated bin meshes and skip packaging', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== top) return;
    const bins = Array.from({ length: 6 }, (_, i) => ({
      x: i % 3,
      y: Math.floor(i / 3),
      w: 1,
      d: 1,
      text: '',
    }));
    localStorage.setItem(
      'makerworkbox.layout.v1',
      JSON.stringify({
        profile: 'gf',
        interior: true,
        width: 126,
        depth: 84,
        height: 4,
        bins,
      }),
    );
  });
  await page.goto('/#cases');
  const c = page.frameLocator('iframe[title=Cases]');
  await c.locator('[name=width]').fill('3');
  await c.locator('[name=depth]').fill('2');
  const stats = () =>
    c.locator('body').evaluate((el) => el.ownerDocument.defaultView.printModel?.interior);
  await expect.poll(stats, { timeout: 25000 }).toMatchObject({ count: 6, unique: 1, built: 1 });
  await c.locator('#assembly summary').click();
  await c.locator('#opening').press('Home');
  await expect.poll(stats, { timeout: 25000 }).toMatchObject({ count: 6, unique: 1, built: 0 });
  const colored = await page.evaluate(async () => {
    const worker = new Worker('/bins/worker.js?model=bins', { type: 'module' });
    try {
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if (data.stage) return;
          if (data.error) return reject(Error(data.error));
          resolve([data.mesh.length, data.preview.length, data.stats.projectBytes, !!data.project]);
        };
        worker.onerror = () => reject(Error('Preview worker failed'));
        worker.postMessage({
          interior: true,
          width: 1,
          depth: 1,
          height: 4,
          columns: 1,
          rows: 1,
          units: 1,
          wall: 'back',
          position: 'fill',
          style: 'disabled',
          lip: 'reduced',
          paint: 'rim',
          bodyColor: '#ffffff',
          accent: '#008866',
        });
      });
    } finally {
      worker.terminate();
    }
  });
  expect(colored[0]).toBeGreaterThan(84);
  expect(colored.slice(1)).toEqual([2, 0, false]);
});
