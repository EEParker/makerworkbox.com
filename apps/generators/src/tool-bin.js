// Tool outlines are in millimetres with the same top-left origin as the planner.
// A shared project contains dimensions and vertices only, never a file or SCAD text.
export const defaultTool = Object.freeze({
  shape: 'capsule',
  width: 100,
  length: 22,
  depth: 12,
  clearance: 0.5,
  turn: 0,
  grips: false,
});
export const maxVertices = 180;
const within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
const badPoint = (p) => !Array.isArray(p) || p.length !== 2 || p.some((v) => !within(v, 0, 1));
const cross = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x);
function crosses(a, b, c, d) {
  for (const k of [0, 1])
    if (Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]))
      return false;
  return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;
}
const checked = new WeakSet();
export function checkTrace(p) {
  if (!Array.isArray(p) || p.length < 3 || p.length > maxVertices || p.some(badPoint))
    throw Error('Use a closed outline with 3 to ' + maxVertices + ' points.');
  for (const k of [0, 1]) {
    const axis = p.map((pt) => pt[k]);
    if (Math.min(...axis) !== 0 || Math.max(...axis) !== 1) throw Error('Check the outline dimensions.');
  }
  let area = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if (a[0] === b[0] && a[1] === b[1]) throw Error('Remove duplicate points from the outline.');
    area += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < p.length; j++) {
      if (!i && j === p.length - 1) continue;
      if (crosses(a, b, p[j], p[(j + 1) % p.length]))
        throw Error('The outline crosses itself. Move or remove a point.');
    }
  }
  if (Math.abs(area) < 0.01) throw Error('Trace a wider area around the tool.');
}
export function checkTool(t) {
  if (
    !t ||
    !['rectangle', 'ellipse', 'capsule', 'trace'].includes(t.shape) ||
    !within(t.width, 1, 290) ||
    !within(t.length, 1, 290) ||
    !within(t.depth, 0.5, 133) ||
    !within(t.clearance, 0, 4) ||
    ![0, 1, 2, 3].includes(t.turn) ||
    typeof t.grips !== 'boolean' ||
    Object.keys(t).some((k) => !Object.hasOwn(defaultTool, k) && k !== 'points')
  )
    throw Error('Check the tool dimensions, depth and clearance.');
  if (t.shape === 'trace') {
    if (!checked.has(t.points)) {
      checkTrace(t.points);
      // Imported project points are immutable. Edits replace the array.
      t.points.forEach(Object.freeze);
      checked.add(Object.freeze(t.points));
    }
  } else if (t.points !== undefined) throw Error('Use a traced shape for custom points.');
  return t;
}
function outline(t) {
  const w = t.width / 2,
    h = t.length / 2;
  if (t.shape === 'trace') return t.points.map(([x, y]) => [(2 * x - 1) * w, (2 * y - 1) * h]);
  if (t.shape === 'rectangle')
    return [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ];
  if (t.shape === 'ellipse')
    return Array.from({ length: 96 }, (_, i) => [
      w * Math.cos((Math.PI * i) / 48),
      h * Math.sin((Math.PI * i) / 48),
    ]);
  const r = Math.min(w, h);
  if (w === h) return outline({ ...t, shape: 'ellipse' });
  const alongX = w > h;
  const half = Math.max(w, h) - r;
  return [1, -1].flatMap((sign) =>
    Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32 - 0.5) * Math.PI;
      const u = sign * (half + r * Math.cos(a)),
        v = sign * r * Math.sin(a);
      return alongX ? [u, v] : [-v, u];
    }),
  );
}
export function toolShape(t) {
  checkTool(t);
  const w = t.turn % 2 ? t.length : t.width,
    d = t.turn % 2 ? t.width : t.length;
  const rotate = ([x, y]) =>
    [
      [x, y],
      [-y, x],
      [-x, -y],
      [y, -x],
    ][t.turn];
  const source = outline(t);
  const points = source.map(rotate);
  const radius = 8;
  const grips = [];
  if (t.grips) {
    // Pick the two outside crossings of the center line even on a concave tool.
    const axis = t.width >= t.length ? 0 : 1;
    const hits = [];
    source.forEach((a, i) => {
      const b = source[(i + 1) % source.length];
      if (a[axis] > 0 === b[axis] > 0) return;
      const q = -a[axis] / (b[axis] - a[axis]);
      hits.push(a[1 - axis] + q * (b[1 - axis] - a[1 - axis]));
    });
    for (const v of [Math.min(...hits), Math.max(...hits)])
      grips.push(rotate(axis === 0 ? [0, v] : [v, 0]));
  }
  const extents = [w, d].map((span, k) =>
    Math.max(span / 2 + t.clearance, ...grips.map((p) => Math.abs(p[k]) + radius)),
  );
  const [cols, rows] = extents.map((e) => Math.ceil((2 * e + 8) / 42));
  return { points, grips, radius, cols, rows };
}
export function toolFit(t, width, depth, height) {
  const shape = toolShape(t);
  if (width < shape.cols || depth < shape.rows)
    throw Error('Use at least ' + shape.cols + ' × ' + shape.rows + ' cells for this tool.');
  if (t.depth > height * 7 - 7)
    throw Error('Use a pocket up to ' + (height * 7 - 7) + ' mm deep or increase the bin height.');
  return shape;
}

// Use the upstream solid option so the feet and stacking lip match ordinary bins.
// Only validated numeric data crosses into OpenSCAD, as -D parameters.
export function toolParameters(s) {
  const { points, grips, radius } = toolFit(s.tool, s.width, s.depth, s.height);
  const toCad = ([x, y]) => [+x.toFixed(5), +(-y).toFixed(5)];
  return {
    filled_in: 'enabled',
    label_style: 'disabled',
    fingerslide: 'none',
    mw_outline: points.map(toCad),
    mw_grips: grips.map(toCad),
    mw_radius: radius,
    mw_depth: s.tool.depth,
    mw_clearance: s.tool.clearance,
    mw_surface: s.height * 7 - 0.01,
  };
}
export function toolSource(source) {
  const call = source.lastIndexOf('\nset_environment(');
  if (call < 0) throw Error('The Gridfinity library is missing the bin entry point.');
  return (
    source.slice(0, call) +
    '\ndifference() {\n' +
    source.slice(call) +
    `
    translate([0,0,mw_surface-mw_depth])
        linear_extrude(height=mw_depth+5)
        offset(r=mw_clearance,$fn=32) polygon(points=mw_outline);
    for (p=mw_grips)
        translate([p.x,p.y,mw_surface-min(8,mw_depth)])
            cylinder(r=mw_radius,h=min(8,mw_depth)+5,$fn=48);
}
`
  );
}
