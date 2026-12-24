// Regenerate calibration pieces from the same procedural seat as user exports.
import { readFileSync, writeFileSync } from 'node:fs';
import { renderer, validate } from '../dist/gridclick/render.js';
import { project } from '../dist/gridclick/project.js';

const dir = 'dist/gridclick/';
const schema = JSON.parse(readFileSync(dir+'settings.json'));
const profiles = JSON.parse(readFileSync(dir+'printers.json'));
const run = renderer(null, schema, () => readFileSync(dir+'gridclick.wasm'));
const noop = () => {};

function pair(bytes) {
  const copy = bytes.slice(84);
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  for (let i=12; i<copy.length; i+=50)
    for (const offset of [i,i+12,i+24])
      view.setFloat32(offset, view.getFloat32(offset,true)+60,true);
  const out = Buffer.concat([bytes, copy]);
  out.writeUInt32LE((out.length-84)/50,80);
  return out;
}

for (const stack of [false,true]) {
  const settings = validate('export', { ...schema.defaults, original_coupon:true,
    original_part:stack?'stack':'body', original_copies:2, original_layer:0.2 }, schema);
  const state = await run(settings, noop, 'rust');
  for (const model of state.models) model.bytes = pair(model.bytes);
  const name = dir + (stack ? 'gridclick-one-cell-test' : 'gridclick-joint-samples');
  if (!stack) writeFileSync(name+'.stl', state.models[0].bytes);
  const file = project(state, settings, schema.printers, profiles, noop);
  writeFileSync(name+'.3mf',new Uint8Array(await file.arrayBuffer()));
}
