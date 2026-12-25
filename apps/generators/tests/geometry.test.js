import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import createOpenSCAD from '../dist/bins/lib/openscad/openscad.js';
import { render, parameters } from '../dist/bins/model.js';
import { make3mf } from '../dist/bins/three-mf.js';

const source = readFileSync('vendor/bin.scad');
const bin = {
  width: 2,
  depth: 1,
  height: 4,
  columns: 1,
  rows: 1,
  style: 'cullenect',
  units: 1,
  wall: 'back',
  position: 'fill',
  lip: 'normal',
};
test('stack fit controls map to the upstream model', () => {
  const settings = parameters({ ...bin, clip: 'both', notches: false, sideX: 3, sideY: 2,
    relief: true, topHeight: 1.5, topWidth: 8, lip: 'reduced_double' });
  assert.equal(settings.lip_style, 'reduced_double');
  assert.equal(settings.lip_clip_position, 'both');
  assert.equal(settings.lip_top_notches, false);
  assert.deepEqual(settings.lip_side_relief_trigger, [3, 2]);
  assert.equal(settings.lip_top_relief_height, 1.5);
  assert.equal(settings.lip_top_relief_width, 8);
});

for (const [name, options, socket] of [
  ['default', {}, 36.3],
  ['left shelf', { position: 'left', wall: 'front' }, 36.3],
  ['right shelf', { position: 'right' }, 36.3],
  ['center shelf', { position: 'center' }, 36.3],
  ['double reduced', { lip: 'reduced_double', clip: 'both' }, 36.3],
  ['minimum', { lip: 'minimum', notches: false }, 36.3],
  ['relief', { sideX: 3, sideY: 2, relief: true, topHeight: 2, topWidth: 10 }, 36.3],
  ['one cell', { width: 1, height: 3 }, 36.3],
  ['full width', { units: 2, wall: 'front', scoop: true }, 78.3],
  ['tape', { style: 'adhesive', ledge: '9' }, null],
  ['custom tape', { style: 'adhesive', ledge: 'custom', customTape: 12.5, position: 'left', wall: 'front' }, null],
  [
    'parts tray',
    { width: 3, depth: 2, columns: 3, rows: 2, position: 'right', magnets: true, screws: true },
    36.3,
  ],
  ['plain', { style: 'disabled', lip: 'none', height: 2 }, null],
  [
    'large',
    { width: 4, depth: 3, height: 6, columns: 2, rows: 2, scoop: true, lip: 'reduced', units: 3 },
    120.3,
  ],
]) {
  test(name, async () => {
    const log = [],
      print = (s) => log.push(s);
    const engine = await createOpenSCAD({ print, printErr: print });
    const data = render(engine, source, { ...bin, ...options });
    assert.equal(
      log.some((l) => l.includes('Status:') && l.includes('NoError')),
      true,
    );
    assert.deepEqual(
      log.filter((l) => /^ERROR:|WARNING:/.test(l)),
      [],
    );
    const sockets = log.filter((l) => l.includes('label_cullenect_socket'));
    if (socket) assert.ok(sockets.some((s) => s.includes('[' + socket + ', 11.3,')));
    else assert.equal(sockets.length, 0);
    const vertices = checkMesh(data);
    if (name === 'tape') {
      const floor = vertices.filter(([, , z]) => Math.abs(z - 26.71) < 0.001);
      for (const [axis, expected] of [76, 9.4].entries()) {
        const values = floor.map(v => v[axis]);
        assert(Math.abs(Math.max(...values) - Math.min(...values) - expected) < 0.001);
      }
    }
    if (name === 'default' || name.endsWith(' shelf')) {
      const floor = vertices.filter(([, , z]) => Math.abs(z - 25.71) < 0.001).map(([x]) => x);
      const center = { left: -21, right: 21, center: 0, fill: 0 }[options.position ?? 'fill'];
      assert.ok(Math.abs(Math.min(...floor) - center + 18.15) < 0.001);
      assert.ok(Math.abs(Math.max(...floor) - center - 18.15) < 0.001);
      const ends = vertices.filter(([x, y, z]) => Math.abs(x) > 37 && Math.abs(y) < 9 && z > 25 && z < 27);
      assert.equal(ends.some(([x]) => x < 0), name === 'default' || center < 0);
      assert.equal(ends.some(([x]) => x > 0), name === 'default' || center > 0);
    }
  });
}
test('continuous lip by default, optional cell notches and symmetric feet', async () => {
  for (const settings of [{}, { notches: true }]) {
    const data = render(await createOpenSCAD({ printErr() {} }), source, { ...bin, style: 'disabled', ...settings });
    const points = checkMesh(data);
    assert.equal(points.some(([x, , z]) => Math.abs(x) < 4 && z > 30), !!settings.notches);
    // Measure both rounded feet at the three profile transitions.
    for (const [z, x, y] of [[0, 38.8, 17.8], [0.8, 39.6, 18.6], [2.6, 39.6, 18.6], [4.75, 41.75, 20.75]]) {
      const layer = points.filter((p) => Math.abs(p[2] - z) < 1e-4);
      for (const [axis, extent] of [[0, x], [1, y]]) {
        for (const sign of [-1, 1])
          assert.ok(Math.abs(Math.max(...layer.map((p) => sign * p[axis])) - extent) < 1e-4, 'foot at ' + z);
      }
    }
  }
});
test('reject impossible labels', () => {
  for (const extra of [
    { units: 3 },
    { style: 'adhesive', ledge: 'custom', customTape: 0 },
    { style: 'adhesive', ledge: '36' },
    { units: 2, style: 'cullenect_legacy' },
    { height: 2 },
    { width: NaN },
    { width: 8 },
    { depth: 8 },
    { clip: 'invalid' },
    { sideY: NaN },
    { relief: true, topHeight: 2, topWidth: 21 },
  ]) {
    assert.throws(() => parameters({ ...bin, ...extra }));
  }
});

