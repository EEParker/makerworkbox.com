import { test, expect } from '@playwright/test';
import { unzipSync } from 'fflate';

for (const path of ['/bins/', '/bins/storehouse.html', '/gridclick/?plate_size=84,84&bed_size=50,100&original_part=stack']) {
  test('prepare explicit slicer links for ' + path, async ({ page }) => {
    let transfers = 0;
    page.on('request', r => { if (r.method() === 'POST') transfers++; });
    await page.goto(path);
    if (path.startsWith('/gridclick')) {
      await expect(page.locator('#status')).toHaveText('Preview ready', { timeout: 20000 });
      await expect(page.locator('#slicer')).toBeDisabled();
      await page.click('#export-button');
    }
    await page.locator('#slicer').click({timeout: 20000});
    const picker = page.locator('.slicer-picker');
    await expect(picker).toBeVisible();
    const download = page.waitForEvent('download');
    await picker.getByText(/Download 3MF for PrusaSlicer/).click();
    const fs = await import('node:fs');
    const original = fs.readFileSync(await (await download).path());
    expect(unzipSync(original)['3D/3dmodel.model']).toBeTruthy();
    expect(transfers).toBe(0);
    await picker.getByText('Prepare slicer links').click();
    const anchors = picker.locator('a');
    await expect(anchors).toHaveCount(3);
    const urls = await anchors.evaluateAll(links => links.map(a => a.href));
    const url = new URL(urls[0]).searchParams.get('file');
    expect(url.startsWith(new URL(page.url()).origin + '/slicer/projects/')).toBeTruthy();
    expect(url.endsWith('.3mf')).toBeTruthy();
    expect(urls).toEqual(['orcaslicer','bambustudio','crealityprintlink'].map(s => s + '://open?file=' + url));
    const response = await page.request.get(url);
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).equals(original)).toBeTruthy();
    expect(transfers).toBe(1);
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
  });
}
