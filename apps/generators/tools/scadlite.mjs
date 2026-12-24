import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { render } from '../dist/bins/model.js';
import { make3mf } from '../dist/bins/three-mf.js';

import { profiles, storehouse } from '../dist/bins/storehouse.js';
const bin = {
  width: 2,
  depth: 1,
  height: 4,
  columns: 1,
  rows: 1,
  style: 'cullenect',
  units: 1,
  wall: 'back',
  position: 'center',
  lip: 'normal',
};
const cases = {
  storehouse: {
    ...profiles.tall,
    profile: 'tall',
    width: 4,
    depth: 2,
    columns: 4,
    rows: 2,
    ledge: 9,
    wall: 1.2,
  },
  default: bin,
  parts: {
    ...bin,
    width: 3,
    depth: 2,
    columns: 3,
    rows: 2,
    position: 'right',
    magnets: true,
    screws: true,
  },
  large: {
    ...bin,
    width: 4,
    depth: 3,
    height: 6,
    columns: 2,
    rows: 2,
    scoop: true,
    lip: 'reduced',
    units: 3,
  },
  stress: {
    ...bin,
    width: 8,
    depth: 8,
    height: 20,
    columns: 8,
    rows: 8,
    magnets: true,
    screws: true,
    scoop: true,
  },
};
const name = process.argv[2];
if (name) {
  const logs = [],
    print = (line) => logs.push(line);
  const start = performance.now();
  const { default: create } = await import('../dist/bins/lib/scadlite-v1/runtime.js');
  const source = readFileSync(
    name === 'storehouse' ? 'dist/bins/storehouse.scad' : 'dist/bins/lib/bin.scad',
  );
  const engine = await create({ print, printErr: print });
  const ready = performance.now();
  const mesh = render(engine, source, cases[name], name === 'storehouse' ? storehouse : undefined);
  const rendered = performance.now();
  const project = make3mf(mesh);
  const end = performance.now();
  assert(!logs.some((l) => /^ERROR:|Status:\s+(?!NoError)\w+/.test(l)), logs.slice(-10).join('\n'));
  assert(unzipSync(project)['3D/3dmodel.model'].length);
  console.log(
    JSON.stringify({
      name,
      setupMs: ready - start,
      geometryMs: rendered - ready,
      packagingMs: end - rendered,
      totalMs: end - start,
      projectBytes: project.length,
    }),
  );
} else {
  const results = Object.keys(cases).map((key) => {
    const run = spawnSync(process.execPath, [process.argv[1], key], {
      encoding: 'utf8',
      timeout: 90000,
    });
    assert.equal(run.status, 0, run.stderr || String(run.error));
    return JSON.parse(run.stdout);
  });
  console.table(results);
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/bins.json', JSON.stringify(results, null, 2));
}