import { labelSpans, profiles, storehouse } from '../dist/bins/storehouse.js';
function checkMesh(data) {
  const xml = strFromU8(unzipSync(make3mf(data))['3D/3dmodel.model']);
  const vertices = Array.from(xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g), (m) =>
    m.slice(1).map(Number),
  );
  const faces = Array.from(xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g), (m) =>
    m.slice(1).map(Number),
  );
  const stl = new DataView(data.buffer);
  assert.equal(faces.length, stl.getUint32(80, true));
  const edges = new Map();
  for (const [i, ids] of faces.entries()) {
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3];
      assert.notEqual(a, b);
      for (let k = 0; k < 3; k++)
        assert.equal(vertices[a][k], stl.getFloat32(96 + 50 * i + 12 * j + 4 * k, true) + 0);
      const key = a + ',' + b;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  for (const [key, count] of edges) {
    assert.equal(count, 1, 'non-manifold edge ' + key);
    assert.equal(edges.get(key.split(',').reverse().join(',')), 1, 'open edge ' + key);
  }

  return vertices;
}
test('Reject narrow outside compartments under a reinforced rim', () => {
  assert.throws(
    () =>
      storehouse({
        ...profiles.short,
        profile: 'short',
        width: 1,
        depth: 1,
        columns: 3,
        rows: 1,
        gap: 1.77,
        wall: 2.4,
        draft: 0,
        reinforcement: 1.2,
        ledge: 0,
      }),
    /9 mm/,
  );
});
test('Both medium revisions use the same rim and pitch at every footprint', () => {
  for (let width = 1; width <= 10; width++)
    for (let depth = 1; depth <= 4; depth++) {
      const rims = ['short', 'high'].map((profile) => {
        const { rimW, rimD } = storehouse({
          ...profiles[profile],
          profile,
          width,
          depth,
          columns: 1,
          rows: 1,
          wall: 1.2,
          ledge: 9,
        });
        return [rimW, rimD];
      });
      assert.deepEqual(rims[0], rims[1]);
      assert(Math.abs(rims[0][0] - (39.85 + (width - 1) * 40.6)) < 1e-8);
      assert(Math.abs(rims[0][1] - (54.75 + (depth - 1) * 55.5)) < 1e-8);
    }
});
const caseSource = readFileSync('dist/bins/storehouse.scad');
for (const profile of Object.keys(profiles)) {
  test('Exterior rim leaves an unobstructed front wall ' + profile, async () => {
    for (const reinforcement of [0.8, 1.2]) {
      const s = { ...profiles[profile], profile, width: 1, depth: 1, wall: 1.2,
        columns: 1, rows: 1, label: 'none', reinforcement };
      const print = () => {};
      const data = render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse);
      checkMesh(data);
      // Intersect the front wall with the vertical centre plane and sample both
      // surfaces. A rolled-in lip would narrow the cavity near the opening.
      const stl = new DataView(data.buffer);
      let previous = 0;
      for (const below of [6, 4, 3, 2, 1, 0.1]) {
        const hits = [];
        for (let p = 96; p < data.length; p += 50) {
          const [a,b,c] = [0,1,2].map(i => [0,1,2].map(j => stl.getFloat32(p+12*i+4*j,true)));
          const [x,y,z] = b.map((v,i) => v-a[i]), [u,v,t] = c.map((v,i) => v-a[i]);
          const det = x*t-u*z;
          if (Math.abs(det)<1e-8) continue;
          const dz = s.height-below-a[2];
          const m = (-a[0]*t-u*dz)/det, n = (x*dz+a[0]*z)/det;
          const front = -(a[1]+m*y+n*v);
          if (m>=-1e-6 && n>=-1e-6 && m+n<=1.000001 && front>0) hits.push(front);
        }
        const inner = Math.min(...hits), outer = Math.max(...hits);
        assert.ok(hits.length >= 2 && inner >= previous-0.001, 'inward lip at '+below+' mm');
        if (below===6) assert.ok(Math.abs(outer-inner-s.wall)<0.003);
        if (below===0.1) {
          assert.ok(Math.abs(outer-inner-s.wall-reinforcement)<0.01);
          assert.ok(Math.abs(outer*2-(s.pitchY - s.gapY))<0.001);
        }
        previous = inner;
      }
    }
  });
}
for (const [profile, values] of Object.entries(profiles)) {
  for (const [width, depth, ledge, columns, rows] of [
    [1, 1, 0, 1, 1],
    [1, 2, 9, 1, 1],
    [2, 1, 9, 2, 1],
    [2, 2, 12, 2, 2],
    [4, 2, 16, 3, 2],
  ]) {
    test('Storehouse ' + profile + ' ' + width + 'x' + depth, async () => {
      const s = { ...values, profile, width, depth, ledge, columns, rows, wall: 1.2 };
      const logs = [],
        print = (l) => logs.push(l);
      const mesh = render(
        await createOpenSCAD({ print, printErr: print }),
        caseSource,
        s,
        storehouse,
      );
      assert.deepEqual(
        logs.filter((l) => /^ERROR:|WARNING:/.test(l)),
        [],
      );
      const vertices = checkMesh(mesh);
      const { w, d, h, rimW, rimD } = storehouse(s);
      const bottom = vertices.filter((v) => v[2] === 0);
      for (const [axis, span] of [w, d].entries()) {
        const coords = bottom.map((v) => v[axis]);
        assert(Math.abs(Math.max(...coords) - Math.min(...coords) - (span - (values.sku === 93928 ? 0.7 : 4))) < 0.001);
        if (values.sku === 93928 && width === 1 && depth === 1)
          assert(Math.abs(Math.max(...coords) - Math.min(...coords) - [36.85, 51.75][axis]) < 0.001);
        const count = axis === 0 ? columns : rows;
        for (let i = 1; i < count; i++)
          for (const sign of [-1, 1]) {
            const edge = (i / count - 0.5) * (span - s.wall) + (sign * s.wall) / 2;
            assert(
              vertices.some((v) => Math.abs(v[axis] - edge) < 0.001 && Math.abs(v[2] - h) < 0.001),
            );
          }
      }
      assert(vertices.some((v) => Math.abs(v[2] - s.wall) < 0.001));
      for (const [axis, size] of [rimW, rimD, h].entries()) {
        const a = vertices.map((v) => v[axis]);
        assert(Math.abs(Math.max(...a) - Math.min(...a) - size) < 0.004);
      }
      {
        const rim = vertices.filter((v) => Math.abs(v[2] - h) < 0.0001);
        for (const [i, expected] of (values.sku === 93928
          ? [40.6 * width - 0.75, 55.5 * depth - 0.75]
          : [40 * width - 1.7, 55 * depth - 1.7]
        ).entries()) {
          const axis = rim.map((v) => v[i]);
          assert(Math.abs(Math.max(...axis) - Math.min(...axis) - expected) < 0.0001);
        }
      }
      const side = rimW / 2 - s.wall - 0.8;
      assert(vertices.some(([x, y, z]) => Math.abs(x - side) < 0.002 && Math.abs(z - h) < 0.002));
      if (ledge)
        assert(
          vertices.some(
            ([x, y, z]) =>
              Math.abs(y - (rimD / 2 - s.wall - 0.8 - ledge - 2.4)) < 0.002 &&
              Math.abs(z - (h - 1.5)) < 0.002,
          ),
        );
    });
  }
}

