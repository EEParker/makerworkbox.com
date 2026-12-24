import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('apps/generators/dist', 'dist', { recursive: true });
// These upstream binaries are only used by local Node tests and benchmarks.
for (const file of ['openscad.js', 'openscad.wasm']) rmSync('dist/bins/lib/scadlite-v1/' + file);
cpSync('apps/dashboard/index.html', 'dist/index.html');
for (const name of ['gridclick', 'bins', 'storehouse', 'labels']) cpSync('apps/dashboard/' + name + '.webp', 'dist/' + name + '.webp');
cpSync('apps/labels/app/dist', 'dist/labels', { recursive: true });
cpSync('apps/cut-optimizer/dist', 'dist/cut-optimizer', { recursive: true });

const about = 'dist/bins/about.html';
writeFileSync(about, readFileSync(about, 'utf8').replace(
  'Planner MIT license</a>',
  'Planner MIT license</a> · <a href="/labels/licenses.txt">Label fonts and libraries</a>',
));
