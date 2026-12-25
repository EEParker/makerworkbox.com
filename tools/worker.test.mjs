import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { hasModel } from '../worker/archive.js'

test('only complete 3MF indexes pass the upload check', () => {
  const file = readFileSync('dist/gridclick/gridclick-joint-samples.3mf')
  assert.equal(hasModel(file, file.length), true)
  for (const b of [
    Buffer.alloc(0),
    file.subarray(0, -1),
    Buffer.alloc(512),
    readFileSync('dist/bins/sources/workshop.zip'),
  ])
    assert.equal(hasModel(b, b.length), false)
})

test('slicer transfers accept the acrylic pause file and reject unrelated entries', async () => {
  const { zipSync, unzipSync, strToU8 } = await import('../dist/bins/lib/fflate.js')
  const files = unzipSync(readFileSync('dist/gridclick/gridclick-joint-samples.3mf'))
  files['Metadata/custom_gcode_per_layer.xml'] = strToU8('<custom_gcodes_per_layer/>')
  const lid = zipSync(files)
  assert.equal(hasModel(lid, lid.length), true)
  files['Metadata/extra.xml'] = strToU8('<extra/>')
  const other = zipSync(files)
  assert.equal(hasModel(other, other.length), false)
})

test('public build uses SQLite, only the apex domain and fits Workers Free asset limits', () => {
  const root = '.cloudflare/output/v1/workers/default/'
  const config = JSON.parse(readFileSync(root + 'worker.config.json'))
  assert.equal(config.assets.runWorkerFirst, true)
  assert.equal(config.previewUrls, false)
  assert.equal(config.logpush, false)
  assert.equal(config.observability.logs.enabled, false)
  assert.equal(config.observability.logs.invocationLogs, false)
  assert.equal(config.observability.logs.persist, false)
  assert.equal(config.observability.traces.enabled, false)
  assert.equal(config.workersDev, false)
  assert.deepEqual(config.domains, [{ hostname: 'makerworkbox.com', production: true, previews: false }])
  assert.equal(config.triggers?.length || 0, 0)
  assert.equal(config.env.UPLOAD_LIMIT.type, 'rate-limit')
  assert.deepEqual(config.env.UPLOAD_LIMIT.simple, { limit: 10, period: 60 })
  assert.equal(config.exports.Transfer.storage, 'sqlite')
  assert.deepEqual(readdirSync(root + 'assets/bins/lib/openscad').sort(), ['engine.js', 'engine.wasm', 'openscad.js'])
  const files = readdirSync(root + 'assets', { recursive: true })
    .map((f) => statSync(root + 'assets/' + f))
    .filter((s) => s.isFile())
  assert.ok(files.length > 0 && files.length <= 20000)
  assert.ok(Math.max(...files.map((f) => f.size)) <= 25 * 1024 * 1024)
  const bundle = gzipSync(readFileSync(root + 'bundle/' + config.manifest.mainModule))
  assert.ok(bundle.length < 3 * 1024 * 1024)
  console.log(
    files.length,
    'assets, largest',
    Math.max(...files.map((f) => f.size)),
    'bytes. Worker',
    bundle.length,
    'bytes gzip.',
  )
})

test('a download started before expiry drains while new requests are denied', async () => {
  // Exercise the Worker code with a controllable storage alarm and a slow reader.
  const { registerHooks } = await import('node:module')
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === 'cloudflare:workers')
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export class DurableObject{constructor(ctx){this.ctx=ctx}}',
        }
      return next(name, context)
    },
  })
  try {
    const { Transfer, default: worker } = await import('../worker/index.js')
    const upload = new Request('https://example.com/slicer/projects', {
      method: 'POST', body: '1234',
      headers: {
        Origin: 'https://example.com', 'Sec-Fetch-Site': 'same-origin',
        'Content-Type': 'model/3mf', 'Content-Length': '4', 'CF-Connecting-IP': '192.0.2.5',
      },
    })
    const blocked = await worker.fetch(upload, { UPLOAD_LIMIT: {
      async limit({ key }) {
        assert.equal(key, '192.0.2.5')
        return { success: false }
      },
    } }, {})
    assert.equal(blocked.status, 429)
    assert.equal(blocked.headers.get('Retry-After'), '60')
    const info = { expires: Date.now() + 300000, size: 3, count: 3 }
    const entries = new Map([
      ['info', info],
      ['0', Uint8Array.of(1)],
      ['1', Uint8Array.of(2)],
      ['2', Uint8Array.of(3)],
    ])
    let alarm
    const object = new Transfer({
      storage: {
        get: async (k) => entries.get(k),
        put: async (k, v) => entries.set(k, v),
        setAlarm: async (t) => {
          alarm = t
        },
        deleteAll: async () => entries.clear(),
      },
    })
    const request = new Request('https://example.com/slicer/projects/' + 'a'.repeat(64) + '/project.3mf')
    const response = await object.fetch(request)
    assert.equal(entries.get('info').remaining, 7)
    entries.get('info').remaining = 0
    assert.equal((await object.fetch(request)).status, 429)
    entries.get('info').expires = Date.now() - 1
    assert.equal((await object.fetch(request)).status, 404)
    await object.alarm()
    assert.ok(alarm > entries.get('info').expires)
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(1, 2, 3))
    await object.alarm()
    assert.equal(entries.size, 0)
  } finally {
    hooks.deregister()
  }
})