test('Storehouse minimum wall with vertical sides', async () => {
  const s = {
    ...profiles.short,
    profile: 'short',
    width: 1,
    depth: 1,
    wall: 1,
    draft: 0,
    columns: 1,
    rows: 1,

    ledge: 9,
  };
  const print = () => {};
  checkMesh(render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse));
});

for (const [name, opts] of [
  ['plain large', { reinforcement: 0, ledge: 0 }],
  [
    'full divider grid',
    { width: 10, depth: 4, columns: 10, rows: 8, wall: 2.4, reinforcement: 1.2, ledge: 12 },
  ],
  ['thin vertical walls', { width: 1, depth: 1, wall: 1, draft: 0, reinforcement: 0, ledge: 0 }],
]) {
  test('Storehouse ' + name, async () => {
    const s = {
      ...profiles.tall,
      profile: 'tall',
      width: 2,
      depth: 2,
      wall: 1.2,
      columns: 1,
      rows: 1,
      ledge: 9,
      ...opts,
    };
    const print = () => {};
    checkMesh(render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse));
  });
}
for (const [profile, width, units] of [
  ['short', 1, 1],
  ['high', 1, 1],
  ['tall', 1, 1],
  ['short', 2, 1.9],
  ['tall', 3, 2],
  ['short', 10, 8],
]) {
  test('Snap inset ' + profile + ' ' + width + ' ' + units, async () => {
    const s = {
      ...profiles[profile],
      profile,
      width,
      depth: 1,
      label: 'v2',
      units,
      wall: 1.2,
      columns: width,
      rows: 1,
    };
    const log = [],
      print = (m) => log.push(m);
    const points = checkMesh(
      render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse),
    );
    assert.deepEqual(
      log.filter((l) => /^ERROR:|WARNING:/.test(l)),
      [],
    );
    const floor = s.height - 3,
      rear = (s.pitchY - s.gapY) / 2 - 4;
    const close = (a, b) => Math.abs(a - b) < 0.001;
    const pocket = points.filter((v) => close(v[2], floor));
    for (const [axis, size] of [units * 42 - 5.7, 11.3].entries()) {
      const coords = pocket.map((v) => v[axis]);
      assert(close(Math.max(...coords) - Math.min(...coords), size));
    }
    for (const y of [rear - 0.2, rear - 11.1])
      for (const z of [floor + 0.2, floor + 0.6])
        assert(points.some((v) => close(v[1], y) && close(v[2], z)));
  });
}
test('Outer rim supports the full floor beneath a close fitting snap socket', async () => {
  const s = { ...profiles.short, profile: 'short', width: 1, depth: 1, columns: 1, rows: 1,
    wall: 2.4, reinforcement: 1.2, gap: 2.57, label: 'v2', units: 1 };
  const { rimW, h, recess } = storehouse(s);
  const print = () => {};
  const points = checkMesh(render(await createOpenSCAD({print,printErr:print}), caseSource, s, storehouse));
  const land = points.filter(([x]) => Math.abs(x-rimW/2)<0.001);
  assert.ok(Math.min(...land.map(p=>p[2])) <= h-1.5-recess-s.wall, 'rim tapers under socket floor');
});

