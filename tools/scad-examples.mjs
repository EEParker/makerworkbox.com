import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Give the instructional examples that lack customizer fields editable inputs.
// Match exact literals so an upstream edit cannot silently disconnect a control.
const fields = {
  assert: [['outer_count', 20, '4:1:24', 'ring(40, 20, 8)', 'ring(40, outer_count, 8)']],
  children: [['inner_count', 6, '3:1:10', 'radius = 15, count = 6', 'radius = 15, count = inner_count']],
  children_indexed: [['block_size', 5, '1:1:10', 'cube(5,', 'cube(block_size,']],
  CSG: [
    ['cube_size', 15, '10:1:20', 'cube(15,', 'cube(cube_size,'],
    ['radius', 10, '6:0.5:12', 'sphere(10)', 'sphere(radius)'],
  ],
  echo: [['input_value', 4, '0:1:20', 'f2(4);', 'f2(input_value);']],
  example006: [
    ['corner_radius', 10, '1:1:20', 'rounded_cube(100, 10,', 'rounded_cube(100, corner_radius,'],
  ],
  example009: [['twist_factor', 1, '0:0.1:2', 'twist = -fanrot', 'twist = -fanrot * twist_factor']],
  example020: [['spring_radius', 100, '70:5:150', 'spring();', 'spring(r1 = spring_radius);']],
  example021: [['slice_thickness', 0.5, '0.1:0.1:2', 'height = 0.5', 'height = slice_thickness']],
  functions: [['slope', 0.5, '0:0.05:1', '0.5 * x + 1', 'slope * x + 1']],
  hull: [['beam_width', 20, '10:1:30', 'cube([20,1,8]', 'cube([beam_width,1,8]']],
  LetterBlock: [
    ['letter_text', 'Y', '1', 'LetterBlock("Y");', 'LetterBlock(letter_text, block_size);'],
    ['block_size', 30, '10:1:80'],
  ],
  linear_extrude: [
    ['height_mm', 20, '5:1:50', 'height = 20', 'height = height_mm'],
    ['twist_angle', 90, '0:5:360', 'twist = 90', 'twist = twist_angle'],
  ],
  list_comprehensions: [['middle_sides', 6, '3:1:24', 'ngon(6, 8', 'ngon(middle_sides, 8']],
  logo: [['logo_size', 50, '10:1:120', 'Logo(50);', 'Logo(logo_size);']],
  polygon_areas: [
    [
      'polygon_radius',
      10,
      '1:0.5:10',
      /shapeWithArea\((\d+), 10\)/g,
      'shapeWithArea($1, polygon_radius)',
    ],
  ],
  recursion: [['number', 6, '0:1:12', '"6! = ", factorial(6)', 'number, "! = ", factorial(number)']],
  rotate_extrude: [['sweep_angle', 180, '10:5:360', 'angle=180', 'angle=sweep_angle']],
  surface_image: [['slice_height', 2, '1:0.5:6', 'height = 2 * a', 'height = slice_height * a']],
};

export function prepareExamples(dir) {
  const assets = readdirSync(dir);
  for (const [name, controls] of Object.entries(fields)) {
    const asset = assets.find((file) => file.replace(/-[\w-]{8}\.scad$/, '') === name);
    if (!asset) throw Error('Missing SCAD example: ' + name);
    const path = dir + '/' + asset;
    let code = readFileSync(path, 'utf8');
    const header = ['// Maker Workbox controls', '/* [Shape] */'];
    for (const [key, value, range, from, to] of controls) {
      header.push(key + ' = ' + JSON.stringify(value) + '; // [' + range + ']');
      if (!from) continue;
      const updated = code.replaceAll(from, to);
      if (updated === code) throw Error('Check control ' + key + ' in ' + name);
      code = updated;
    }
    writeFileSync(path, header.join('\n') + '\n\n' + code);
  }
}
