// The build prepends prefix, version and the final asset list.
const cacheName = prefix + version;
const paths = new Set(files.map(([path]) => path));
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const previous = (await caches.keys())
        .filter((key) => key.startsWith(prefix) && key !== cacheName)
        .at(-1);
      const old = previous && (await caches.open(previous));
      const pending = files.slice(),
        missing = [];
      // Copy only verified bytes. An incomplete version is never activated.
      async function copy() {
        while (pending.length) {
          const [path, integrity] = pending.pop();
          const hit = old && (await old.match(path, { ignoreVary: true }));
          if (hit) {
            const digest = await crypto.subtle.digest('SHA-256', await hit.clone().arrayBuffer());
            if ('sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest))) === integrity) {
              await cache.put(path, hit);
              continue;
            }
          }
          missing.push(new Request(path, { cache: 'reload', integrity, referrerPolicy: 'no-referrer' }));
        }
      }
      try {
        const copied = await Promise.allSettled(Array.from({ length: 6 }, copy));
        const failed = copied.find((r) => r.status === 'rejected');
        if (failed) throw failed.reason;
        await cache.addAll(missing);
      } catch (error) {
        await caches.delete(cacheName);
        throw error;
      }
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('Range')) return;
  const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  if (!paths.has(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName),
        hit = await cache.match(path, { ignoreVary: true });
      if (!hit) return fetch(request);
      // Preserve the requesting worker's URL (including its model query) without caching user parameters.
      return new Response(hit.body, { status: hit.status, headers: hit.headers });
    })(),
  );
});
