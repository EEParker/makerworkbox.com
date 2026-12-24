import { test, expect } from '@playwright/test';

test('phone shows editable parts before opening settings', async ({page}) => {
  await page.setViewportSize({width:375,height:667});
  await page.goto('/#kerfpath');
  const app = page.frameLocator('iframe[src="/cut-optimizer/"]');
  await expect(app.getByLabel('parts 1 name', {exact:true})).toBeInViewport({ratio:1});
  await expect(app.locator('#cut-settings')).toBeHidden();
  await app.locator('.mobile-settings').click();
  await expect(app.locator('#cut-settings')).toBeVisible();
  await app.locator('.mobile-settings').click();
  await app.locator('.mobile-project summary').click();
  await expect(app.locator('.mobile-actions select')).toBeVisible();
});

test('edit a part from the layout, then add a row on a narrow screen', async ({ page }) => {
  await page.goto('/cut-optimizer/');
  await expect(page.getByRole('tab', { name: 'Edit parts' })).toHaveAttribute('aria-selected', 'true');
  const name = page.getByLabel('parts 1 name', { exact: true });
  await expect(name).toBeVisible();
  await name.fill('Cabinet top');
  await page.getByRole('button', { name: 'Optimize layout' }).click();
  await page.getByRole('button', { name: /^Inspect Cabinet top,/ }).first().press('Enter');
  await page.getByRole('button', { name: 'Edit part', exact: true }).click();
  await expect(name).toBeFocused();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator('.jump-parts').click();
  await expect(name).toBeInViewport();
  await page.getByRole('button', { name: 'Add part' }).click();
  await expect(page.locator('input[data-row-id]').last()).toBeFocused();
  expect(await page.locator('.table-scroll').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
