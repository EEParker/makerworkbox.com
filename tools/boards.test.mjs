import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync } from '../apps/generators/node_modules/fflate/esm/index.mjs';
import { compile, Engine } from '../apps/cad/dist/engine/engine.js';
import { boards, design, program } from '../apps/generators/src/enclosures/model.js';

const engine = new Engine(await compile());
const files = unzipSync(readFileSync('dist/bins/enclosures/boards.zip'));
for (const [file, bytes] of Object.entries(files)) engine.files.set('/' + file, bytes);
function render(code) {
  const path = '/proof.scad';
  engine.files.set(path, new TextEncoder().encode(code));
  const { json } = engine.request({ op: 'render', path });
  assert.equal(json.ok, true, JSON.stringify(json.log));
  assert.deepEqual(
    json.log.filter((l) => l.kind !== 'echo'),
    [],
  );
  assert.equal(json.summary.closed, true);
  return json.summary;
}
for (const board of Object.keys(boards))
  test(board + ' has a closed assembly and both printable halves', () => {
    const build = (part) => render(program(design({ board, part, layers: [] })));
    const plate = build('platter'),
      base = build('bottom'),
      lid = build('top');
    assert.ok(Math.abs(plate.volume - base.volume - lid.volume) < 0.001);
    assert.ok(build('assembly').volume > plate.volume);
  });

test('each measured 12 x 8 opening cuts the full 2 mm wall at the selected side', () => {
  const model = (side) =>
    design({
      board: 'rpi4b',
      part: 'top',
      layers: [{ side, rise: 24, width: 12, height: 8, across: 30, up: 30 }],
    });
  const solid = render(program(model('none')));
  for (const [side, x, y] of [
    ['front', 27, 58],
    ['rear', 27, -2],
    ['left', -2, 27],
    ['right', 87, 27],
  ]) {
    const code = program(model(side));
    assert.ok(Math.abs(solid.volume - render(code).volume - 192) < 0.001);
    // In assembled coordinates a small probe in the wall must no longer intersect it.
    const probe = 'translate([' + x + ',' + y + ',bottom_height+30]) cube(1,center=true);';
    const intersection = code.split('if(output_part!="top")')[0] + 'intersection(){lid();' + probe + '}';
    const path = '/probe.scad';
    engine.files.set(path, new TextEncoder().encode(intersection));
    const { json } = engine.request({ op: 'render', path });
    assert.equal(json.summary?.volume ?? 0, 0);
    assert.ok(
      Math.abs(render(intersection.replace('lid();', 'case_top(case_design);')).volume - 1) < 0.001,
    );
  }
  assert.throws(
    () => render(program(model('left')).replace('"rpi4b"', '"rpizero2w"')),
    /Check opening position/,
  );
});
