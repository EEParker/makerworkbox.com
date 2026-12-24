import { DurableObject } from 'cloudflare:workers'
import { hasModel } from './archive.js'

const ttl = 300,
  maxBytes = 96 * 1024 * 1024,
  chunkSize = 512 * 1024
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const error = (status) => new Response(null, { status, headers })
const match = (path) => /^\/slicer\/projects\/([a-f0-9]{64})\/([\w-]{1,60}\.3mf)$/.exec(path)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url),
      path = url.pathname
    if (path === '/bins/credits.html') return Response.redirect(new URL('/bins/about.html', url), 301)
    const download = match(path)
    // Only the random download URL grants access to an individual upload.
    if (download && ['GET', 'HEAD'].includes(request.method)) {
      let id
      try {
        id = ctx.exports.Transfer.idFromString(download[1])
      } catch {
        return error(404)
      }
      return ctx.exports.Transfer.get(id).fetch(new Request(url, { method: request.method }))
    }
    if (path === '/slicer/status') return Response.json({ ttl, maxBytes }, { headers })
    if (path === '/slicer/projects' && request.method === 'POST') {
      if (
        request.headers.get('origin') !== url.origin ||
        request.headers.get('sec-fetch-site') !== 'same-origin'
      )
        return error(403)
      if (request.headers.get('content-type') !== 'model/3mf') return error(415)
      const size = Number(request.headers.get('content-length'))
      if (!size || size > maxBytes || !request.body) return error(413)
      const keyIP = request.headers.get('CF-Connecting-IP') || 'local'
      if (!(await env.UPLOAD_LIMIT.limit({ key: keyIP })).success)
        return new Response(null, { status: 429, headers: { ...headers, 'Retry-After': '60' } })
      const id = ctx.exports.Transfer.newUniqueId()
      const key = id.toString()
      const result = await ctx.exports.Transfer.get(id).fetch(
        new Request(url, {
          method: 'POST',
          body: request.body,
          headers: { 'Content-Length': String(size) },
        }),
      )
      return result.ok ? Response.json({ key, ttl }, { status: 201, headers }) : error(result.status)
    }
    if (!['GET', 'HEAD'].includes(request.method)) return error(405)
    if (path.startsWith('/api/') || path.startsWith('/slicer/')) return error(404)
    if (path.endsWith('/')) url.pathname += 'index.html'
    const asset = await env.ASSETS.fetch(new Request(url, { method: request.method }))
    const out = new Response(asset.body, asset)
    for (const [name, value] of Object.entries(headers)) out.headers.set(name, value)
    out.headers.set('Content-Security-Policy', "frame-ancestors 'self'")
    return out
  },
}

export class Transfer extends DurableObject {
  readers = 0
  async fetch(request) {
    const store = this.ctx.storage
    if (request.method === 'POST') {
      // Arm cleanup before the first write, including interrupted uploads.
      await store.setAlarm(Date.now() + 120000)
      let count = 0,
        size = 0,
        offset = 0,
        block = new Uint8Array(chunkSize),
        last
      const put = async (bytes) => {
        await store.put(String(count++), bytes, { noCache: true })
        last = bytes
      }
      let complete = false
      try {
        const start = Date.now()
        for await (const data of request.body) {
          size += data.length
          if (size > maxBytes) return error(413)
          if (Date.now() - start > 90000) return error(408)
          for (let i = 0; i < data.length;) {
            const n = Math.min(data.length - i, chunkSize - offset)
            block.set(data.subarray(i, i + n), offset)
            i += n
            offset += n
            if (offset === chunkSize) {
              if (!count && new DataView(block.buffer).getUint32(0) !== 0x504b0304) return error(422)
              await put(block)
              block = new Uint8Array(chunkSize)
              offset = 0
            }
          }
        }
        if (
          size !== Number(request.headers.get('content-length')) ||
          (!count && new DataView(block.buffer).getUint32(0) !== 0x504b0304)
        )
          return error(422)
        const tail = new Uint8Array((last?.length || 0) + offset)
        if (last) tail.set(last)
        tail.set(block.subarray(0, offset), last?.length || 0)
        if (!hasModel(tail, size)) return error(422)
        if (offset) await put(block.slice(0, offset))
        const expires = Date.now() + ttl * 1000
        await store.setAlarm(expires)
        await store.put('info', { size, count, expires })
        complete = true
        return new Response(null, { status: 201 })
      } finally {
        if (!complete) await store.deleteAll()
      }
    }
    const info = await store.get('info')
    const download = match(new URL(request.url).pathname)
    if (!download || !info || info.expires <= Date.now()) return error(404)
    let i = 0,
      done = false
    const finish = () => {
      if (!done) {
        this.readers--
        done = true
      }
    }
    if (request.method !== 'HEAD') {
      // Allow slicer retries while bounding repeated reads of the same upload.
      const remaining = info.remaining ?? 8
      if (remaining <= 0) return error(429)
      this.readers++
      try {
        await store.put('info', { ...info, remaining: remaining - 1 })
      } catch (e) {
        finish()
        throw e
      }
    }
    const body =
      request.method === 'HEAD'
        ? null
        : new ReadableStream({
            cancel: finish,
            async pull(controller) {
              try {
                const chunk = await store.get(String(i++), { noCache: true })
                if (!chunk) throw Error('Transfer expired.')
                controller.enqueue(chunk)
                if (i === info.count) {
                  finish()
                  controller.close()
                }
              } catch (e) {
                finish()
                throw e
              }
            },
          })
    return new Response(body, {
      headers: {
        ...headers,
        'Content-Type': 'model/3mf',
        'Content-Length': String(info.size),
        'Content-Disposition': 'attachment; filename="' + download[2] + '"',
      },
    })
  }
  async alarm() {
    const store = this.ctx.storage
    // Refuse new requests at expiry, but give existing streams time to drain.
    if (this.readers) {
      const info = await store.get('info')
      if (info && Date.now() < info.expires + 120000) {
        await store.setAlarm(Date.now() + 10000)
        return
      }
    }
    await store.deleteAll()
  }
}
