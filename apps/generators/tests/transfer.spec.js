import { test, expect } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'

test('public Worker, validation, chunked transfer and slicer download', async ({
  page,
  baseURL,
}) => {
  const endpoint = baseURL + '/slicer/projects'
  for (const path of ['/', '/labels/', '/bins/lib/scadlite-v1/runtime.js', '/slicer/status']) {
    expect((await fetch(baseURL + path)).status).toBe(200)
  }
  const headers = { 'Content-Type': 'model/3mf', Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' }
  const project = zipSync(
    {
      '[Content_Types].xml': strToU8('<Types/>'),
      '_rels/.rels': strToU8('<Relationships/>'),
      '3D/3dmodel.model': strToU8('<model><resources>' + ' '.repeat(1800000) + '</resources><build/></model>'),
    },
    { level: 0 },
  )
  const data = Buffer.from(project)
  expect((await fetch(endpoint, { method: 'POST', body: data })).status).toBe(403)
  expect(
    (
      await page.request.post(endpoint, { headers: { ...headers, Origin: 'https://example.com' }, data })
    ).status(),
  ).toBe(403)
  expect((await page.request.post(endpoint, { headers, data: Buffer.from('not a zip') })).status()).toBe(422)
  const extra = zipSync({
    '[Content_Types].xml': strToU8('<Types/>'), '_rels/.rels': strToU8('<Relationships/>'),
    '3D/3dmodel.model': strToU8('<model/>'), 'extra.bin': new Uint8Array(20),
  })
  expect((await page.request.post(endpoint, { headers, data: Buffer.from(extra) })).status()).toBe(422)
  const upload = await page.request.post(endpoint, { headers, data })
  expect(upload.status()).toBe(201)
  const { key, ttl } = await upload.json()
  expect(ttl).toBe(300)
  const path = endpoint + '/' + key + '/test.3mf'
  const head = await fetch(path, { method: 'HEAD' })
  expect(head.status).toBe(200)
  expect(head.headers.get('content-type')).toBe('model/3mf')
  expect(head.headers.get('cache-control')).toContain('no-store')
  const response = await fetch(path)
  expect(Buffer.from(await response.arrayBuffer()).equals(data)).toBeTruthy()
  expect((await fetch(endpoint + '/' + key + '/test.html')).ok).toBeFalsy()
  expect((await fetch(endpoint + '/' + '0'.repeat(64) + '/test.3mf')).status).toBe(404)
})
