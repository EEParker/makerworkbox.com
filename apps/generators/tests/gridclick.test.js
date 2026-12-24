import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { renderer, validate, offsets } from '../dist/gridclick/render.js';
import { project } from '../dist/gridclick/project.js';

const read = (p) => JSON.parse(fs.readFileSync(p));
const schema = read('dist/gridclick/settings.json'),
  profiles = read('dist/gridclick/printers.json');
const render = renderer(fs.readFileSync('dist/gridclick/model.zip'), schema, () =>
  fs.readFileSync('dist/gridclick/gridclick.wasm'),
);
const noop = () => {};
const close = (x, y, eps = 0.0002) => assert.ok(Math.abs(x - y) < eps, x + ' differs from ' + y);
function checkPart(mesh, ref, origin) {
  const vertices = Array.from(mesh.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g), (m) =>
    m.slice(1).map(Number),
  );
  const perCopy = vertices.length / ref.z.length;
  assert.ok(Number.isInteger(perCopy) && perCopy > 0);
  let volume = 0;
  const edges = new Map();
  for (const m of mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) {
    const ids = m.slice(1).map(Number);
    assert.ok(ids.every((v) => Math.floor(v / perCopy) === Math.floor(ids[0] / perCopy)));
    if (ids[0] >= perCopy) continue;
    const [[a, b, c], [d, e, f], [g, h, i]] = ids.map((j) => vertices[j]);
    volume += (a * (e * i - f * h) + b * (f * g - d * i) + c * (d * h - e * g)) / 6;
    for (let n = 0; n < 3; n++) {
      const p = ids[n],
        q = ids[(n + 1) % 3],
        key = Math.min(p, q) * perCopy + Math.max(p, q);
      edges.set(key, (edges.get(key) || 0) + (p < q ? 1 : -1));
    }
  }
  close(volume, ref.volume_mm3, ref.volume_mm3 * 0.0005);
  if (!ref.nonmanifold_edges)
    assert.ok(
      [...edges.values()].every((n) => n === 0),
      'open or reversed edge',
    );
  for (const [copy, dz] of ref.z.entries()) {
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map((n) => -n);
    for (let j = 0; j < perCopy; j++) {
      const point = vertices[j + copy * perCopy];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], point[k]);
        hi[k] = Math.max(hi[k], point[k]);
        close(point[k], vertices[j][k] + (k === 2 ? dz - ref.z[0] : 0));
      }
    }
    for (let k = 0; k < 3; k++) {
      close(lo[k], ref.bounds[0][k] - origin[k] + (k === 2 ? dz : 0));
      close(hi[k], ref.bounds[1][k] - origin[k] + (k === 2 ? dz : 0));
    }
  }
}