test('Reject wide snap sockets without cutting the wall', () => {
  assert.throws(
    () =>
      storehouse({
        ...profiles.short,
        profile: 'short',
        width: 2,
        depth: 1,
        label: 'v2',
        units: 2,
        gap: 1.77,
        wall: 1.2,
        columns: 1,
        rows: 1,
      }),
    /Socket too wide/,
  );
});
for (const [distribution, label, nx, ny, slope] of [
  ['one', 'adhesive', 1, 1, 45],
  ['rows', 'adhesive', 1, 2, 50],
  ['columns', 'v2', 2, 1, 55],
  ['each', 'v2', 2, 2, 60],
  ['each', 'adhesive', 2, 2, 45],
]) {
  test('Sloped ' + label + ' shelves ' + distribution, async () => {
    const s = {
      ...profiles.short,
      profile: 'short',
      width: 2,
      depth: 2,
      columns: 2,
      rows: 2,
      wall: 1.2,
      ledge: 12,
      label,
      units: 1,
      distribution,
      slope,
    };
    const print = () => {};
    const data = render(
      await createOpenSCAD({ print, printErr: print }),
      caseSource,
      s,
      storehouse,
    );
    const vertices = checkMesh(data);
    const { rimW, rimD, h, recess, pocketWidth, pocketDepth, setback } = storehouse(s);
    const floor = vertices.filter((v) => Math.abs(v[2] - (h - 1.5 - recess)) < 0.001);
    for (let row = 0; row < ny; row++)
      for (let col = 0; col < nx; col++) {
        const center = rimW * ((col + 0.5) / nx - 0.5);
        const rear = row === ny - 1 ? rimD / 2 - setback : -s.wall / 2 - 1;
        for (const sign of [-1, 1])
          assert(
            floor.some(
              ([x, y]) =>
                Math.abs(x - center - (sign * pocketWidth) / 2) < 0.001 &&
                Math.abs(y - rear + 0.5) < 0.001,
            ),
          );
      }
    const front = rimD / 2 - setback - pocketDepth - 1;
    const lip = vertices.filter(([, y]) => Math.abs(y - front) < 0.001);
    assert(lip.some(([, , z]) => Math.abs(z - (h - 1.5)) < 0.001));
    if (nx === 1) assert(vertices.some(([x,y,z]) => Math.abs(x) <= s.wall && Math.abs(y-front) < 0.001 && Math.abs(z-h) < 0.001));
    if (nx === 1) assert(!vertices.some(([x,y,z]) =>
      Math.abs(x) <= s.wall && y > front + 0.001 && y <= front + pocketDepth + 2 && z > h - 1.499
    ), 'Divider obstructs shared label');
    const view = new DataView(data.buffer);
    const supports = new Set();
    for (let p = 96; p < data.length; p += 50) {
      const [a, b, c] = [0, 1, 2].map((i) =>
        [0, 1, 2].map((j) => view.getFloat32(p + i * 12 + 4 * j, true)),
      );
      const [x, y, z] = b.map((v, i) => v - a[i]),
        [u, v, t] = c.map((v, i) => v - a[i]);
      const nz = x * v - y * u;
      if (
        nz >= -0.0001 ||
        Math.max(a[2], b[2], c[2]) < 3 ||
        Math.min(a[2], b[2], c[2]) > h - 1.5 - recess - 0.1
      )
        continue;
      const degrees = (Math.atan2(Math.hypot(y * t - z * v, z * u - x * t), -nz) * 180) / Math.PI;
      assert(degrees >= slope - 0.05, 'Unsupported underside ' + degrees);
      if (Math.abs(degrees - slope) < 0.05) supports.add(a[1] > 0 ? 'back' : 'divider');
    }
    assert.equal(supports.size, ny);
  });
}
for (const [profile, scoop] of [
  ['short', 12],
  ['short', 18],
  ['high', 24],
  ['tall', 32],
  ['short', 40],
]) {
  test('Front scoop radius ' + scoop, async () => {
    const s = {
      ...profiles[profile],
      profile,
      width: 2,
      depth: 2,
      columns: 2,
      rows: 2,
      wall: 1.2,
      ledge: 9,
      label: 'v2',
      units: 1,
      distribution: 'each',
      scoop,
    };
    const print = () => {};
    const points = checkMesh(
      render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse),
    );
    const { w, d, h, flare, rimW, rimD } = storehouse(s);
    const t = flare / (2 * (h - 0.02)),
      zc = s.wall + scoop,
      yc = -d / 2 + s.wall - zc * t + scoop * Math.hypot(1, t);
    for (const side of [-1, 1]) {
      const arc = points.filter(
        ([x, y, z]) =>
          x * side > 0 && y < yc && z < zc && Math.abs(Math.hypot(y - yc, z - zc) - scoop) < 0.002,
      );
      assert(arc.length > 30);
      // The former straight extrusion left a sharp seam on both sidewalls.
      const inset = ([x, , z]) => w / 2 + z * t - s.wall - Math.abs(x);
      assert(arc.some(p => p[0] * side > w / 3 && inset(p) > 1.8 && inset(p) < 2.4));
      assert(points.some(p => p[0] * side > w / 3 && Math.abs(p[1] - yc) < 0.01 &&
        Math.abs(p[2] - s.wall) < 0.01 && Math.abs(inset(p) - 1.35) < 0.01));
    }
    assert(
      points.every(
        ([x, y, z]) =>
          Math.abs(x) <= rimW / 2 + 0.001 &&
          Math.abs(y) <= rimD / 2 + 0.001 &&
          z >= 0 &&
          z <= h + 0.001,
      ),
    );
  });
}
for (const scoop of [0, 18]) {
  test('HF divider floor transitions, scoop ' + scoop, async () => {
    const s = { ...profiles.high, profile: 'high', width: 2, depth: 2, columns: 2,
      rows: 2, wall: 1.2, ledge: 0, scoop };
    const print = () => {};
    const points = checkMesh(render(await createOpenSCAD({ print, printErr: print }), caseSource, s, storehouse));
    const near = (a, b) => Math.abs(a - b) < 0.01;
    const edge = s.wall / 2;
    for (const sign of [-1, 1]) {
      // Both sides of the central width divider meet the rear floor bevel.
      assert(points.some(([x,y,z]) => near(x * sign, edge + 1.35) && y > 30 && near(z, s.wall)));
      assert(points.some(([x,y,z]) => near(x * sign, edge) && y > 30 && near(z, s.wall + 1.35)));
      // The front compartment ends in a bevel. The next starts with a scoop or bevel.
      assert(points.some(([x,y,z]) => x * sign > 10 && near(y, -edge - 1.35) && near(z, s.wall)));
      assert(points.some(([x,y,z]) => x * sign > 10 && near(y, edge + (scoop || 1.35)) && near(z, s.wall)));
      if (scoop) {
        const arc = points.filter(([x,y,z]) => x * sign > 0 && x * sign < 5 && y > 0 && y < edge + scoop &&
          near(Math.hypot(y - edge - scoop, z - s.wall - scoop), scoop));
        assert(arc.length > 30);
      }
    }
  });
}
test('Both rows gain clearance from the drafted walls', () => {
  const model = storehouse({
    ...profiles.tall,
    profile: 'tall',
    width: 2,
    depth: 1,
    columns: 1,
    rows: 2,
    wall: 1.2,
    ledge: 12,
    distribution: 'rows',
  });
  assert.equal(model.labelRows, 2);
});
test('Reject impossible scoop and label combinations', () => {
  const s = {
    ...profiles.tall,
    profile: 'tall',
    width: 4,
    depth: 1,
    columns: 4,
    rows: 1,
    wall: 1.2,
    ledge: 9,
    draft: 3,
  };
  assert.throws(() => storehouse({ ...s, rows: 3, scoop: 32 }), /smaller scoop/);
  assert.throws(
    () => storehouse({ ...s, label: 'v2', units: 1, distribution: 'each' }),
    /Socket too wide/,
  );
  assert.throws(
    () => storehouse({ ...s, width: 1, columns: 3, label: 'v2', distribution: 'each' }),
    /No snap label/,
  );
});

