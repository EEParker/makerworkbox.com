import { generator } from '../generator-worker.js';
import { measure, triangles } from '/measure.js';
function closed(bytes) {
  const edges = new Map();
  triangles(bytes, (a, b, c) => {
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const u = p.join(','),
        v = q.join(','),
        key = u < v ? u + ' ' + v : v + ' ' + u;
      const n = edges.get(key) || 0,
        sign = u < v ? 1 : -1;
      if (u === v || n === sign || n === 2) throw Error('Repair the STL mesh before importing.');
      edges.set(key, n === -sign ? 2 : sign);
    }
  });
  if ([...edges.values()].some((n) => n !== 2)) throw Error('Use a watertight binary STL.');
}
generator('case-insert', async ({ bytes, type, values, base }, run) => {
  if (type === 'stl') closed(bytes);
  else if (type !== 'svg') throw Error('Choose a binary STL or SVG.');
  const files = { ['/profile.' + type]: bytes };
  const shape = (type === 'stl' ? 'projection(cut=false) ' : '') + 'import("/profile.' + type + '");';
  const { lo, size } = measure(await run('linear_extrude(1) ' + shape, files));
  const { width, depth, bottom } = base,
    { span, clearance, floor, pocket } = values;
  if (
    ![width, depth, bottom, span, clearance, floor, pocket].every(Number.isFinite) ||
    width < 1 ||
    width > 12 ||
    depth < 1 ||
    depth > 12 ||
    bottom < 3 ||
    bottom > 30 ||
    span < 0 ||
    span > 500 ||
    clearance < 0 ||
    clearance > 4 ||
    floor < 1 ||
    floor > 20 ||
    pocket < 0.5 ||
    pocket > 200
  )
    throw Error('Check the pocket dimensions.');
  const scale = span ? span / size[0] : 1,
    x = width * 42 - 1,
    y = depth * 42 - 1,
    h = floor + pocket;
  const dims =
    size
      .slice(0, 2)
      .map((v) => +(v * scale).toFixed(3))
      .join(' × ') + ' mm';
  if (h > bottom * 7 - 6) throw Error('Reduce floor or pocket depth. Allow 6 mm for the base grid.');
  if (size[0] * scale + clearance * 2 > x - 8 || size[1] * scale + clearance * 2 > y - 8)
    throw Error('Profile is ' + dims + '. Reduce its width to leave a 4 mm border.');
  const blank =
    'linear_extrude(' +
    h +
    ') offset(r=4,$fn=64) square([' +
    (x - 8) +
    ',' +
    (y - 8) +
    '],center=true);';
  const center = lo.slice(0, 2).map((v, i) => -v - size[i] / 2);
  const mesh = await run(
    'difference(){' +
      blank +
      'translate([0,0,' +
      floor +
      '])linear_extrude(' +
      (pocket + 0.1) +
      ') offset(r=' +
      clearance +
      ',$fn=48)scale(' +
      scale +
      ')translate([' +
      center +
      '])' +
      shape +
      '}',
    files,
  );
  const report = measure(mesh),
    volume = (x * y - 64 + 16 * 32 * Math.sin(Math.PI / 32)) * h;
  if (!(volume - report.volume > 0.001 && Math.abs(report.size[2] - h) < 0.01))
    throw Error('No usable pocket. Check the file and units.');
  return {
    mesh,
    dims,
    original: size
      .slice(0, 2)
      .map((n) => +n.toFixed(3))
      .join(' × '),
    x,
    y,
    h,
  };
});
