import { build } from '../apps/labels/app/node_modules/vite/dist/node/index.js';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('apps/generators/dist', 'dist', { recursive: true });
// These upstream binaries are only used by local Node tests and benchmarks.
for (const file of ['openscad.js', 'openscad.wasm']) rmSync('dist/bins/lib/scadlite-v1/' + file);
cpSync('apps/dashboard/index.html', 'dist/index.html');
for (const file of ['workbox.js','workbox.css','layout.js','queue.js','pack.js','projects.js'])
  cpSync('apps/dashboard/' + file, 'dist/' + file);
for (const name of ['gridclick', 'bins', 'storehouse', 'labels']) cpSync('apps/dashboard/' + name + '.webp', 'dist/' + name + '.webp');
cpSync('apps/labels/app/dist', 'dist/labels', { recursive: true });
cpSync('apps/cut-optimizer/dist', 'dist/cut-optimizer', { recursive: true });

await build({
  configFile: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error',
  build: { emptyOutDir: false, lib: { entry: 'apps/dashboard/validate.js', formats: ['es'], fileName: () => 'validate.js' } }
});
cpSync('apps/dashboard/handoff.js', 'dist/handoff.js');
// Inline the shared controls so all tools, including deep links, have the same theme at first paint.
const shared = '<script>' + readFileSync('apps/dashboard/theme.js', 'utf8') +
  '\n' + readFileSync('apps/dashboard/printers.js', 'utf8') +
  '</script><style>' + readFileSync('apps/dashboard/shared.css', 'utf8') + readFileSync('apps/dashboard/printers.css', 'utf8') + '</style>';
for (const page of ['index', 'gridclick/index', 'bins/index', 'bins/storehouse', 'labels/index', 'cut-optimizer/index', 'bins/about']) {
  const file = 'dist/' + page + '.html';
  writeFileSync(file, readFileSync(file, 'utf8').replace('</head>', () => shared + '</head>'));
}

const about = 'dist/bins/about.html';
writeFileSync(about, readFileSync(about, 'utf8').replace(
  'Planner MIT license</a>',
  'Planner MIT license</a> · <a href="/labels/licenses.txt">Label fonts and libraries</a>',
));
