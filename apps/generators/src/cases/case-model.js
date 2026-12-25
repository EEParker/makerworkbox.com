import { panel, previewPanel } from './panel.js';
import { render } from '../model.js';

const lib = 'gridfinity-rebuilt-openscad/';
export const sources = [
  'rugged-box-library.scad',
  lib + 'standard.scad',
  lib + 'gridfinity-rebuilt-utility.scad',
  lib + 'gridfinity-rebuilt-baseplate.scad',
  'rugged-box-gridfinity.scad',
  'window.scad',
  'bin-feet.scad',
];
export const previewOnly = (part) => ['assembled_closed', 'assembled_open'].includes(part);
export const names = {
  bottom: 'Base',
  top: 'Lid',
  latch: 'Front latch',
  stacking_latch: 'Stacking clip',
  label: 'Nameplate',
  handle: 'Handle',
  assembled_closed: 'Closed case',
  assembled_open: 'Open case',
};
export const attribution =
  'Gridfinity Rugged Storage Box by smkent / bulbasaur0, adapted for Maker Workbox. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ · https://github.com/smkent/monoscad/tree/75d44f287daa04e555bb1436125bb62afc413a97/gridfinity/rugged-box';
// Match rb_stacking_latch_positions: mirror every second gap, counting the middle once.
export function stacking(s) {
  const gaps = new Set();
  if (s.clips)
    for (let i = 0; i <= s.depth / 2 - 1; i += 2) {
      gaps.add(i);
      gaps.add(s.depth - 2 - i);
    }
  const count = gaps.size * 2;
  // Each half adds a stow screw above 40 mm outer height.
  const base = s.bottom * 7 + 3 + (s.base === 'minimal' ? 0 : 2.4);
  const top = s.lid * 7 + 3 + 3.548;
  return { count, screws: count * (2 + Number(base > 40) + Number(top > 40)) };
}
export function parameters(s, part) {
  if (!Object.hasOwn(names, part)) throw Error('Choose a case part.');
  const base = { Part: part, $fa: 5, $fs: 0.5 };
  const { width: w, depth: d, bottom: b, lid: t } = s;
  if (
    ![w, d, b, t].every(Number.isInteger) ||
    w < 1 ||
    w > 12 ||
    d < 1 ||
    d > 12 ||
    b < 3 ||
    b > 30 ||
    t < 1 ||
    t > 10
  )
    throw Error('Choose 1–12 cells across, 1–12 deep, a 3–30 U base and a 1–10 U lid.');
  if (
    !['clip', 'draw'].includes(s.latch) ||
    !['minimal', 'thick', 'enabled', 'enabled_full'].includes(s.base) ||
    !['wedge', 'none', 'square', 'filament-1.75mm'].includes(s.seal) ||
    ![30, 40].includes(s.screw)
  )
    throw Error('Check the case options.');
  if (s.latch === 'draw' && b + t < 9)
    throw Error('Use a clip latch or increase total height to at least 9 U.');
  const label = s.label && w >= 3;
  if (label && !/^[\x20-\x7E]{0,60}$/.test(s.text))
    throw Error('Use up to 60 printable English characters.');
  if (!(s.size >= 3 && s.size <= 20)) throw Error('Choose a text size from 3 to 20 mm.');
  return {
    ...base,
    ...panel(s)?.defs,
    Width: w,
    Length: d,
    Bottom_Height: b,
    Top_Height: t,
    Gridfinity_Base_Style: s.base,
    Gridfinity_Stackable: s.stack,
    Hold_Bins: s.holdBins !== false,
    Lip_Seal_Type: s.seal,
    Reinforced_Corners: s.corners,
    Top_Grip: s.grip,
    Hinge_End_Stops: s.stops,
    Stacking_Latches: Boolean(s.clips && d >= 2),
    Latch_Type: s.latch,
    Third_Hinge: s.third && w >= 5,
    Handle: s.handle && w >= 4 && b >= 6,
    Label: label,
    Label_Text: label ? s.text.trim() : '',
    Label_Text_Size: s.size,
    Rib_Width: s.screw === 30 ? 4 : 6,
    Latch_Width: s.screw === 30 ? 22 : 28,
  };
}
// Some distinct OpenSCAD vertices round to the same position in binary STL.
// Remove only faces that have collapsed to a line before indexing the 3MF.
function clean(data) {
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  const same = (a, b) =>
    v.getFloat32(a, true) === v.getFloat32(b, true) &&
    v.getFloat32(a + 4, true) === v.getFloat32(b + 4, true) &&
    v.getFloat32(a + 8, true) === v.getFloat32(b + 8, true);
  let end = 84;
  for (let start = 84; start < data.length; start += 50) {
    const a = start + 12,
      b = a + 12,
      c = b + 12;
    if (same(a, b) || same(b, c) || same(a, c)) continue;
    if (end !== start) data.copyWithin(end, start, start + 50);
    end += 50;
  }
  v.setUint32(80, (end - 84) / 50, true);
  return end === data.length ? data : data.slice(0, end);
}
export function measure(data) {
  const v = new DataView(data.buffer, data.byteOffset, data.length),
    lo = [Infinity, Infinity, Infinity],
    hi = lo.map(() => -Infinity);
  for (let p = 96; p < data.length; p += 50)
    for (let j = 0; j < 9; j++) {
      const n = v.getFloat32(p + 4 * j, true),
        k = j % 3;
      lo[k] = Math.min(lo[k], n);
      hi[k] = Math.max(hi[k], n);
    }
  return hi.map((n, i) => +(n - lo[i]).toFixed(2));
}
export function generate(engine, files, font, s, part, log, insert) {
  const defs = parameters(s, part),
    fs = engine.FS;
  files = prepareCaseFiles({ ...files });
  if (previewOnly(part) && s.view) {
    const { angle, explode, hardware } = s.view;
    const lib = 'rugged-box-library.scad';
    const lift = explode ? Math.max(40, s.bottom * 7) : 0;
    const code = files[lib]
      .replace(
        'rotate([240, 0, 0])',
        'translate([0,0,' + lift + ']) rotate([' + (360 - angle) + ', 0, 0])',
      )
      .replace(
        /\$b_top_outer_height\s+\+ \$b_bottom_outer_height/,
        '$b_top_outer_height + ' + lift + ' + $b_bottom_outer_height',
      );
    files[lib] = hardware
      ? code
      : code.replace(
          /rbox_(?:stacking_latch|latch|handle)\(placement="box-preview[^"]*"\);/g,
          'union() {}',
        );
  }
  if (insert && previewOnly(part)) fs.writeFile('/insert.stl', insert);
  if (insert && previewOnly(part))
    files['rugged-box-library.scad'] = files['rugged-box-library.scad'].replace(
      '_box_label_placement(label=true)\n        rotate([0,0,180]) _box_label_assembly();',
      '_box_label_placement(label=true) rotate([0,0,180]) translate([-(_label_size()[0]-1)/2,-_label_size()[1]/2,0]) import("/insert.stl");',
    );
  fs.mkdir('/gridfinity-rebuilt-openscad');
  for (const name of sources) fs.writeFile('/' + name, files[name]);
  if (font) {
    fs.mkdir('/fonts');
    engine.ENV.FONTCONFIG_FILE = '/fonts.conf';
    fs.writeFile('/fonts.conf', '<fontconfig><dir>/fonts</dir><cachedir>/tmp</cachedir></fontconfig>');
    fs.writeFile('/fonts/condensed.ttf', font);
  }
  const src = caseSource(files, s).replace(
    '        gridfinity_box_part()',
    '        rbox_for_bottom() echo("FEATURES", _label_enabled(), _handle_enabled(), _label_size());\n        gridfinity_box_part()',
  );
  const mesh = clean(render(engine, src, defs, (x) => x));
  if (log.some((l) => /^ERROR:|Can't get font|Status:\s+(?!NoError)\w+/.test(l)))
    throw Error('Case geometry failed. Check the selected options.');
  const dims = measure(mesh);
  const feature = log.join('\n').match(/"FEATURES", (true|false), (true|false), \[([\d.]+), ([\d.]+)\]/);
  if (defs.Label && feature?.[1] !== 'true')
    throw Error('The nameplate needs more space. Widen the case or turn off the nameplate.');
  if (defs.Handle && feature?.[2] !== 'true')
    throw Error('Increase the base height or turn off the handle.');
  if (part === 'label' && (dims[0] > Number(feature[3]) + 0.01 || dims[1] > Number(feature[4]) + 0.01))
    throw Error('The lettering extends past the nameplate. Reduce the text size or shorten the name.');
  const hardware = log.join('\n').match(/Box total screws needed: ([^"]+)/)?.[1];
  mesh.fill(0, 0, 80);
  mesh.set(
    new TextEncoder().encode('smkent / Maker Workbox CC BY-SA 4.0 https://makerworkbox.com/#about'),
  );
  return {
    mesh,
    dims,
    hardware,
    nameplate: defs.Label ? { width: Number(feature[3]) - 1, height: Number(feature[4]) } : null,
    sheet: s.window ? previewPanel(log, part, s, defs) : undefined,
  };
}

// Exact contact at these seams can leave coincident edges after float32 STL
// conversion. Overlap the mating solids by 1 µm in both the worker and editor.
export function prepareCaseFiles(files) {
  const lib = 'rugged-box-library.scad';
  files[lib] = files[lib]
    .replace(
      /_box_label_placement\(label=true\)\s+_box_label_assembly\(\);/,
      '_box_label_placement(label=true)\n        rotate([0,0,180]) _box_label_assembly();',
    )
    .replace('translate([0, 0, -delta])', 'translate([0, 0, -delta - 0.001])');
  const main = 'rugged-box-gridfinity.scad';
  files[main] = files[main].replace(
    /mirror\(\[0, 0, 1\]\)\s+gridfinity_bottom_base\(/,
    'translate([0, 0, 0.001]) mirror([0, 0, 1]) gridfinity_bottom_base(',
  );
  // At 1 U the stock deck meets the reinforced corners along zero-width
  // seams. Overlap the shell by 0.1 mm without moving either mating surface.
  files[main] = files[main].replace(
    'rbox_interior_base(height=stackable_plate_offset);',
    'if (Top_Height == 1) translate([0,0,Wall_Thickness-0.1]) ' +
      'gridfinity_rectangle(adjust=0.2,height=stackable_plate_offset+0.1); ' +
      'else rbox_interior_base(height=stackable_plate_offset);',
  );
  return files;
}

export function caseSource(files, s) {
  const scad = files['rugged-box-gridfinity.scad'].replace(
    /^(Width|Length) = (\d+); \/\/ \[1:1:10\]/gm,
    '$1 = $2; // [1:1:12]',
  );
  const body = s.window
    ? scad.replace('            custom_top();', '            window_lid();') + '\n' + files['window.scad']
    : scad.replace('            custom_top_interior_grid();',
        '            custom_top_interior_grid();\n            if (Gridfinity_Stackable && Hold_Bins) bin_feet();');
  return body + '\n' + files['bin-feet.scad'];
}
