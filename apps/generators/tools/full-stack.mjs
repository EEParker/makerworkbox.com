// Optional large-drawer stress check. No runtime calls to the legacy server.
import fs from 'node:fs';
import { renderer, validate } from '../dist/gridclick/render.js';
import { project } from '../dist/gridclick/project.js';
const read = (name) => JSON.parse(fs.readFileSync('dist/gridclick/' + name + '.json'));
const schema = read('settings'),
  profiles = read('printers');
const progress = (msg) =>
  console.log(
    msg,
    Math.round(performance.now()),
    Math.round(process.memoryUsage().rss / 1048576) + ' MiB',
  );
const s = validate(
  'export',
  { ...schema.defaults, original_part: 'stack', original_copies: 5 },
  schema,
);
const state = await renderer(fs.readFileSync('dist/gridclick/model.zip'), schema)(
  s,
  progress,
  'scad',
);
const file = project(state, s, schema.printers, profiles, progress);
fs.mkdirSync('artifacts', { recursive: true });
fs.writeFileSync('artifacts/drawer-stack.3mf', new Uint8Array(await file.arrayBuffer()));
progress('Finished ' + file.size + ' bytes, warnings ' + JSON.stringify(state.warnings));
