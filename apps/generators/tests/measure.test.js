import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, estimate, drawing } from '../../dashboard/measure.js';
import create from '../dist/bins/lib/openscad/openscad.js';
import { render } from '../dist/bins/model.js';
const make = async (source) => render(await create({ printErr: () => {} }), source, {}, () => ({}));
test('print measurements and vector drawings use millimeters', async () => {
  const mesh = await make('cube(20);'),
    r = measure(mesh);
  assert.equal(r.volume, 8000);
  assert.equal(r.overhang, 0);
  assert.equal(estimate(r, { density: 1.24, infill: 100, flow: 8, price: 20, shell: 0.8 }).grams, 9.92);
  const { svg, dxf } = drawing(mesh, r);
  assert.match(svg, /20 mm/);
  assert.match(dxf, /\$INSUNITS\n70\n4\n/);
  assert.ok(measure(await make('cube([.5,10,10]);')).thin < 0.51);
  for (const a of [44, 46]) {
    const shape = measure(await make('rotate([0,' + a + ',0])cube([20,20,1]);'));
    assert.ok(a === 44 ? shape.overhang > 390 : shape.overhang < 30);
  }
});