for (const label of ['v2', 'adhesive']) {
  for (const position of ['left','center','right','fill']) {
    test('HF '+label+' shelf position '+position, async () => {
      const s = {...profiles.high, profile:'high', width:4, depth:2, columns:2, rows:2,
        label, position, units:1, tapeLength:25, wall:1.2, ledge:12, distribution:'each'};
      const {centers, rimW, h, pocketWidth, pocketDepth, setback, shelfDrop, recess, shelfWidth} = storehouse(s);
      const print=()=>{};
      const points=checkMesh(render(await createOpenSCAD({print,printErr:print}),caseSource,s,storehouse));
      const near=(a,b)=>Math.abs(a-b)<0.001;
      assert.equal(shelfDrop,1.5);
      assert.equal(pocketWidth,label==='v2'?36.3:position==='fill'?rimW/2-8:25.5);
      for (const [index,center] of centers.entries()) {
        const middle = (index===0?-1:1)*rimW/4;
        if (position==='left') assert(center<middle-10);
        else if (position==='right') assert(center>middle+10);
        else assert(near(center,middle));
        for (const rear of [-s.wall/2-1, (s.depth*s.pitchY-s.gapY)/2-setback]) {
          for (const sign of [-1,1]) {
            assert(points.some(([x,y,z])=>near(x,center+sign*pocketWidth/2)&&near(y,rear-0.5)&&near(z,h-shelfDrop-recess)));
          }
          if (position!=='fill') {
            const front=rear-pocketDepth-1;
            assert(points.some(([x,y,z])=>near(Math.abs(x-center),shelfWidth/2)&&near(y,front)&&near(z,h-shelfDrop)));
          }
        }
      }
    });
  }
}

