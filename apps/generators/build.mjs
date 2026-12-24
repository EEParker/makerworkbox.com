import {
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  statSync,
  rmSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import pins from './tools/source-pins.json' with { type: 'json' };
import { engine, digests } from './tools/engine.mjs';
import { profiles } from './tools/profiles.mjs';

execFileSync(
  'cargo',
  [
    'build',
    '--manifest-path',
    'rust/Cargo.toml',
    '--locked',
    '--release',
    '--target',
    'wasm32-unknown-unknown',
  ],
  { stdio: 'inherit' },
);
const source = readFileSync('vendor/bin.scad');
const hash = createHash('sha1')
  .update('blob ' + source.length + '\0')
  .update(source)
  .digest('hex');
if (hash !== 'fb85eb11c64563ad8b8e8dbdc03739ed433b213a')
  throw Error('Unexpected Gridfinity source revision');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/bins/lib', { recursive: true });
cpSync('src', 'dist/bins', { recursive: true });
const tapeFields = readFileSync('tape-fields.html', 'utf8');
const shell = readFileSync('src/index.html', 'utf8');
writeFileSync('dist/bins/index.html', shell.replace('<!-- tape fields -->', tapeFields));
writeFileSync(
  'dist/bins/storehouse.html',
  shell
    .replaceAll('Gridfinity Extended', 'For Harbor Freight organizers')
    .replaceAll('Bin designer', 'HF bins')
    .replaceAll('Gridfinity bins', 'HF bins')
    .replace('./app.js', './case-app.js')
    .replace(/<form[^>]*>[\s\S]*?<\/form>/, () => readFileSync('storehouse-form.html', 'utf8'))
    .replace('<!-- tape fields -->', tapeFields),
);
for (const name of ['bin.scad', 'Gridfinity-LICENSE.txt'])
  cpSync('vendor/' + name, 'dist/bins/lib/' + name);
const runtime = 'dist/bins/lib/scadlite-v1/';
mkdirSync(runtime, { recursive: true });
cpSync('vendor/scadlite/LICENSE', runtime + 'LICENSE');
cpSync('tools/runtime.js', runtime + 'runtime.js');
const integrity = Object.fromEntries(Object.entries(digests).map(([name, digest]) =>
  [name, 'sha256-' + Buffer.from(digest, 'hex').toString('base64')]));
const base = 'https://cdn.jsdelivr.net/gh/' + pins.SCADLite.replace('/scadlite/', '/scadlite@') + '/libs/';
writeFileSync(runtime + 'pins.js', 'export default ' + JSON.stringify({ base, integrity }) + ';\n');
for (const [name, data] of Object.entries(await engine())) writeFileSync(runtime + name, data);
cpSync('gridclick', 'dist/gridclick', { recursive: true });
cpSync(
  'rust/target/wasm32-unknown-unknown/release/gridclick.wasm',
  'dist/gridclick/gridclick.wasm',
);
for (const file of ['manifold.js', 'manifold.wasm', 'LICENSE'])
  cpSync(
    'node_modules/manifold-3d/' + file,
    'dist/gridclick/' + (file === 'LICENSE' ? 'manifold-LICENSE.txt' : file),
  );
writeFileSync('dist/gridclick/printers.json', JSON.stringify(profiles()));
const models = {};
for (const entry of readdirSync('vendor/gridclick', { recursive: true })) {
  if (/(\.scad$|LICENSE$)/.test(entry))
    models[entry.replaceAll('\\', '/')] = readFileSync('vendor/gridclick/' + entry);
}
models['Workshop-NOTICE.txt'] = readFileSync('notices/NOTICE.txt');
models['Workshop-LICENSE.txt'] = readFileSync('LICENSE');
models['gridflock.scad'] = strToU8('// Workshop changes, 2026-12-24: procedural seat, splits and stack controls. See Workshop-NOTICE.txt.\n' +
  new TextDecoder().decode(models['gridflock.scad']).replace('original lightweight', 'procedural lightweight'));
const profile = 'stackable-profile.scad';
let stackable = readFileSync('scad/' + profile,'utf8').replaceAll('\r\n', '\n');
stackable += '\n' + readFileSync('scad/seat.scad','utf8');
for (const [needle, replacement] of [
  ['module stackable_body(', 'module workshop_clipped_outline('],
  ['module stackable_raw_body(', 'module reference_raw_body('],
  ['module stackable_peel(', 'module reference_peel('],
  [
    'if (len(trace.x)>0 && len(trace.y)>0)\n        for (x=',
    'if (is_undef($border_only) && len(trace.x)>0 && len(trace.y)>0)\n        for (x=',
  ],
]) {
  if (stackable.split(needle).length !== 2)
    throw Error('Unexpected GridClick profile at ' + needle);
  stackable = stackable.replace(needle, replacement);
}
models[profile] = strToU8(stackable + '\n' + readFileSync('scad/optimized.scad', 'utf8'));
writeFileSync('dist/gridclick/model.zip', zipSync(models));
for (const [file, destination] of [
  ['three/build/three.module.js', 'three.module.js'],
  ['three/build/three.core.js', 'three.core.js'],
  ['three/examples/jsm/controls/OrbitControls.js', 'OrbitControls.js'],
  ['three/examples/jsm/loaders/STLLoader.js', 'STLLoader.js'],
  ['three/LICENSE', 'three-LICENSE.txt'],
  ['fflate/esm/browser.js', 'fflate.js'],
  ['fflate/LICENSE', 'fflate-LICENSE.txt'],
])
  cpSync('node_modules/' + file, 'dist/bins/lib/' + destination);
cpSync('LICENSE', 'dist/bins/LICENSE.txt');
await import('./tools/samples.mjs');
await import('./tools/licenses.mjs');
const files = readdirSync('dist', { recursive: true })
  .map((p) => statSync('dist/' + p))
  .filter((s) => s.isFile());
const max = Math.max(...files.map((f) => f.size));
if (max > 25 * 1024 ** 2 || files.length > 20000) throw Error('Workers Free asset limit exceeded');
console.log(files.length, 'assets, largest file', max, 'bytes');
