// The build prepends prefix, version and the final asset list.
const cacheName = prefix + version;
const paths = new Set(files.map(([path]) => path));
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      // Cache.addAll is atomic. Integrity checks prevent mixed assets during a deployment.
      await cache.addAll(
        files.map(
          ([path, integrity]) =>
            new Request(path, { cache: 'reload', integrity, referrerPolicy: 'no-referrer' }),
        ),
      );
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