test('HF tape accepts an exact fit at a tenth of a millimeter', () => {
  const s = { ...profiles.tall, width: 1, wall: 1.6, reinforcement: 0.8 };
  assert.equal(labelSpans(s, 1).maxTape, 29);
});
import {colorDefaults,colors} from '../dist/bins/colors.js';
import {colored3mf} from '../dist/bins/colored-3mf.js';
for (const hf of [true,false]) {
  test('Closed, aligned filament parts for '+(hf?'HF':'Gridfinity'),async()=>{
    const s={...colorDefaults,...bin,...(hf?{...profiles.high,profile:'high',wall:1.2,scoop:18,label:'v2',ledge:9}:{})};
    const mesh=render(await createOpenSCAD({print(){},printErr(){}}),hf?caseSource:source,s,hf?storehouse:parameters);
    for(const paint of ['shelf','rim','band','single','labelRim']){
      const palette=colors({...s,paint},hf);
      const preview=[];
      const files=unzipSync(await colored3mf(mesh,palette,undefined,preview));
      if(paint==='labelRim'){
        assert.equal(preview.length,2);
        const [body,accent]=preview.map(a=>a.filter((_,i)=>i%3===2));
        assert(Math.abs(Math.min(...accent)-(palette.frame.z-.4))<.001);
        assert(accent.some(z=>Math.abs(z-palette.frame.z)<.002));
        assert(accent.some(z=>z>palette.frame.z+1));
        assert(body.some(z=>Math.abs(z-(palette.frame.z-1.5))<.01));
      }
      const xml=strFromU8(files['3D/3dmodel.model']);
      const parts=[...xml.matchAll(/<mesh>([\s\S]*?)<\/mesh>/g)];
      const profile=JSON.parse(strFromU8(files['Metadata/project_settings.config']));
      assert.equal(parts.length,paint==='single'?1:2);
      assert.deepEqual(profile.filament_colour,paint==='single'?['#FFFFFF']:['#FFFFFF','#2854BF']);
      for (const [i,[,part]] of parts.entries()){
        const zs=[...part.matchAll(/ z="([^"]+)"/g)].map(m=>+m[1]);
        if (parts.length===2 && !palette.frame) assert(Math.abs((i?Math.min(...zs):Math.max(...zs))-palette.cut)<0.001);
        const edges=new Map();
        for (const [,a,b,c] of part.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g))
          for(const [x,y] of [[a,b],[b,c],[c,a]]){
            assert(!edges.has(x+','+y));
            edges.set(x+','+y,y+','+x);
          }
        assert(edges.size>0);
        for (const reverse of edges.values()) assert(edges.has(reverse));
      }
    }
  });
}

test('a left label rim leaves unrelated dividers in the body color', async () => {
  const s = {...bin,...colorDefaults,paint:'labelRim',position:'left',width:3,columns:3};
  const mesh = render(await createOpenSCAD({print(){},printErr(){}}),source,s,parameters);
  const parts = [];
  await colored3mf(mesh,colors(s,false),undefined,parts);
  const accent = parts[1];
  const shelf = accent.filter((x,i)=>i%3===0 && accent[i+2]<27.5);
  assert(shelf.length && shelf.every(x=>x<=-20.999));
});

import {stacking,generate as makeCase,sources as caseFiles} from '../dist/bins/cases/case-model.js';
const rugged = {width:6,depth:5,bottom:4,lid:2,base:'minimal',stack:false,seal:'wedge',corners:true,
  grip:true,stops:true,latch:'clip',third:false,handle:false,label:true,text:'Tool kit',size:8,screw:30};
const clearLid={...rugged,window:true,sheet:1.5875,layer:0.2,play:0.25,bars:true};
const models=Object.fromEntries(caseFiles.map(name=>[name,readFileSync('dist/bins/cases/models/'+name,'utf8')]));
for(const [s,part,bounds,hardware] of [
  [{...rugged,clips:true},'stacking_latch'],
  [{...rugged,clips:true},'bottom',null,'14 M3x30'],
  [{...rugged,bottom:6,clips:true,handle:true},'bottom',null,'18 M3x30 without handle, or 16 M3x30 + 2 M3x44 with handle'],
  [{...rugged,width:1,depth:1},'bottom',null,'3 M3x30'],
  [{...rugged,width:1,depth:1},'top',null,'3 M3x30'],
  [{...rugged,width:2,depth:2},'bottom',null,'3 M3x30'],
  [{...rugged,width:2,depth:2},'top',null,'3 M3x30'],
  [rugged,'bottom',[269,245.4,35.5],'6 M3x30'],
  [rugged,'top',[269,245.4,25.15]],
  [rugged,'latch',[9,31.75,21.6]],
  [{...clearLid,width:3,depth:2,stack:true,clips:true},'top'],
  [clearLid,'top',[269,245.4,25.15]],
  [{...clearLid,bars:false,width:2,depth:1,label:false},'top'],
  [{...clearLid,width:4,depth:5,sheet:2.8},'top'],
  [{...rugged,width:4,bottom:7,latch:'draw',handle:true},'handle'],
  [{...rugged,width:2,depth:1,stack:true,label:false},'bottom']
]){
  test((s.window?'window':'rugged')+' case '+(s.width??2)+' '+part,async()=>{
    const log=[], print=line=>log.push(line);
    const result=makeCase(await createOpenSCAD({print,printErr:print}),models,null,s,part,log);
    checkMesh(result.mesh);
    if(s.window) assert.equal(result.sheet.x,s.width*42-14);
    if(bounds) bounds.forEach((n,i)=>assert(Math.abs(n-result.dims[i])<0.02));
    if(hardware) assert.equal(result.hardware,hardware);
  });
}

