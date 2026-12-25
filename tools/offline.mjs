import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const worker = readFileSync('apps/dashboard/offline-worker.js', 'utf8');
const hash = (bytes) => createHash('sha256').update(bytes).digest('base64');
export function offline() {
  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').slice(4))
    .filter(
      (p) =>
        !p.endsWith('/service-worker.js') &&
        !p.startsWith('/slicer/') &&
        !p.startsWith('/api/') &&
        !p.endsWith('.map'),
    )
    .sort()
    .map((p) => [
      new URL(p, 'https://makerworkbox.com').pathname,
      'sha256-' + hash(readFileSync('dist' + p)),
    ]);
  function build(path, prefix, assets) {
    const version = hash(worker + JSON.stringify(assets));
    writeFileSync(
      path,
      'const prefix=' +
        JSON.stringify(prefix) +
        ',version=' +
        JSON.stringify(version) +
        ',files=' +
        JSON.stringify(assets) +
        ';\n' +
        worker,
    );
  }
  build(
    'dist/cad/service-worker.js',
    'makerworkbox-scad-',
    files.filter(([url]) => url.startsWith('/cad/')),
  );
  build('dist/service-worker.js', 'workbox-site-', files);
}
