import { test, expect } from '@playwright/test'
import { unzipSync, strFromU8 } from 'fflate'
import { readFileSync } from 'node:fs'
test('WASM label library, flush inlays, plate and backup work without API calls', async ({ page }) => {
  await page.route('**/engine/fonts.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 650))
    await route.continue()
  })
  const api = [], transfers = []
  page.on('request', (r) => {
    if (r.method() === 'POST') transfers.push(new URL(r.url()).pathname)
    if (new URL(r.url()).pathname.startsWith('/api/')) api.push(r.url())
  })
  page.on('pageerror', (e) => console.log(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 140))
  })
  await page.goto('/labels/')
  async function download(name) {
    const pending = page.waitForEvent('download', { timeout: 24000 })
    await page.getByRole('button', { name }).click()
    const file = await pending
    return readFileSync(await file.path())
  }
  const backup = JSON.parse(await download('Back up library'))
  expect(backup.labels.length).toBe(6)
  await page.getByLabel('Bed width (mm)').fill('180')
  await page.getByLabel('Bed depth (mm)').fill('180')
  const data = unzipSync(await download('Download label 3MF'))
  await expect(page.locator('img[src^=blob]').first()).toBeVisible({ timeout: 15000 })
  const model = strFromU8(data['3D/3dmodel.model'])
  const meshes = model.match(/<mesh>[\s\S]*?<\/mesh>/g)
  expect(meshes).toHaveLength(2)
  for (const [i, m] of meshes.entries()) {
    const z = Array.from(m.matchAll(/ z="([^"]+)"/g), (v) => +v[1])
    expect(Math.min(...z)).toBeCloseTo(0, 4)
    expect(Math.max(...z)).toBeCloseTo(i ? 0.4 : 1.2, 4)
  }
  expect(strFromU8(data['Metadata/model_settings.config'])).toContain('key="extruder" value="2"')
  const plate = unzipSync(await download(/Download plate 3MF/))
  for (const archive of [data, plate]) {
    expect(strFromU8(archive['3D/3dmodel.model'])).toContain('1 5 30 0"')
    const settings = JSON.parse(strFromU8(archive['Metadata/project_settings.config']))
    expect(settings.filament_colour.length).toBeGreaterThan(1)
    expect(Object.keys(settings).filter(k => !k.startsWith('filament_'))).toEqual([])
  }
  const placements = [...strFromU8(plate['3D/3dmodel.model']).matchAll(/<item .*?transform="([^"]+)"/g)]
  expect(placements).toHaveLength(6)
  for (const [, transform] of placements) {
    const [x, y] = transform.split(' ').map(Number).slice(9)
    expect(x + 36).toBeLessThanOrEqual(175)
    expect(y).toBeGreaterThanOrEqual(30)
    expect(y + 11).toBeLessThanOrEqual(140)
  }
  expect(transfers).toEqual([])
  await page.getByRole('button', {name:'Open in slicer'}).click()
  await page.getByRole('button', {name:'Prepare slicer links'}).click()
  const link = page.locator('.slicer-links a').first()
  await expect(link).toBeVisible({timeout:15000})
  const url = new URL(await link.getAttribute('href')).searchParams.get('file')
  const downloaded = unzipSync(new Uint8Array(await (await fetch(url)).arrayBuffer()))
  expect(strFromU8(downloaded['3D/3dmodel.model'])).toEqual(strFromU8(plate['3D/3dmodel.model']))
  expect(transfers).toEqual(['/slicer/projects'])
  await page.reload()
  expect(JSON.parse(await download('Back up library'))).toEqual(backup)
  expect(api).toEqual([])
})

test('HF label editing, restore, socket and single-material exports', async ({ page }) => {
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 140))
  })
  await page.goto('/labels/')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const download = async (name) => {
    const pending = page.waitForEvent('download', { timeout: 15000 })
    await button(name).click()
    return readFileSync(await (await pending).path())
  }
  const old = await download('Back up library')
  await button('+ New label').click()
  await button('Harbor Freight').click()
  await expect(page.getByLabel(/Underside grooves/)).toBeChecked()
  await page.locator('#label-font').selectOption('IBM Plex Mono')
  await page.locator('#nl-t1').fill('M4')
  await page.getByLabel('Include a fastener icon').check()
  for (const alt of ['Socket', 'Hex', 'Machine', 'Washer']) {
    const icon = page.getByRole('dialog').locator('img[alt="' + alt + '"]')
    await icon.scrollIntoViewIfNeeded()
    await expect(icon).toHaveAttribute('src', /^blob:/, {timeout: 15000})
  }
  await page.getByLabel('Include a fastener icon').uncheck()
  await page.locator('#nl-surface').selectOption('emboss')
  await button('Add label').click()
  const items = JSON.parse(await download('Back up library')).labels
  expect(items.at(-1)).toMatchObject({ target: 'hf', surface: 'emboss', backward_compatible: true, text1: {font:'IBM Plex Mono'}, text2: {font:'IBM Plex Mono'} })
  const all = strFromU8(unzipSync(await download('Download all labels'))['3D/3dmodel.model'])
  expect(all.match(/<item /g)).toHaveLength(7)
  await button('Open all in slicer').click()
  await expect(page.locator('#slicer-title')).toContainText('All labels')
  await button('Close').click()
  await page.getByLabel(/Bambu AMS/).uncheck()
  for (const name of ['Download label STL', 'STL']) {
    if (name === 'STL') await button('Socket models').click()
    const stl = await download(name)
    if (name === 'Download label STL') {
      const xs = []
      for (let i = 96; i < stl.length; i += 50)
        for (let v = i; v < i + 36; v += 12)
          if (Math.abs(stl.readFloatLE(v + 8)) < 0.001) xs.push(stl.readFloatLE(v))
      const left = Math.min(...xs)
      for (const edge of [5.395, 17.525, 29.655]) {
        for (const x of [edge, edge + 0.95])
          expect(xs.some(v => Math.abs(v - left - x) < 0.001)).toBe(true)
      }
    }
    expect(stl.readUInt32LE(80)).toBeGreaterThan(100)
    expect(stl.length).toBe(84 + 50 * stl.readUInt32LE(80))
  }
  await page.reload()
  page.once('dialog', (d) => d.accept())
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'labels.json', mimeType: 'application/json', buffer: old })
  await expect(page.getByText('Imported 6 labels.')).toBeVisible()
  expect(JSON.parse(await download('Back up library')).labels.map((l) => l.name)).toEqual(
    JSON.parse(old).labels.map((l) => l.name),
  )
})

