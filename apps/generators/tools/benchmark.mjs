import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { unzipSync, zipSync } from 'fflate';
import { origins } from '../dist/gridclick/geometry.js';
import { renderer, validate } from '../dist/gridclick/render.js';
import { project } from '../dist/gridclick/project.js';

const out = 'artifacts/';
const mode = process.argv[2];
const engines = ['rust', 'scad', 'original'];
const file = (name) => fs.readFileSync('dist/gridclick/' + name);
const read = (name) => JSON.parse(file(name + '.json'));
const schema = read('settings');
const settings = validate(
  'export',
  { ...schema.defaults, original_part: 'stack', original_copies: 5 },
  schema,
);
fs.mkdirSync(out, { recursive: true });

// At each grid crossing, probe the exterior surface on both sides of
// the seam centerline. Use non-round offsets to avoid rays on triangle edges.
function inspect({ bytes, segment, material }, origin, cells) {
  const probes = [];
  for (const z of material === 'body' ? [0.0317, 1.913, 3.947] : [0.0731]) {
    for (const axis of [0, 1])
      for (let j = 0; j <= cells[axis]; j++)
        for (const delta of [-1.431, -0.317, 0.317, 1.431])
          probes.push({
            axis,
            z,
            line: origin[axis] + 42 * j + delta,
            min: Infinity,
            max: -Infinity,
          });
  }
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map(() => -Infinity);
  let volume = 0;
  for (let i = 96; i < bytes.length; i += 50) {
    const p = [];
    for (let j = 0; j < 9; j++) {
      const v = d.getFloat32(i + 4 * j, true);
      lo[j % 3] = Math.min(v, lo[j % 3]);
      hi[j % 3] = Math.max(v, hi[j % 3]);
      p.push(v);
    }
    const [a, b, c, x, y, z, u, v, w] = p;
    const low = Math.min(c, z, w),
      high = Math.max(c, z, w);
    if (low !== high)
      for (const ray of probes) {
        if (ray.z < low || ray.z >= high) continue;
        const k = ray.axis,
          other = 1 - k;
        if (
          ray.line < Math.min(p[k], p[3 + k], p[6 + k]) ||
          ray.line >= Math.max(p[k], p[3 + k], p[6 + k])
        )
          continue;
        const hits = [];
        for (let l = 0; l < 9; l += 3) {
          const m = (l + 3) % 9;
          if (p[l + 2] > ray.z === p[m + 2] > ray.z) continue;
          const t = (ray.z - p[l + 2]) / (p[m + 2] - p[l + 2]);
          hits.push([
            p[l + k] + t * (p[m + k] - p[l + k]),
            p[l + other] + t * (p[m + other] - p[l + other]),
          ]);
        }
        const [left, right] = hits;
        if (left[0] > ray.line === right[0] > ray.line) continue;
        const cross =
          left[1] + ((ray.line - left[0]) * (right[1] - left[1])) / (right[0] - left[0]);
        ray.min = Math.min(ray.min, cross);
        ray.max = Math.max(ray.max, cross);
      }
    volume += (a * (y * w - z * v) + b * (z * u - x * w) + c * (x * v - y * u)) / 6;
  }
  return {
    segment,
    material,
    lo,
    hi,
    volume,
    surface: probes.flatMap((p) => [p.min, p.max]).map((v) => (Number.isFinite(v) ? v : null)),
  };
}
if (mode && mode !== 'compare') {
  assert(engines.includes(mode));
  const start = performance.now();
  let archive = () => assert.fail('Dedicated generator requested SCAD files');
  if (mode === 'scad') archive = file('model.zip');
  if (mode === 'original') {
    const files = unzipSync(file('model.zip'));
    files['stackable-profile.scad'] = Buffer.concat([fs.readFileSync('scad/stackable-profile.scad'), Buffer.from('\n'), fs.readFileSync('scad/seat.scad')]);
    archive = zipSync(files);
  }
  const wasm = mode === 'rust' ? file('gridclick.wasm') : null;
  const render = renderer(archive, schema, () => wasm);
  const profiles = read('printers');
  const progress = (msg) => console.log(mode, msg, Math.round(performance.now()));
  const state = await render(settings, progress, mode === 'rust' ? 'rust' : 'scad');
  assert.equal(state.stats.engine, mode === 'rust' ? 'Rust + Manifold' : 'OpenSCAD');
  assert.equal(state.selected, 4);
  const t = performance.now();
  const blob = project(state, settings, schema.printers, profiles, progress);
  const packagingMs = performance.now() - t;
  const totalMs = performance.now() - start;
  const positions = origins(state.segments, state.edges);
  const report = {
    mode,
    settings,
    ...state.stats,
    totalMs,
    packagingMs,
    projectBytes: blob.size,
    maxRssKiB: process.resourceUsage().maxRSS,
    geometry: state.models.map((m) =>
      inspect(m, positions[m.segment], state.segments.find((s) => s.index === m.segment).cells),
    ),
  };
  fs.writeFileSync(out + mode + '.json', JSON.stringify(report, null, 2));
  fs.writeFileSync(out + mode + '.3mf', new Uint8Array(await blob.arrayBuffer()));
  console.log(mode, report.generationMs, report.packagingMs, report.maxRssKiB);
} else {
  if (mode !== 'compare')
    for (const name of engines) {
      const result = spawnSync(process.execPath, [process.argv[1], name], {
        stdio: 'inherit',
        timeout: 240000,
      });
      assert.equal(result.status, 0);
    }
  const reports = engines.map((name) => JSON.parse(fs.readFileSync(out + name + '.json')));
  for (const report of reports.slice(0, -1)) {
    assert.deepEqual(report.settings, reports.at(-1).settings);
    assert.equal(report.geometry.length, 8);
    report.geometry.forEach((g, i) => {
      const r = reports.at(-1).geometry[i];
      assert.equal(g.segment, r.segment);
      assert.equal(g.material, r.material);
      assert(Math.abs(g.volume / r.volume - 1) < 0.0005, 'Volume mismatch ' + i);
      assert.equal(g.surface.length, r.surface.length);
      g.surface.forEach((v, j) => {
        const expected = r.surface[j];
        assert(
          v === expected || (v !== null && expected !== null && Math.abs(v - expected) < 0.002),
          report.mode + ' surface ' + i + ' probe ' + j + ' ' + v + ' vs ' + expected,
        );
      });
      for (const bound of ['lo', 'hi'])
        g[bound].forEach((x, k) =>
          assert(Math.abs(x - r[bound][k]) < 0.0002, JSON.stringify({ g, r })),
        );
    });
  }
  if (!mode) {
    const result = spawnSync(process.execPath, ['tools/scadlite.mjs'], {
      stdio: 'inherit',
      timeout: 120000,
    });
    assert.equal(result.status, 0);
  }
  const bins = JSON.parse(fs.readFileSync(out + 'bins.json'));
  assert(
    bins.length && [...bins, ...reports].every((r) => Number.isFinite(r.totalMs) && r.totalMs > 0),
    'Missing timings. Run npm run benchmark to refresh results.',
  );
  const budgetMs = 10000;
  const routes = [
    {
      generator: 'Storehouse',
      scadliteMs: bins.find((b) => b.name === 'storehouse').totalMs,
      defaultEngine: 'SCADLite',
    },
    { generator: 'GridClick', scadliteMs: reports[1].totalMs, defaultEngine: 'dedicated' },
    {
      generator: 'Bins',
      scadliteMs: Math.max(...bins.filter((b) => b.name !== 'storehouse').map((b) => b.totalMs)),
      defaultEngine: 'SCADLite',
    },
  ].map((row) => ({ ...row, recommended: row.scadliteMs > budgetMs ? 'dedicated' : 'SCADLite' }));
  console.table(routes);
  fs.writeFileSync(out + 'routing.json', JSON.stringify({ budgetMs, routes }, null, 2));
  console.table(
    reports.map(({ mode, totalMs, generationMs, packagingMs, maxRssKiB, projectBytes }) => ({
      mode,
      totalMs,
      generationMs,
      packagingMs,
      maxRssKiB,
      projectBytes,
    })),
  );
}
