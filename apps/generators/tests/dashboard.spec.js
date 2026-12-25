import { test, expect } from '@playwright/test';

test('Workshop keeps the configured bin open while editing labels', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main nav img')).toHaveCount(6);
  await expect.poll(() => page.locator('main img').evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true);
  await page.locator('main a[href="#storehouse"]').click();
  await expect(page.locator('header button:not(#workbox,#printer-profile), header [target=_blank]')).toHaveCount(0);
  await expect(page.locator('header nav')).toBeInViewport();
  const storage = page.frameLocator('iframe[title="Storehouse"]');
  await expect(storage.locator('#measure')).toContainText('49.25 mm', { timeout: 20000 });
  // Hold worker startup so even a fast machine can exercise Cancel.
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/gridclick/worker.js', async route => {
    await pending;
    await route.continue();
  }, { times: 1 });
  await page.locator('header a[href="#gridclick"]').click();
  const grid = page.frameLocator('iframe[src="/gridclick/"]');
  await expect(grid.getByRole('progressbar')).toBeVisible();
  try {
    await grid.locator('#cancel').click({timeout:5000});
  } finally {
    release();
  }
  await expect(grid.getByRole('progressbar')).toBeHidden();
  await page.locator('header [href="#bins"]').click();
  const bin = page.frameLocator('iframe[title="Bins"]');
  await expect(bin.locator('#status')).toContainText('Ready', { timeout: 20000 });
  await bin.locator('#width').fill('3');
  await expect(bin.locator('#status')).toContainText('Ready', { timeout: 20000 });
  await bin.locator('#planner').click();
  await expect(page.locator('iframe[title="Labels"]')).toBeVisible();
  await page.locator('header [href="#bins"]').click();
  await expect(bin.locator('#width')).toHaveValue('3');
  await expect(bin.locator('#measure')).toContainText('125.');
  await page.setViewportSize({ width: 320, height: 720 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await expect(bin.locator('#stl')).toBeInViewport();
});

test('About explains local processing and temporary transfers', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'What are you making?'})).toBeVisible();
  await page.getByRole('link', {name:'About'}).click();
  const about = page.frameLocator('iframe[title="About"]');
  await expect(about.getByText('Your browser does the work')).toBeVisible();
  await expect(about.getByText(/five minutes/)).toBeVisible();
  await expect(about.getByText('Credits and source')).toBeVisible();
});

test('the integrated planner and optimizer load under the dashboard', async ({ page }) => {
  await page.goto('/#labels');
  const labels = page.frameLocator('iframe[src="/labels/"]');
  await expect(labels.getByRole('heading', { name: 'Label planner' })).toBeVisible();
  expect((await page.request.get('/api/labels')).status()).toBe(404);
  await page.locator('header [href="#kerfpath"]').click();
  await expect(page.frameLocator('iframe[src="/cut-optimizer/"]').locator('#project-picker')).toBeVisible();
});

test('system theme and saved changes follow every open tool', async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/')
  const theme = page.getByRole('radiogroup',{name:'Color theme'})
  const mode = name => theme.getByRole('radio',{name})
  await expect(mode('System')).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  await page.emulateMedia({colorScheme:'light'})
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
  for (const tool of ['bins','storehouse','labels','gridclick','kerfpath','about']) {
    await page.locator('header [href="#'+tool+'"]').click()
    await expect(page.frameLocator('iframe:not([inert])').locator('html')).toHaveAttribute('data-theme','light')
  }
  await mode('Dark').click()
  for(const frame of page.frames())
    await expect(frame.locator('html')).toHaveAttribute('data-theme','dark')
  await page.reload()
  await expect(mode('Dark')).toBeChecked()
  const about = page.frameLocator('iframe[title="About"]')
  await expect(about.locator('section').first()).toHaveCSS('background-color','rgb(37, 43, 47)')
  await mode('Dark').press('ArrowLeft')
  await expect(mode('System')).toBeChecked()
  await expect(about.locator('section').first()).toHaveCSS('background-color','rgb(255, 255, 255)')
  await expect(page.locator('html')).toHaveAttribute('data-theme','light')
})

