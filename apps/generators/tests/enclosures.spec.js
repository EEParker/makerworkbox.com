import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

test('stack heights and port openings reach an editable SCAD project', async ({ page }) => {
  await page.goto('/#cad');
  await page.locator('#scad-templates button').first().click();
  await page.getByRole('button', { name: 'Board enclosures' }).click();
  const draft = page.frameLocator('#scad-draft');
  await draft.locator('#add').click();
  await draft.locator('#add').click();
  const layer = draft.locator('fieldset').last();
  await layer.locator('[name=side]').selectOption('left');
  await layer.locator('[name=across]').fill('2');
  await expect(draft.locator('#status')).toContainText('4 mm');
  await expect(draft.locator('[data-format="3mf"]')).toBeDisabled();
  await layer.locator('[name=across]').fill('20');
  await layer.locator('[name=up]').fill('30');
  await expect(draft.locator('#measure')).toContainText('38 mm', { timeout: 18000 });
  const event = page.waitForEvent('download');
  await draft.locator('[data-format="3mf"]').click();
  const file = unzipSync(readFileSync(await (await event).path()));
  expect(strFromU8(file['3D/3dmodel.model'])).toContain('SBC Case Builder');
  await draft.locator('#cad').click();
  const editor = page.frameLocator('iframe[title="SCAD editor"]');
  await expect(editor.locator('.cm-content')).toContainText('case_offset_tz = 20', { timeout: 18000 });
  await expect
    .poll(async () => (await editor.locator('.readout output').allTextContents()).map(Number), {
      timeout: 18000,
    })
    .toEqual([91, 150, 38]);
});

test('assembly stays preview only and changing the selected board re-enables printable exports', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/bins/enclosures/?board=rpi5&part=assembly');
  await expect(page.locator('#status')).toContainText('Preview only', { timeout: 20000 });
  await expect(page.locator('[data-format=stl]')).toBeDisabled();
  await expect(page.locator('#cad')).toBeDisabled();
  await page.selectOption('#part', 'bottom');
  for (const board of ['rpizero2w', 'rak19007', 'nodemcu-32s']) {
    await page.selectOption('#board', board);
    await expect(page.locator('#status')).toHaveText('Ready', { timeout: 15000 });
    await expect(page.locator('[data-format=stl]')).toBeEnabled();
  }
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});
