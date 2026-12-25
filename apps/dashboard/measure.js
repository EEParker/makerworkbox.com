// Binary STL coordinates are millimeters. Use geometric normals, as many writers leave normals zero.
export function triangles(bytes, visit) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 134 || 84 + 50 * view.getUint32(80, true) !== bytes.length)
    throw Error('Expected a binary STL mesh.');
  const point = (p) => [0, 4, 8].map((i) => view.getFloat32(p + i, true));
  for (let p = 96; p < bytes.length; p += 50) visit(point(p), point(p + 12), point(p + 24));
}
function normal(a, b, c) {
  const [x, y, z] = b.map((v, i) => v - a[i]),
    [u, v, w] = c.map((n, i) => n - a[i]);
  return [y * w - z * v, z * u - x * w, x * v - y * u];
}
export function measure(bytes) {
  let volume = 0,
    area = 0,
    overhang = 0,
    thin = Infinity;
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map(() => -Infinity);
  triangles(bytes, (...pts) => {
    for (const p of pts)
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], p[i]);
        hi[i] = Math.max(hi[i], p[i]);
      }
  });
  const size = hi.map((v, i) => v - lo[i]);
  if (!size.every((v) => Number.isFinite(v) && v > 0)) throw Error('Check the model dimensions.');
  // Intersect horizontal sections with two sets of parallel rays. Sample material spans only.
  const slices = Array.from({ length: 9 }, (_, i) => ({
    z: lo[2] + (size[2] * (i + 0.531)) / 9,
    rays: [[], []],
  }));
  triangles(bytes, (a, b, c) => {
    const [x, y, z] = normal(a, b, c),
      mag = Math.hypot(x, y, z);
    area += mag / 2;
    volume += x * a[0] + y * a[1] + z * a[2];
    if (z < -mag * Math.SQRT1_2 && Math.max(a[2], b[2], c[2]) > lo[2] + 0.001) overhang += mag / 2;
    const low = Math.min(a[2], b[2], c[2]),
      high = Math.max(a[2], b[2], c[2]);
    for (const cut of slices) {
      if (cut.z < low || cut.z >= high) continue;
      const pts = [];
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ])
        if (u[2] > cut.z !== v[2] > cut.z) {
          const t = (cut.z - u[2]) / (v[2] - u[2]);
          pts.push([u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1])]);
        }
      for (let i = 0; i < 2; i++) {
        const [u, v] = pts[0][i] < pts[1][i] ? pts : [pts[1], pts[0]],
          step = size[i] / 31;
        for (let k = Math.max(0, Math.ceil((u[i] - lo[i]) / step - 0.47)); k < 31; k++) {
          const d = lo[i] + step * (k + 0.47);
          if (d >= v[i]) break;
          (cut.rays[i][k] ??= []).push(u[1 - i] + ((v[1 - i] - u[1 - i]) * (d - u[i])) / (v[i] - u[i]));
        }
      }
    }
  });
  for (const cut of slices)
    for (const axis of cut.rays)
      for (const hits of axis) {
        if (!hits || hits.length % 2) continue;
        hits.sort((a, b) => a - b);
        for (let j = 1; j < hits.length; j += 2) {
          const span = hits[j] - hits[j - 1];
          if (span > 0.01) thin = Math.min(thin, span);
        }
      }
  return { lo, size, volume: Math.abs(volume) / 6, area, overhang, thin };
}
export function estimate({ volume, area }, { density, infill, price, flow, shell }) {
  const plastic = volume - (1 - infill / 100) * Math.max(0, volume - area * shell);
  const grams = (plastic * density) / 1000;
  return { grams, cost: (grams * price) / 1000, minutes: plastic / flow / 60 };
}
// Orthographic outlines. Keep the shared edges where the facing direction changes.
export function drawing(bytes, { lo, size }, axis = 2) {
  const i = axis === 0 ? 1 : 0,
    j = axis === 2 ? 1 : 2,
    w = size[i],
    h = size[j],
    edges = new Map();
  const round = (v) => +v.toFixed(4);
  triangles(bytes, (a, b, c) => {
    if (normal(a, b, c)[axis] * (axis === 1 ? -1 : 1) <= 0) return;
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const u = p.join(','),
        v = q.join(','),
        key = u < v ? u + ' ' + v : v + ' ' + u;
      if (!edges.delete(key))
        edges.set(key, [
          round(p[i] - lo[i]),
          round(p[j] - lo[j]),
          round(q[i] - lo[i]),
          round(q[j] - lo[j]),
        ]);
    }
  });
  let path = '',
    dxf = '0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';
  function line([x, y, u, v], layer) {
    dxf += '0\nLINE\n8\n' + layer + '\n10\n' + x + '\n20\n' + y + '\n11\n' + u + '\n21\n' + v + '\n';
    return 'M' + x + ' ' + round(h - y) + 'L' + u + ' ' + round(h - v);
  }
  const seen = new Set();
  for (const edge of edges.values()) {
    const a = edge.slice(0, 2).join(','),
      b = edge.slice(2).join(','),
      key = a < b ? a + ' ' + b : b + ' ' + a;
    if (a !== b && !seen.has(key)) path += line(edge, 'OUTLINE');
    seen.add(key);
  }
  const ticks = [
    [0, -5, w, -5],
    [0, -2, 0, -8],
    [w, -2, w, -8],
    [-5, 0, -5, h],
    [-2, 0, -8, 0],
    [-2, h, -8, h],
  ]
    .map((e) => line(e, 'DIMENSIONS'))
    .join('');
  let labels = '';
  for (const [x, y, n] of [
    [w / 2, -12, w],
    [-10, h / 2, h],
  ]) {
    const text = round(n) + ' mm';
    labels += '<text x="' + x + '" y="' + (h - y) + '">' + text + '</text>';
    dxf += '0\nTEXT\n8\nDIMENSIONS\n10\n' + (x - 7) + '\n20\n' + y + '\n40\n3\n1\n' + text + '\n';
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    (w + 36) +
    'mm" height="' +
    (h + 24) +
    'mm" viewBox="-26 -6 ' +
    (w + 36) +
    ' ' +
    (h + 24) +
    '"><g fill="none" stroke="#173836" stroke-width=".2"><path d="' +
    path +
    '"/><path stroke="#33847b" d="' +
    ticks +
    '"/></g><g font-family="sans-serif" font-size="3" text-anchor="middle">' +
    labels +
    '</g></svg>';
  return { svg, dxf: dxf + '0\nENDSEC\n0\nEOF\n' };
}
