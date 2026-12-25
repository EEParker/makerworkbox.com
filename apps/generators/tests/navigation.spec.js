import { test, expect } from '@playwright/test';

test('compass supports orbit, axis snap, opposite view, projection, shading and a remembered floor', async ({
  page,
}) => {
  await page.goto('/bins/');
  const nav = page.locator('.view-compass');
  const button = (name) => nav.getByRole('button', { name, exact: true });
  await expect(page.locator('#status')).toContainText('Ready');
  const shot = () =>
    page
      .locator('#scene canvas')
      .screenshot({ style: '.view-compass { visibility:hidden !important }' });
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