// Find the lowest horizontal surface above the sheet at a point in lid coordinates.
function coverStart(mesh, x, y, resume) {
  const stl = new DataView(mesh.buffer, mesh.byteOffset, mesh.byteLength);
  let lowest = Infinity;
  for (let offset = 96; offset + 36 <= stl.byteLength; offset += 50) {
    const read = (n) => stl.getFloat32(offset + n, true);
    const z = read(8);
    if (z < resume - 0.001 || z >= lowest || z !== read(20) || z !== read(32)) continue;
    const sides = [0, 12, 24].map((a) => {
      const b = (a + 12) % 36;
      return (read(b) - read(a)) * (y - read(a+4)) - (read(b+4) - read(a+4)) * (x - read(a));
    });
    if (sides.every(n => n >= 0) || sides.every(n => n <= 0)) lowest = z;
  }
  return lowest;
}

for (const [width, depth, stack, bars, layer] of [
  [3, 2, false, true, 0.2], [2, 3, false, true, 0.28],
  [3, 2, true, false, 0.2], [2, 1, false, true, 0.2], [1, 1, false, false, 0.2],
]) {
  test('acrylic resume rails '+width+'x'+depth+' stack='+stack, async () => {
    const s = {...clearLid, width, depth, stack, bars, layer, label:false};
    const {Panel_X, Panel_Y, Resume_Z} = panel(s).defs;
    const log = [], print = line => log.push(line);
    const {mesh} = makeCase(await createOpenSCAD({print,printErr:print}), models, null, s, 'top', log);
    checkMesh(mesh);
    const horizontal = width === 3 || width === 1;
    const check = (x, y, delay) => {
      const z = coverStart(mesh, x, y, Resume_Z);
      assert(Math.abs(z - Resume_Z - delay*layer) < 0.001, [x,y,z,delay].join(','));
    };
    check(7, Panel_Y/2-1, horizontal ? 0 : 1);
    check(Panel_X/2-1, 7, horizontal ? 1 : 0);
    if (bars || stack) {
      const half = (horizontal ? Panel_X : Panel_Y)/2;
      for (let i = -half+0.1; i < half; i += 1) horizontal ? check(i,0,0) : check(0,i,0);
      if (depth > 1) horizontal ? check(21,7,1) : check(7,21,1);
    }
  });
}

test('stacking sockets accept a bin outside and hold base-height bins inside', async () => {
  const { default: init } = await import('../dist/gridclick/manifold.js');
  const M = await init();
  M.setup();
  const temps = [];
  const keep = value => { temps.push(value); return value; };
  function solid(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const points = [], faces = [], ids = new Map();
    for (let i = 96; i < data.length; i += 50) {
      for (let j=i; j<i+36; j+=12) {
        const p = [0,4,8].map(k => view.getFloat32(j+k,true));
        const key = p.join(',');
        if (!ids.has(key)) {
          ids.set(key,ids.size);
          points.push(...p);
        }
        faces.push(ids.get(key));
      }
    }
    return keep(new M.Manifold(new M.Mesh({
      numProp:3, vertProperties:new Float32Array(points), triVerts:new Uint32Array(faces),
    })));
  }
  try {
    const print = () => {};
    const engine = () => createOpenSCAD({print,printErr:print});
    for (const [window, base, lip, lid] of [
      [false,'minimal','normal',1], [true,'minimal','reduced',2], [true,'enabled','normal',3],
    ]) {
      const s = {...clearLid,width:3,depth:2,stack:true,window,base,lid,label:false};
      const mesh = makeCase(await engine(),models,null,s,'top',[]).mesh;
      checkMesh(mesh);
      const top = solid(mesh);
      const cup = solid(render(await engine(),source,{...bin,width:1,lip}));
      const outside = keep(keep(cup.mirror([0,0,1])).translate([0,21,3.4]));
      assert(keep(top.intersect(outside)).volume() < 0.001);
      if (window) {
        const { Panel_X, Panel_Y, Seat_Z } = panel(s).defs;
        // The entire acrylic sheet must fit between the seat and the retaining rails.
        const core = keep(M.CrossSection.square([Panel_X - 6,Panel_Y - 6],true));
        const outline = keep(core.offset(3,'Round',2,48));
        const sheet = keep(keep(M.Manifold.extrude(outline,s.sheet)).translate([0,0,Seat_Z]));
        assert(keep(top.intersect(sheet)).volume() < 0.001);
        // Each socket is open through the lid. The sheet is a separate part.
        for (const x of [-42,0,42]) for (const y of [-21,21])
          assert.equal(coverStart(mesh,x+0.1,y+0.1,0),Infinity);
      }
      const seat = 3 - 3.4 + (base === 'minimal' ? 0 : 2.4);
      const hingeZ = 28 + 3 + (base === 'minimal' ? 0 : 2.4);
      const hingeY = 42 + 2.5 + 6 + 4.5 + 0.2;
      const swing = keep(keep(top.mirror([0,0,1])).translate([0,-hingeY,lid*7+3.548+3]));
      const bins = [-21,21].map(y => keep(cup.translate([0,y,seat])));
      // Each solid is checked independently. The full-width pockets occupy the same
      // cells as the individual bins and must clear the retaining rims as the lid swings.
      for (const tool of [
        {...defaultTool,grips:true},
        {...defaultTool,shape:'trace',points:[[0,0],[1,0],[1,.3],[.2,.3],[.2,1],[0,1]]},
      ]) {
        const settings={...bin,width:3,depth:2,lip:'reduced',style:'disabled',tool};
        bins.push(keep(solid(render(await engine(),source,settings)).translate([0,0,seat])));
      }
      // The closed assembly adds hinge clearance in Z. The open assembly
      // offsets its pivot in Y, even when the opening slider is at zero.
      const closed = keep(swing.translate([0,hingeY,hingeZ+0.1]));
      for (const bin of bins) {
        assert(keep(closed.intersect(bin)).volume() < 0.001);
        const lifted = keep(bin.translate([0,0,1.5]));
        assert(keep(closed.intersect(lifted)).volume() > 0.1);
      }
      for (const angle of [0,1,2,4,8,15,30,60,90]) {
        const moving = keep(keep(swing.rotate([-angle,0,0])).translate([0,hingeY+0.1,hingeZ]));
        for (const bin of bins) {
          assert(keep(moving.intersect(bin)).volume() < 0.001, [window,base,angle].join(','));
        }
      }
    }
  } finally {
    temps.reverse().forEach(t=>t.delete());
  }
});

