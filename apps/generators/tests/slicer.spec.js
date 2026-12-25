import { test, expect } from '@playwright/test';
import { unzipSync } from 'fflate';

for (const path of [
  '/bins/',
  '/bins/storehouse.html',
  '/gridclick/?plate_size=84,84&bed_size=50,100&original_part=stack',
]) {
  test('prepare explicit slicer links for ' + path, async ({ page }) => {
    let transfers = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST') transfers++;
    });
    await page.goto(path);
    if (path.startsWith('/gridclick')) {
      await expect(page.locator('#status')).toHaveText('Preview ready', { timeout: 20000 });
      await expect(page.locator('#slicer')).toBeDisabled();
      await page.click('#export-button');
    }
    await page.locator('#slicer').click({ timeout: 20000 });
    const picker = page.locator('.slicer-picker');
    await expect(picker).toBeVisible();
    await expect
      .poll(() =>
        picker
          .locator('img')
          .evaluateAll((images) => images.filter((img) => img.complete && img.naturalWidth > 0).length),
      )
      .toBe(5);
    await expect(picker.getByRole('button', { name: 'Download 3MF for Cura' })).toBeVisible();
    const download = page.waitForEvent('download');
    await picker.getByText(/Download 3MF for PrusaSlicer/).click();
    const fs = await import('node:fs');
    const original = fs.readFileSync(await (await download).path());
    expect(unzipSync(original)['3D/3dmodel.model']).toBeTruthy();
    expect(transfers).toBe(0);
    await picker.getByText('Prepare slicer links').click();
    const anchors = picker.locator('a');
    await expect(anchors).toHaveCount(3);
    expect(
      await anchors.locator('img').evaluateAll((images) => images.map((img) => img.getAttribute('src'))),
    ).toEqual(['orca', 'bambu', 'creality'].map((id) => '/bins/slicers/' + id + '.png'));
    const urls = await anchors.evaluateAll((links) => links.map((a) => a.href));
    const url = new URL(urls[0]).searchParams.get('file');
    expect(url.startsWith(new URL(page.url()).origin + '/slicer/projects/')).toBeTruthy();
    expect(url.endsWith('.3mf')).toBeTruthy();
    expect(urls).toEqual(
      ['orcaslicer', 'bambustudio', 'crealityprintlink'].map((s) => s + '://open?file=' + url),
    );
    const response = await page.request.get(url);
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).equals(original)).toBeTruthy();
    expect(transfers).toBe(1);
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
  });
}
test('slicer logos and local downloads fit on a phone in dark mode', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/bins/');
  await page.click('#slicer');
  const dialog = page.locator('.slicer-picker');
  await expect(dialog.locator('.prepare')).toBeVisible();
  await expect(dialog.locator('img')).toHaveCount(5);
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.screenshot({ path: info.outputPath('slicer-phone.png') });
  const dl = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download 3MF for Cura' }).click();
  expect((await dl).suggestedFilename()).toMatch(/\.3mf$/);
  await dialog.locator('.prepare').click();
  await expect(dialog.locator('.slicer-links a')).toHaveCount(3);
  await dialog.screenshot({ path: info.outputPath('slicer-ready.png') });
});