test('theme slider supports dragging and fits small screens',async({page})=>{
  await page.goto('/#about')
  const group = page.getByRole('radiogroup',{name:'Color theme'})
  const light = group.getByRole('radio',{name:'Light'})
  const dark = group.getByRole('radio',{name:'Dark'})
  await light.click()
  await expect(light).toBeChecked()
  await light.dragTo(dark)
  await expect(dark).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  const github = page.locator('.repositories summary')
  await github.click()
  await expect(page.locator('.repositories a').evaluateAll(links=>links.map(link=>link.href))).resolves.toEqual([
    'https://github.com/MakerWorkbox/makerworkbox.com','https://github.com/MakerWorkbox/makerworkbox-scad','https://github.com/sponsors/EEParker'
  ])
  await page.keyboard.press('Escape')
  await expect(github).toBeFocused()
  // Leave room for a wide printer size and wider system fonts.
  await page.locator('#printer-profile span').evaluate(el=>el.textContent='1000.5 × 1000.5 mm')
  await page.addStyleTag({content:'header a,header button{letter-spacing:1px!important}'})
  for(const width of [320,360,375,464,500,521,851,941,1101,1181,1241,1341,1440,1451,1600,1651,1750,1850,1920,2048]){
    await page.setViewportSize({width,height:740})
    await expect(group).toBeInViewport({ratio:1})
    expect(await page.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      return document.documentElement.scrollWidth<=innerWidth &&
        box(innerWidth>850?'.rail':'.brand').right<=box('.info').left &&
        box('.info').width>=38 && box('.info').right<=box('.repositories').left &&
        box('.repositories').right<=box('#printer-profile').left &&
        box('#printer-profile').right<=box('#workbox').left &&
        box('#workbox').right<=box('.appearance').left
    }),String(width)).toBe(true)
  }
})

test('home lists every toolbar tool once and opens the planner', async ({ page }, info) => {
  await page.goto('/');
  const logo = page.locator('main a[href="#cad"] img');
  await expect(logo).toHaveAttribute('src', '/cad/icon.svg');
  await expect.poll(() => logo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const external = page.locator('.community-links a');
  await expect(external).toHaveCount(3);
  await expect(external.first()).toHaveAttribute('href', 'https://bumpmesh.com/');
  for (const link of await external.all()) {
    const icon = link.locator('img');
    await expect(icon).toHaveAttribute('src', /^\/community\//);
    await expect.poll(() => icon.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  const hashes = selector => page.locator(selector).evaluateAll(links => links.map(link => link.hash));
  expect(await hashes('main nav a')).toEqual(await hashes('header .rail a'));
  for (const width of [1440, 820, 375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ colorScheme: width === 375 ? 'dark' : 'light' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('main a[href="#planner"]')).toBeInViewport();
    if (width === 1440 || width === 375) await page.screenshot({ path: info.outputPath('home-' + width + '.png') });
  }
  await page.locator('main a[href="#planner"]').click();
  await expect(page.locator('#wb-board')).toBeVisible();
  await expect(page.locator('header a[href="#planner"]')).toHaveAttribute('aria-current', 'page');
});

test('planner fills the workspace and shares the toolbar printer', async ({page},info)=>{
  await page.goto('/#planner')
  await page.locator('#printer-profile').click()
  const dialog=page.getByRole('dialog',{name:'Printer',exact:true})
  await dialog.getByLabel('Start from').selectOption({label:'Bambu Lab X1C · 256 × 256 mm'})
  await dialog.getByLabel('Name').fill('Shop')
  await page.keyboard.press('Enter')
  await expect(page.locator('#printer-profile')).toHaveAttribute('title',/Shop.*256 × 256/)
  for(const width of [1440,375]){
    await page.setViewportSize({width,height:850})
    await page.emulateMedia({colorScheme:width===375?'dark':'light'})
    await expect(page.locator('#wb-board')).toBeVisible()
    await page.screenshot({path:info.outputPath('layout-'+width+'.png')})
    expect(await page.locator('#wb').evaluate(w=>w.clientWidth===innerWidth && w.scrollWidth<=innerWidth)).toBeTruthy()
  }
})
