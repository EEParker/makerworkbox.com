import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

const archive = name => unzipSync(readFileSync('dist/' + name));
test('source and license downloads accompany the generated artifacts', () => {
  const source = archive('bins/sources/workshop.zip');
  for (const file of ['LICENSE','build.mjs','rust/Cargo.toml','rust/src/lib.rs','scad/seat.scad',
    'notices/NOTICE.txt','notices/OpenSCAD-COPYING.txt','notices/LGPL-3.0.txt',
    'notices/Planner-MIT.txt','notices/Cullenect-MIT.txt','tools/profiles.mjs'])
    assert.ok(source[file]?.length, file);
  assert.ok(source['tools/engine.mjs']);
  assert.ok(!source['vendor/scadlite/openscad.js']);
  const pins = JSON.parse(strFromU8(source['tools/source-pins.json']));
  assert.ok(readFileSync('dist/bins/sources/index.html', 'utf8').includes(pins.SCADLite.replace('/scadlite/', '/scadlite/archive/')));
  const models = archive('gridclick/model.zip');
  for (const name of ['LICENSE','gridfinity-rebuilt-openscad/LICENSE','Workshop-NOTICE.txt'])
    assert.ok(models[name]?.length, name);
  assert.match(strFromU8(models['stackable-profile.scad']), /module workshop_seat/);
  for (const files of [source, models]) {
    for (const [path,bytes] of Object.entries(files)) {
      assert.doesNotMatch(path, /\.(stl|3mf|wasm)$|printers\.json$/i);
      assert.doesNotMatch(strFromU8(bytes), /reference-cell\.stl|include_bytes!|\.lan\.|https?:\/\/[^/]+\.local\//i, path);
    }
  }
});
test('support selection keeps the body preset and H3C tower clear of the split area', () => {
  const profiles = JSON.parse(readFileSync('dist/gridclick/printers.json'));
  const { printers } = JSON.parse(readFileSync('dist/gridclick/settings.json'));
  for (const [id,pairs] of Object.entries(profiles)) {
    for (const [pair,settings] of Object.entries(pairs)) {
      const [body,peel] = pair.split('-');
      assert.equal(settings.filament_settings_id[0], pairs[body+'-Support'].filament_settings_id[0]);
      assert.equal(settings.filament_is_support[1], peel==='Support'?'1':'0');
      if (id === 'h3c') assert.ok(Number(settings.wipe_tower_y[0]) > printers[id].bed_size[1]+5);
    }
  }
});
test('generated calibration pieces use installed presets and retain separate peel layers', () => {
  for (const name of ['one-cell-test','joint-samples']) {
    const zip = archive('gridclick/gridclick-'+name+'.3mf');
    const profile = JSON.parse(strFromU8(zip['Metadata/project_settings.config']));
    assert.equal(profile.filament_settings_id.length, 2);
    assert.ok(!('machine_start_gcode' in profile));
    assert.ok(!('filament_start_gcode' in profile));
    assert.equal(strFromU8(zip['3D/3dmodel.model']).match(/<mesh>/g).length, name==='one-cell-test'?2:1);
  }
});