test('different font families render distinct solid lettering', async ({page}) => {
  await page.goto('/labels/')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', {name:'Back up library'}).click()
  const label = JSON.parse(readFileSync(await (await pending).path())).labels[0]
  const families = JSON.parse(readFileSync('../labels/app/src/catalog.json')).fonts
  const meshes = await page.evaluate(async ({label, families}) => {
    const worker = new Worker('./engine/render.js', {type:'module'})
    label.fastener.show = false
    label.hardware = 'none'
    label.text1.text = 'M3x12'
    label.text2.text = ''
    label.surface = 'emboss'
    const results = []
    try {
      for (const font of families) {
        label.text1.font = label.text2.font = font
        const data = await new Promise((resolve,reject) => {
          worker.onmessage = ({data}) => {
            if (data.error) reject(Error(font + ' ' + data.error))
            if (data.result) resolve(data.result)
          }
          worker.onerror = e => reject(Error(e.message))
          worker.postMessage({id:1,job:{labels:[label],fmt:'stl'}})
        })
        const bytes = new DataView(data.buffer,data.byteOffset)
        let top = 0
        for(let i=104;i<data.length;i+=50) top = Math.max(top,bytes.getFloat32(i,true))
        if(top < 1.3) throw Error('Missing raised text for '+font)
        results.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data.subarray(80)))).join(','))
      }
    } finally {worker.terminate()}
    return results
  }, {label, families})
  expect(new Set(meshes).size).toBe(families.length)
})

test('quick edits, overrides, reorder and preview scope persist correctly',async ({page})=>{
  await page.goto('/labels/')
  const button = name=>page.getByRole('button',{name,exact:true})
  const quick = button('Quick edit & defaults')
  await quick.click()
  await page.getByLabel('Default Font',{exact:true}).selectOption('IBM Plex Mono')
  await page.getByLabel('Row 2 Font',{exact:true}).selectOption('Anton')
  await page.getByLabel('Default Bin system').selectOption('hf')
  await page.getByLabel('Row 1 text1').fill('M5')
  await page.getByLabel('Row 1 text1').press('Enter')
  await expect(page.getByLabel('Row 2 text1')).toBeFocused()
  await button('Save changes').click()
  await page.reload()
  await quick.click()
  await page.getByLabel('Default Font',{exact:true}).selectOption('Lato')
  await expect(page.getByLabel('Row 1 Font',{exact:true})).toHaveValue('Lato')
  await expect(page.getByLabel('Row 2 Font',{exact:true})).toHaveValue('Anton')
  await button('Row 2 reset Font').click()
  await expect(page.getByLabel('Row 2 Font',{exact:true})).toHaveValue('Lato')
  await button('Save changes').click()
  await button('+ New label').click()
  await expect(page.locator('#label-font')).toHaveValue('Lato')
  await expect(page.locator('#nl-w')).toHaveAttribute('step','0.1')
  await button('Gridfinity').click()
  await expect(page.locator('#nl-w')).toHaveAttribute('step','1')
  await page.keyboard.press('Escape')
  const handles = page.locator('button[aria-label^="Move "]')
  const first = await handles.first().getAttribute('aria-label')
  await handles.first().dragTo(handles.nth(1))
  await expect(handles.nth(1)).toHaveAttribute('aria-label',first)
  await page.reload()
  await expect(handles.nth(1)).toHaveAttribute('aria-label',first)
  await handles.nth(1).press('ArrowUp')
  await expect(handles.first()).toHaveAttribute('aria-label',first)
  await page.locator('.library input[type=checkbox]').first().uncheck()
  await button('All').click()
  await expect(page.getByText(/All 6 labels rendered/)).toBeVisible({timeout:24000})
  await button('Single').click()
  await expect(button('Edit label')).toBeVisible()
})

test('quick edit protects concurrent changes and landscape keeps rows reachable', async ({page}) => {
  await page.setViewportSize({width:844,height:390})
  await page.goto('/labels/')
  await expect(page.locator('.library li').first()).toBeVisible()
  expect(await page.locator('.library ul').evaluate(el=>el.clientHeight)).toBeGreaterThan(60)
  await page.getByRole('button',{name:'Quick edit & defaults'}).click()
  await page.getByLabel('Row 1 name').fill('Pending edit')
  const other = await page.context().newPage()
  await other.goto('/labels/')
  await other.getByRole('button',{name:'Quick edit & defaults'}).click()
  await other.getByLabel('Row 1 name').fill('Another tab saved this')
  await other.getByRole('button',{name:'Save changes'}).click()
  await page.getByRole('button',{name:'Save changes'}).click()
  await expect(page.getByRole('alert')).toContainText('another tab')
  await page.reload()
  await expect(page.getByText('Another tab saved this').first()).toBeVisible()
})
