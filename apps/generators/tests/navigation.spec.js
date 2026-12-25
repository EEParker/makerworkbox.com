import { test, expect } from '@playwright/test';

test('compass supports orbit, axis snap, opposite view, projection, shading and a remembered floor', async ({
  page,
}) => {
  await page.goto('/bins/');
  const nav = page.locator('.view-compass');
  const button = (name) => nav.getByRole('button', { name, exact: true });
  await expect(page.locator('#status')).toContainText('Ready');
  const shot = async () => {
    await expect(page.locator('#scene[data-turning]')).toHaveCount(0);
    return page
      .locator('#scene canvas')
      .screenshot({ style: '.view-compass { visibility:hidden !important }' });
  };
  const home = await shot();
  await button('Ground grid').click();
  expect((await shot()).equals(home)).toBe(false);
  await button('Ground grid').click();
  await button('Top view').click();
  const top = await shot();
  expect(top.equals(home)).toBe(false);
  await button('Look from the other side').click();
  const bottom = await shot();
  expect(bottom.equals(top)).toBe(false);
  await button('Ground grid').click();
  expect((await shot()).equals(bottom)).toBe(true);
  await button('Default view').click();
  const start = await shot();
  const box = await nav.boundingBox();
  await page.mouse.move(box.x + 52, box.y + 54);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 72, { steps: 5 });
  await page.mouse.up();
  expect((await shot()).equals(start)).toBe(false);
  await button('Default view').click();
  let previous = await shot();
  for (const choice of [
    'Perspective',
    'Orthographic',
    'Isometric',
    'Wireframe',
    'Shaded',
    'Shaded with outlines',
  ]) {
    await button('View options').click();
    await button(choice).click();
    const next = await shot();
    expect(next.equals(previous), choice).toBe(false);
    previous = next;
  }
  await page.goto('/gridclick/');
  await expect(button('Ground grid')).toHaveAttribute('aria-pressed', 'false');
  await button('View options').click();
  await button('Isometric').click();
});

test('SCAD compass changes the native projection and edge settings', async ({ page }) => {
  await page.goto('/#cad');
  const frame = page.frameLocator('iframe[title="SCAD editor"]');
  const btn = (name) => frame.getByRole('button', { name, exact: true });
  await btn('View options').click();
  await btn('Isometric').click();
  await expect(btn('Show perspective')).toBeVisible();
  await btn('View options').click();
  await btn('Wireframe').click();
  await btn('View options').click();
  await expect(btn('Wireframe')).toHaveAttribute('aria-pressed', 'true');
});
import { turnProgress } from '../src/view-menu.js';

test('camera easing stays below half a revolution per second even for compound turns', () => {
  for (const angle of [0.01, 0.25, Math.PI / 2, Math.PI, Math.hypot(Math.PI, Math.PI / 2)]) {
    let last = 0,
      peak = 0;
    for (let ms = 1; ms <= 1500; ms++) {
      const position = angle * turnProgress(angle, ms);
      peak = Math.max(peak, (position - last) * 1000);
      if (position < last) throw Error('Turn reversed');
      last = position;
    }
    expect(last).toBe(angle);
    expect(peak).toBeLessThanOrEqual(Math.PI + 1e-9);
  }
  expect(turnProgress(Math.PI, 1000)).toBeLessThan(1);
  expect(turnProgress(Math.PI, 1112)).toBe(1);
});

test('a new gesture interrupts easing and reduced motion snaps immediately', async ({ page }) => {
  await page.goto('/bins/');
  await expect(page.locator('#status')).toContainText('Ready');
  const flip = page.getByRole('button', { name: 'Look from the other side' });
  const active = page.locator('#scene[data-turning]');
  await flip.click();
  await expect(active).toHaveCount(1);
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.move(box.x + 100, box.y + 110);
  await page.mouse.down();
  await expect(active).toHaveCount(0);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await flip.click();
  expect(await active.count()).toBe(0);
});

test('3D previews share one compass without legacy camera buttons', async ({ page }) => {
  test.setTimeout(90000);
  for (const path of [
    '/gridclick/',
    '/bins/',
    '/bins/storehouse.html',
    '/bins/cases/',
    '/labels/',
    '/bins/enclosures/',
    '/cad/',
  ]) {
    await page.goto(path);
    const compass = page.locator('.view-compass').first();
    await expect(compass).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.view-actions, [data-view], .views, #angle')).toHaveCount(0);
    for (const name of ['View options', 'Look from the other side', 'Default view', 'Ground grid']) {
      const button = compass.getByRole('button', { name, exact: true });
      await expect(button).toHaveCSS('border-top-width', '1px');
      await button.click({ trial: true, timeout: 3000 });
    }
    await expect(compass.locator('.orbit button')).toHaveCount(6);
  }
});
