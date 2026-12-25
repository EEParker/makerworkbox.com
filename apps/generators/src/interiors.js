import { colors } from './colors.js';

// Reuse completed meshes within this tab. Pin hits before a miss can evict them.
const cache = new Map(),
  budget = 24 * 1024 * 1024;
let used = 0;
function remember(key, mesh) {
  const size = mesh.bytes.byteLength + (mesh.preview ?? []).reduce((n, a) => n + a.byteLength, 0);
  if (size > budget || cache.has(key)) return;
  while (used + size > budget) {
    const oldest = cache.keys().next().value;
    used -= cache.get(oldest).size;
    cache.delete(oldest);
  }
  cache.set(key, { mesh, size });
  used += size;
}
function render(w, settings, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('Bin preview timed out. Try a simpler layout.')), 60000);
    const stop = () => finish(signal.reason);
    function finish(error, data) {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (error) reject(error);
      else resolve({ bytes: data.mesh, preview: data.preview });
    }
    signal.addEventListener('abort', stop, { once: true });
    w.onmessage = ({ data }) => {
      if (!data.stage) finish(data.error ? Error(data.error) : null, data);
    };
    w.onerror = () => finish(Error('Could not render the interior.'));
    w.postMessage({ ...settings, interior: true });
  });
}

// Callers supply the center of each bin in world coordinates and its rotation about Z.
export async function buildInteriors(bins, model, signal, progress = () => {}) {
  const meshes = new Map(),
    started = performance.now();
  const placements = bins.map(({ settings, ...position }) => ({
    settings,
    position,
    key: JSON.stringify([model, settings]),
  }));
  const unique = new Map(placements.map(({ key, settings }) => [key, settings]));
  for (const key of unique.keys()) {
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      meshes.set(key, hit.mesh);
    }
  }
  let worker,
    built = 0;
  progress(meshes.size, unique.size);
  try {
    for (const [key, c] of unique) {
      signal.throwIfAborted();
      if (meshes.has(key)) continue;
      worker ??= new Worker(new URL('./worker.js?model=' + model, import.meta.url), { type: 'module' });
      const mesh = await render(worker, c, signal);
      signal.throwIfAborted();
      remember(key, mesh);
      meshes.set(key, mesh);
      built++;
      progress(meshes.size, unique.size);
    }
    const items = placements.map(({ key, settings: c, position }) => {
      const palette = colors(c, model === 'storehouse');
      return {
        ...position,
        ...meshes.get(key),
        palette,
        color: palette?.body ?? (c.tool ? '#4775a6' : '#338a91'),
      };
    });
    const stats = {
      count: bins.length,
      unique: unique.size,
      built,
      cacheBytes: used,
      elapsedMs: performance.now() - started,
    };
    return { items, stats };
  } finally {
    worker?.terminate();
  }
}
