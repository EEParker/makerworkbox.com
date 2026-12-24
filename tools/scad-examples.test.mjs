import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { compile, Engine } from '../apps/cad/dist/engine/engine.js';

const original = 'apps/cad/dist/app/assets/';
const engine = new Engine(await compile());
const examples = [];
for (const file of readdirSync(original)) {
  if (file.endsWith('.ttf')) engine.addFont(readFileSync(original + file));
  if (!/\.(scad|png|dxf)$/.test(file)) continue;
  const path = '/' + file.replace(/-[\w-]{8}\./, '.');
  engine.files.set(path, readFileSync(original + file));
  if (file.endsWith('.scad')) examples.push({ file, path });
}
for (const { file, path } of examples)
  test('SCAD template ' + path, () => {
    const source = engine.files.get(path);
    const build = readFileSync('dist/cad/assets/' + file);
    const render = () => engine.request({ op: 'render', path }).json;
    const baseline = render();
    try {
      engine.files.set(path, build);
      const { parameters } = engine.request({ op: 'analyze', path }).json;
      assert.ok(parameters.length > 0, 'Missing controls for ' + path);
      const updated = render();
      assert.equal(updated.ok, baseline.ok);
      assert.deepEqual(updated.summary, baseline.summary);
      assert.deepEqual(
        updated.log.filter((line) => line.kind === 'echo').map((line) => line.text),
        baseline.log.filter((line) => line.kind === 'echo').map((line) => line.text),
      );
      assert.ok(updated.ok, JSON.stringify(updated.log).slice(0, 240));
    } finally {
      engine.files.set(path, source);
    }
  });