for (const [idx, ref] of read('tests/gridclick-reference.json').entries()) {
  for (const mode of idx === 4 ? ['scad'] : ['rust', 'scad'])
    test('GridClick project ' + idx + ' ' + mode, async () => {
      const settings = { ...schema.defaults, ...ref.options };
      if (!ref.options.bed_size) settings.bed_size = schema.printers[settings.printer].bed_size;
      const s = validate('export', settings, schema);
      const state = await render(s, noop, mode);
      assert.equal(
        state.stats.engine,
        mode === 'rust' && idx !== 4 ? 'Rust + Manifold' : 'OpenSCAD',
      );
      assert.deepEqual(state.segments, ref.segments);
      assert.deepEqual(state.drawer_border, ref.borders);
      const file = project(state, s, schema.printers, profiles, noop);
      const z = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const config = strFromU8(z['Metadata/model_settings.config']);
      const profile = JSON.parse(strFromU8(z['Metadata/project_settings.config']));
      const model = strFromU8(z['3D/3dmodel.model']);
      if (s.printer === 'h3c') assert.equal(profile.raft_first_layer_expansion, '0');
      for (const [k, v] of Object.entries(ref.profile)) assert.deepEqual(profile[k], v, k);
      assert.deepEqual(
        [...config.matchAll(/<metadata key="([^"]+)" value="([^"]*)"/g)].map((m) => ({
          key: m[1],
          value: m[2],
        })),
        ref.metadata,
      );
      assert.deepEqual(
        [...model.matchAll(/<item objectid="\d+" transform="([^"]+)"/g)].map((m) => m[1]),
        ref.transforms,
      );
      const parts = Array.from(model.matchAll(/<mesh>(.*?)<\/mesh>/gs), (m) => m[1]);
      assert.equal(parts.length, ref.meshes.length);
      ref.meshes.forEach((m, i) => {
        const group = ref.meshes.filter((x) => x.segment === m.segment);
        const origin = [0, 1, 2].map((k) =>
          Math.min(...group.map((x) => x.bounds[0][k] + (k === 2 ? x.z[0] : 0))),
        );
        checkPart(parts[i], m, origin);
      });
      if (idx === 0) {
        const next = await render(
          { ...s, original_copies: 4, body_material: 'PLA', original_segment: 1 },
          noop,
          mode,
        );
        assert.equal(next.models[0].bytes, state.models[2].bytes);
        assert.deepEqual(next.models[1].zOffsets, [4, 8.2, 12.4]);
      }
    });
}
test('reuse the body and peel when switching to Stack', async () => {
  const s = { ...schema.defaults, plate_size: [84, 42] };
  const body = await render(s, noop);
  const stack = await render({ ...s, original_part: 'stack' }, noop);
  assert.equal(stack.models[0].bytes, body.models[0].bytes);
  assert.equal(stack.models.length, 2);
  assert.ok(
    stack.stats.steps.filter((step) => step.stage !== 'Plan splits').every((step) => step.cacheHit),
  );
});
function volume({ bytes }) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let i = 96; i < bytes.length; i += 50) {
    const [a, b, c, x, y, z, u, v, w] = Array.from({ length: 9 }, (_, j) =>
      d.getFloat32(i + 4 * j, true),
    );
    sum += a * (y * w - z * v) + b * (z * u - x * w) + c * (x * v - y * u);
  }
  return sum / 6;
}
test('dedicated generator handles partial strips and square coupons with no SCAD assets', async () => {
  const standalone = renderer(
    () => assert.fail('SCAD archive requested'),
    schema,
    () => fs.readFileSync('dist/gridclick/gridclick.wasm'),
  );
  const s = { ...schema.defaults, original_part: 'stack' };
  const state = await standalone(
    { ...s, plate_size: [110, 95], separate_edge_padding: true, original_border_style: 'partial' },
    noop,
  );
  assert.deepEqual(
    state.segments.map((p) => p.index),
    [0, 2, 3, 4],
  );
  const reference = [
    1876.49685, 129.79081, 4977.62076, 366.27467, 1484.56529, 104.80131, 1822.72739, 127.0939,
  ];
  assert.equal(state.models.length, reference.length);
  state.models.forEach((m, i) => close(volume(m), reference[i], 0.005));
  const coupon = await standalone({ ...s, original_coupon: true, original_chamfer: 0 }, noop);
  close(volume(coupon.models[0]), 4177.24782, 0.005);
  close(volume(coupon.models[1]), 239.37701, 0.005);
});
test('thin separated strips get straight mating seams', async () => {
  const s = {
    ...schema.defaults,
    alignment: [0, 0],
    plate_size: [85, 84],
    separate_edge_padding: true,
  };
  const state = await render(s, noop);
  const plain = await render({ ...s, connector_intersection_puzzle: false }, noop);
  assert.equal(state.models.length, 2);
  assert.match(state.warnings.join(' '), /straight seam/);
  state.models.forEach((m, i) => close(volume(m), volume(plain.models[i]), 0.001));
});
test('preserve chamfer backing on narrow exterior sockets', async () => {
  const s = {
    ...schema.defaults,
    plate_size: [84, 48.2],
    alignment: [0.5, 0.5],
    bed_size: [50, 100],
    original_part: 'stack',
    original_chamfer: 0.4,
    original_joint_adjustment: 0.3,
    original_segment: 1,
  };
  const state = await render(s, noop);
  assert.equal(state.stats.engine, 'Rust + Manifold');
  assert.equal(state.models.length, 2);
  close(volume(state.models[0]), 2162.64177, 0.03);
  close(volume(state.models[1]), 129.84569, 0.01);
});
test('GridClick stack limits, peel only and invalid combinations', () => {
  const s = { ...schema.defaults, original_part: 'stack' };
  assert.deepEqual(offsets({ ...s, original_copies: 1 }), { body: [0] });
  assert.deepEqual(offsets({ ...s, original_part: 'peel' }), { peel: [0] });
  for (const bad of [
    { original_layer: 0.3 },
    { peel_material: 'PLA' },
    { original_grid: false },
    { plate_size: [900, 900], original_copies: 8 },
    { original_copies: 0 },
  ])
    assert.throws(() => validate('export', { ...s, ...bad }, schema));
});

test('another printer exports its bed spacing without naming a machine preset', async () => {
  const s = validate('export', {
    ...schema.defaults, printer: 'custom', bed_size: [170, 170], printer_bed: [180, 180], plate_size: [252, 84],
  }, schema);
  const state = await render(s, noop, 'rust');
  assert.ok(state.segments.length > 1);
  const z = unzipSync(new Uint8Array(await project(state, s, schema.printers, profiles, noop).arrayBuffer()));
  const settings = JSON.parse(strFromU8(z['Metadata/project_settings.config']));
  assert.equal(settings.printer_model, 'Custom');
  assert.deepEqual(settings.printable_area, ['0x0','180x0','180x180','0x180']);
  assert.equal(settings.wipe_tower_x, undefined);
  assert.deepEqual(settings.filament_settings_id, ['Generic PLA', 'Generic PETG']);
  assert.equal(settings.layer_height, '0.2');
  // Slicers space plates at 1.2 times the bed width.
  const xs = [...strFromU8(z['3D/3dmodel.model']).matchAll(/<item [^>]*transform="1 0 0 0 1 0 0 0 1 (\S+)/g)].map((m) => +m[1]);
  assert.ok(xs[0] >= 0 && xs[0] < 180);
  assert.ok(xs[1] >= 216 && xs[1] < 396);
  assert.ok(!state.warnings.some((w) => /preset|exceeds/.test(w)));
});
