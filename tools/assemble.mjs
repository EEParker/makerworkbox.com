import { execFileSync } from 'node:child_process';
import {packageBoards} from '../apps/sbc/package.mjs';
import {offline} from './offline.mjs';
import { prepareExamples } from './scad-examples.mjs';
import { build } from '../apps/labels/app/node_modules/vite/dist/node/index.js';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('apps/generators/dist', 'dist', { recursive: true });
cpSync('apps/dashboard/planner', 'dist/planner', { recursive: true });
cpSync('apps/dashboard/index.html', 'dist/index.html');
for (const file of ['workbox.js','workbox.css','layout.js','queue.js','queue-store.js','pack-worker.js','projects.js'])
  cpSync('apps/dashboard/' + file, 'dist/' + file);
for (const name of ['gridclick', 'bins', 'storehouse', 'labels']) cpSync('apps/dashboard/' + name + '.webp', 'dist/' + name + '.webp');
cpSync('apps/labels/app/dist', 'dist/labels', { recursive: true });
cpSync('apps/cut-optimizer/dist', 'dist/cut-optimizer', { recursive: true });
cpSync('apps/cad/dist/app', 'dist/cad', { recursive: true });
prepareExamples('dist/cad/assets');
packageBoards();


await build({
  configFile: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error',
  build: { emptyOutDir: false, lib: { entry: 'apps/dashboard/validate.js', formats: ['es'], fileName: () => 'validate.js' } }
});
for (const file of ['handoff.js', 'cad.js','templates.js']) cpSync('apps/dashboard/' + file, 'dist/' + file);
cpSync('apps/dashboard/icons', 'dist', { recursive: true });
const icons = `
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="apple-mobile-web-app-title" content="Maker Workbox">
<meta name="theme-color" content="#112e2c">
`;
// Inline the shared controls so all tools, including deep links, have the same theme at first paint.
const shared = '<script>' + readFileSync('apps/dashboard/theme.js', 'utf8') +
  '\n' + readFileSync('apps/dashboard/printers.js', 'utf8') +
  '</script><style>' + readFileSync('apps/dashboard/shared.css', 'utf8') + readFileSync('apps/dashboard/printers.css', 'utf8') + '</style>';
for (const page of ['index', 'gridclick/index', 'bins/index', 'bins/cases/index', 'bins/enclosures/index', 'bins/storehouse', 'labels/index', 'cut-optimizer/index', 'bins/about']) {
  const file = 'dist/' + page + '.html';
  writeFileSync(file, readFileSync(file, 'utf8').replace('</head>', () => icons + shared + '</head>'));
}

for(const file of ['offline.js','bench.js','bench.css'])cpSync('apps/dashboard/'+file,'dist/'+file);
for(const page of ['gridclick/index','bins/index','bins/cases/index','bins/storehouse']){
 const f='dist/'+page+'.html';
 writeFileSync(f,readFileSync(f,'utf8').replace('</head>','<link rel="stylesheet" href="/bench.css"></head>').replace('</body>','<script type="module" src="/bench.js"></script></body>'))
}
// Apply the suite theme after the editor's own styles. Keep the upstream build intact.
const cad = 'dist/cad/index.html';
cpSync('apps/dashboard/cad.css','dist/cad/workbox.css');
writeFileSync(cad, readFileSync(cad,'utf8')
  .replace('<title>makerworkbox-scad</title>', '<title>SCAD editor · Maker Workbox</title>')
  .replace('</head>', '<link rel="stylesheet" href="./workbox.css"></head>'));

const about = 'dist/bins/about.html';
const suiteRevision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
writeFileSync(about, readFileSync(about, 'utf8').replace(
  'makerworkbox.com">Full suite source', `makerworkbox.com/tree/${suiteRevision}">Full suite source`,
).replace(
  'Planner MIT license</a>',
  'Planner MIT license</a> · <a href="/labels/licenses.txt">Label fonts and libraries</a>',
));
offline();