import {panel} from '../dist/bins/cases/panel.js';
test('one acrylic sheet, pocket depth and slicer pause track actual layer height',()=>{
  const cut=panel(clearLid);
  assert.equal(cut.pause,12);
  assert.equal(cut.defs.Seat_Z,0.6);
  assert.equal(cut.defs.Resume_Z,2.4);
  assert.match(cut.svg,/width="238mm" height="196mm"/);
  assert.match(panel({...clearLid,layer:0.32,sheet:2.5}).note,/0.38 mm.*sag/);
  assert.equal(panel({...clearLid,stack:true}).pause,42);
  assert.match(panel({...clearLid,stack:true}).note,/span 238 mm/);
  assert.doesNotMatch(panel({...clearLid,stack:true,holdBins:false}).note,/span 238 mm/);
  assert.equal(panel(rugged),null);
});

test('side clips count mirrored mounting positions and stow screws',()=>{
  assert.deepEqual(Array.from({length:10},(_,i)=>stacking({...rugged,clips:true,depth:i+1}).count),[0,2,4,4,4,6,8,8,8,10]);
  assert.equal(stacking({...rugged,clips:true,bottom:6}).screws,12);
});

import { defaultTool, toolShape, toolFit, checkTool } from '../dist/bins/tool-bin.js';

test('pocket clearance and finger space determine the minimum grid footprint', () => {
  assert.deepEqual([toolShape(defaultTool).cols,toolShape(defaultTool).rows],[3,1]);
  const turned=toolShape({...defaultTool,grips:true,turn:1});
  assert.deepEqual([turned.cols,turned.rows],[2,3]);
  assert.throws(()=>toolFit(defaultTool,2,1,4),/3 × 1/);
  assert.throws(()=>toolFit({...defaultTool,depth:15},3,1,3),/14 mm/);
  assert.throws(()=>checkTool({...defaultTool,shape:'trace',points:[[0,0],[1,1],[1,0],[0,1]]}),/crosses/);
  assert.throws(()=>checkTool({...defaultTool,shape:'trace',points:[[0,0],[1,'1'],[0,1]]}),/closed/);
  assert.throws(()=>checkTool({...defaultTool,clearance:NaN}),/dimensions/);
});

for (const shape of ['rectangle','capsule','ellipse','trace']) {
  test('closed Gridfinity tool pocket and grips · '+shape,async()=>{
    const tool = {...defaultTool,shape,grips:true};
    if(shape==='trace') tool.points=[[0,0],[1,0],[.8,.45],[1,1],[0,1]];
    const s={...bin,width:3,depth:2,lip:'reduced',style:'disabled',tool};
    const log=[],print=m=>log.push(m);
    const mesh=render(await createOpenSCAD({print,printErr:print}),source,s);
    const vertices=checkMesh(mesh);
    assert(!log.some(m=>/^ERROR:|^WARNING:/.test(m)));
    assert(vertices.some(([,,z])=>Math.abs(z-31.74)<.001));
    const top=(x,y)=>coverStart(mesh,x,y,6);
    assert(Math.abs(top(0,0)-15.99)<.001);
    assert(Math.abs(top(0,16)-19.99)<.001);
    assert(Math.abs(top(0,21)-27.99)<.001);
    if(shape==='rectangle'){
      assert(Math.abs(top(50.4,1)-15.99)<.001);
      assert(Math.abs(top(50.6,1)-27.99)<.001);
    }
    if(shape==='trace'){
      assert(Math.abs(top(45,0)-27.99)<.001);
      assert(Math.abs(top(-45,0)-15.99)<.001);
    }
  });
}

test('square tool finger notches rotate with the original outline', () => {
  const tool={...defaultTool,width:30,length:30,shape:'trace',points:[[0,0],[1,0],[0,1]],grips:true};
  const {grips}=toolShape(tool);
  assert.deepEqual(toolShape({...tool,turn:1}).grips,grips.map(([x,y])=>[-y,x]));
});
