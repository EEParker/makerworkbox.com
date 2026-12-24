import { test, expect } from '@playwright/test';
test('default drawer with five copies per stack', async ({ page }) => {
  test.skip(!process.env.FULL_DRAWER, 'Long browser stress check');
  test.setTimeout(280000);
  page.on('pageerror', (e) => console.log(e.message));
  const blocked = [];
  await page.route(/\/(openscad\.(?:js|wasm)|runtime\.js|model\.zip)(\?|$)/, (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  await page.goto('/gridclick/?original_part=stack&original_copies=5');
  const status = page.locator('#status');
  await page.evaluate(() =>
    new MutationObserver(() => console.log(document.querySelector('#status').innerText)).observe(
      document.querySelector('#status'),
      { childList: true, subtree: true },
    ),
  );
  page.on('console', (m) => {
    if (m.type() === 'log') console.log(m.text().slice(0, 140));
  });
  await expect(status).toHaveText('Preview ready', { timeout: 210000 });
  await expect(page.locator('#model')).toHaveAttribute('data-model-count', '36');
  await page.click('#export-button');
  await expect(status).toHaveText('3MF project ready', { timeout: 55000 });
  await expect(page.locator('#summary')).toContainText('4 build plates');
  await expect(page.locator('#breakdown')).toContainText('Rust + Manifold');
  const report = await page.evaluate(() =>
    performance.getEntriesByName('gridclick:complete').map((m) => m.detail),
  );
  console.log(
    JSON.stringify(
      report.map(({ action, totalMs, workerMs, generationMs, packagingMs }) => ({
        action,
        totalMs,
        workerMs,
        generationMs,
        packagingMs,
      })),
    ),
  );
  const event = page.waitForEvent('download');
  await page.click('#project');
  await (await event).saveAs('artifacts/full-browser.3mf');
  expect(blocked).toEqual([]);
});
