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

test('private build uses SQLite, no public triggers and fits Workers Free asset limits', () => {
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
  assert.equal(config.domains?.length || 0, 0)
  assert.equal(config.triggers?.length || 0, 0)
  assert.equal(config.env.WORKSHOP_PASSWORD.type, 'secret')
  assert.equal(config.exports.Transfer.storage, 'sqlite')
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
    const { Transfer } = await import('../worker/index.js')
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
        setAlarm: async (t) => {
          alarm = t
        },
        deleteAll: async () => entries.clear(),
      },
    })
    const request = new Request('https://example.com/slicer/projects/' + 'a'.repeat(64) + '/project.3mf')
    const response = await object.fetch(request)
    info.expires = Date.now() - 1
    assert.equal((await object.fetch(request)).status, 404)
    await object.alarm()
    assert.ok(alarm > info.expires)
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(1, 2, 3))
    await object.alarm()
    assert.equal(entries.size, 0)
  } finally {
    hooks.deregister()
  }
})
