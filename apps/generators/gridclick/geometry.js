import init from './manifold.js';

let modules;
export async function kernel(wasm) {
  if (!modules) {
    const [{ instance }, lib] = await Promise.all([WebAssembly.instantiate(wasm), init()]);
    lib.setup();
    modules = { rust: instance.exports, ...lib };
  }
  return modules;
}

export function planDrawer(r, s) {
  if (s.original_coupon)
    return {
      segments: [{ index: 0, cells: [1, 1], padding: [4, 4, 4, 4] }],
      edges: [[false, false, false, false]],
      drawer_border: null,
      warnings: [],
    };
  function axis(d, method) {
    const length = r.plan_axis(
      s.plate_size[d],
      s.bed_size[d] - (s.connector_intersection_puzzle ? 3.5 : 0),
      s.alignment[d],
      s.manual_border[d],
      s.edge_adjust[3 - d],
      s.edge_adjust[1 - d],
      s.separate_edge_padding,
      method,
      d ? s.y_row_count_first[0] : s.x_column_count_first,
      s.y_row_count_first[1],
    );
    if (!length) throw Error('Allow at least one 42 mm cell per axis and space for the joints.');
    return [...new Float64Array(r.memory.buffer, r.axis_data(), length)];
  }
  const [west, east, ...columns] = axis(0, s.x_segment_algorithm);
  const [south, north, ...even] = axis(1, 2),
    odd = axis(1, 3).slice(2);
  const drawer_border = [north, east, south, west],
    segments = [],
    edges = [];
  const seams = [],
    warnings = new Set();
  function thin(groups, pos, low, high) {
    return groups[pos] === 0 && (pos === 0 ? low : high) <= 3;
  }
  columns.forEach((nx, i) => {
    const group = i % 2 ? odd : even;
    const rows = nx ? group : group.filter(Boolean);
    rows.forEach((ny, j) => {
      const connections = [j + 1 < rows.length, i + 1 < columns.length, j > 0, i > 0];
      const padding = drawer_border.map((p, k) => (connections[k] ? 0 : p));
      if (!(nx || padding[1] + padding[3]) || !(ny || padding[0] + padding[2]))
        throw Error('Invalid split. Increase the usable bed size or change the first split.');
      // Preserve saved segment IDs when empty corner pieces are collapsed.
      const index = j + Math.ceil(i / 2) * even.length + Math.floor(i / 2) * odd.length;
      edges[index] = connections;
      // A socket can sever a thin border. Suppress both halves of the
      // same joint while retaining the split and the segment numbering.
      const stripX = (k) => thin(columns, k, west, east);
      const stripY = (k) => thin(rows, k, south, north);
      const omit = [
        stripY(j) || stripY(j + 1),
        stripX(i) || stripX(i + 1),
        stripY(j) || stripY(j - 1),
        stripX(i) || stripX(i - 1),
      ];
      seams[index] = connections.map((connected, k) => connected && !omit[k]);
      if (s.connector_intersection_puzzle && connections.some((c, k) => c && omit[k]))
        warnings.add('Borders 3 mm or thinner have a straight seam to keep the strips intact.');
      segments.push({ index, cells: [nx, ny], padding });
    });
  });
  return { segments, edges, seams, drawer_border, warnings: [...warnings] };
}

// Match GridFlock's column-major order, including uneven column splits.
export function origins(segments, edges) {
  const columns = [];
  for (const seg of segments) {
    if (!edges[seg.index][2]) columns.push([]);
    columns.at(-1).push(seg);
  }
  function axis(items, d) {
    const sizes = items.map((s) => 42 * s.cells[d] + s.padding[1 - d] + s.padding[3 - d]);
    let start = -(sizes.reduce((a, b) => a + b, 0) + 10 * (items.length - 1)) / 2;
    return sizes.map((size, i) => {
      const pos = start + items[i].padding[3 - d];
      start += size + 10;
      return pos;
    });
  }
  const xs = axis(
    columns.map((c) => c[0]),
    0,
  );
  const out = [];
  columns.forEach((col, i) =>
    axis(col, 1).forEach((y, j) => {
      const p = [xs[i], y];
      // Remove preview spacing to place the drawer's outside corners, even
      // when a rounded corner spans more than one border-only piece.
      p.center = [p[0] - 10 * (i - (columns.length - 1) / 2), y - 10 * (j - (col.length - 1) / 2)];
      out[col[j].index] = p;
    }),
  );
  return out;
}

// Build a mask from half-keys. East/west owns the two half-joints at
// a four-way crossing. A thin outside border cannot support a key.
function mask(s, seg, edges, lib, keep) {
  const { CrossSection: C } = lib;
  const [n, e, b, w] = edges;
  const [pn, pe, pb, pw] = seg.padding;
  const [x, y] = seg.cells.map((k) => k * 42);
  const rect = keep(
    new C([
      [-pw, -pb],
      [x + pe, -pb],
      [x + pe, y + pn],
      [-pw, y + pn],
    ]),
  );
  if (!s.connector_intersection_puzzle) return { section: rect };
  const delta = 0.15 + s.original_joint_adjustment;
  const key = [
    [-1.6, 0],
    [-1.6, -1.2],
    [0, -1.2],
    [2, -1.6],
    [2, 0],
  ];
  const whole = keep(
    new C([
      ...key,
      ...key
        .slice(1, -1)
        .reverse()
        .map(([a, b]) => [a, -b]),
    ]),
  );
  if (s.original_coupon) {
    const recess = keep(whole.offset(delta, 'Miter'));
    const keys = keep(
      keep(whole.translate([46, 21])).add(keep(keep(whole.rotate(90)).translate([21, 46]))),
    );
    const slots = keep(
      keep(recess.translate([-4, 21])).add(keep(keep(recess.rotate(90)).translate([21, -4]))),
    );
    return { section: keep(keep(rect.subtract(slots)).add(keys)), guard: keep(keys.add(slots)) };
  }
  const clip = keep(
    new C([
      [-10, -10],
      [10, -10],
      [10, Math.max(0, delta)],
      [-10, Math.max(0, delta)],
    ]),
  );
  const socket = keep(keep(whole.offset(delta, 'Miter')).intersect(clip)).toPolygons()[0];
  const add = [],
    cut = [];
  function joint(male, vertical, px, py, sign) {
    const pts = (male ? key : socket).map(([a, b]) =>
      vertical ? [px + sign * b, py + a] : [px + a, py + sign * b],
    );
    if ((vertical ? -sign : sign) < 0) pts.reverse();
    (male ? add : cut).push(pts);
  }
  for (let j = 0; j <= y; j += 42) {
    if ((j === 0 && !b && pb <= 3) || (j === y && !n && pn <= 3)) continue;
    for (const sign of [-1, 1]) {
      if ((j === 0 && b && sign === 1) || (j === y && n && sign === -1)) continue;
      if (e && y) joint(true, false, x, j, sign);
      if (w) joint(false, false, 0, j, sign);
    }
  }
  for (let i = 0; i <= x; i += 42) {
    if ((i === 0 && (w || pw <= 3)) || (i === x && (e || pe <= 3))) continue;
    for (const sign of [-1, 1]) {
      if (n && x) joint(true, true, i, y, sign);
      if (b) joint(false, true, i, 0, sign);
    }
  }
  let section = rect;
  if (cut.length) section = keep(section.subtract(keep(new C(cut))));
  if (add.length) section = keep(section.add(keep(new C(add))));
  const close = seg.padding.some((p) => p > 3 && p < 4);
  const guard = close && add.length + cut.length ? keep(new C([...add, ...cut])) : null;
  return { section, guard };
}

function output(solid, [dx, dy]) {
  const { vertProperties: v, triVerts: t } = solid.getMesh();
  if (!t.length) throw Error('Empty plate');
  const bytes = new Uint8Array(84 + (50 * t.length) / 3),
    view = new DataView(bytes.buffer);
  view.setUint32(80, t.length / 3, true);
  for (let i = 0, p = 96; i < t.length; i += 3, p += 50) {
    for (let j = 0; j < 3; j++) {
      const k = 3 * t[i + j],
        q = p + 12 * j;
      view.setFloat32(q, v[k] + dx, true);
      view.setFloat32(q + 4, v[k + 1] + dy, true);
      view.setFloat32(q + 8, v[k + 2], true);
    }
  }
  return bytes;
}

export function generate(lib, s, seg, edges, origin, measure) {
  const { rust: r, Mesh, Manifold: M } = lib;
  const allocated = [];
  function keep(obj) {
    allocated.push(obj);
    return obj;
  }
  function read() {
    const buf = r.memory.buffer;
    return keep(
      new M(
        new Mesh({
          numProp: 3,
          vertProperties: new Float32Array(buf, r.vertices(), 3 * r.vertex_count()),
          triVerts: new Uint32Array(buf, r.triangles(), 3 * r.triangle_count()),
        }),
      ),
    );
  }
  const [n, e] = edges;
  const [pn, pe, pb, pw] = seg.padding;
  const [nx, ny] = seg.cells;
  if (nx > 12 || ny > 12) throw Error('Choose a smaller first split that fits the bed.');
  const east = Number(e && s.connector_intersection_puzzle && !s.original_coupon);
  const north = Number(n && s.connector_intersection_puzzle && !s.original_coupon);
  const box = (x, y, u, v) => keep(keep(M.cube([u, v, 4])).translate([x, y, 0]));
  function plate() {
    if (s.original_coupon) {
      r.plate(1, 1, 7, 7, 7, 7);
      return read();
    }
    if (s.original_border_style === 'solid') {
      if (!nx || !ny) {
        // The original envelope extends each border 3 mm along its length.
        // At a corner the perpendicular strip can carry a half-key.
        const strips = [];
        if (pw) strips.push(box(-pw, -pb - 3, pw, ny * 42 + pn + pb + 6));
        if (pe) strips.push(box(nx * 42, -pb - 3, pe, ny * 42 + pn + pb + 6));
        if (pb) strips.push(box(-pw - 3, -pb, nx * 42 + pw + pe + 6, pb));
        if (pn) strips.push(box(-pw - 3, ny * 42, nx * 42 + pw + pe + 6, pn));
        return keep(M.union(strips));
      }
      r.plate(nx + east, ny + north, pn, pe, pb, pw);
      return read();
    }
    const pieces = [];
    if (nx && ny) {
      r.plate(nx + east, ny + north, 0, 0, 0, 0);
      pieces.push(read());
    }
    r.plate(1, 1, 0, 0, 0, 0);
    const cell = read(),
      cache = new Map();
    // Shorten only the straight portions. Scaling a whole cell would also
    // change its corner radius and the bin seating slopes.
    function sized(u, v) {
      const id = u + ',' + v;
      if (!cache.has(id)) {
        const quarters = [];
        for (const ix of [0, 1])
          for (const iy of [0, 1]) {
            const q = box(ix * (42 - u / 2), iy * (42 - v / 2), u / 2, v / 2);
            quarters.push(
              keep(keep(cell.intersect(q)).translate([ix * (u - 42), iy * (v - 42), 0])),
            );
          }
        cache.set(id, keep(M.union(quarters)));
      }
      return cache.get(id);
    }
    function entries(count, low, high, extend) {
      const spans = [];
      function border(start, width, isLow) {
        if (!width) return;
        const half = s.original_border_style === 'half';
        const step = half ? 21 : width / Math.ceil(width / 42);
        const num = half ? Math.floor(width / 21) : Math.ceil(width / 42);
        const rem = half ? width - num * 21 : 0;
        if (rem) spans.push([start + (isLow ? 0 : num * step), rem, true, true]);
        for (let i = 0; i < num; i++)
          spans.push([start + (isLow ? rem : 0) + step * i, step, true, false]);
      }
      border(-low, low, true);
      for (let i = 0; i < count + (count ? extend : 0); i++) spans.push([i * 42, 42, false, false]);
      border(count * 42, high, false);
      return spans;
    }
    const rows = entries(ny, pb, pn, north);
    for (const [x, u, bx, fx] of entries(nx, pw, pe, east))
      for (const [y, v, by, fy] of rows) {
        if (!bx && !by) continue;
        pieces.push(
          fx || fy || Math.min(u, v) < 8 ? box(x, y, u, v) : keep(sized(u, v).translate([x, y, 0])),
        );
      }
    return keep(M.union(pieces));
  }
  try {
    const cells = measure('Build plate and borders', plate);
    const outline = measure('Build perimeter', () => {
      const [cx, cy] = origin.center;
      const [width, height] = s.original_coupon
        ? [50, 50]
        : s.plate_size.map((size, d) => size + s.edge_adjust[1 - d] + s.edge_adjust[3 - d]);
      const rad = s.plate_corner_radius,
        h = s.original_chamfer;
      function envelope(bevel) {
        r.envelope(-width / 2 - cx, -height / 2 - cy, width / 2 - cx, height / 2 - cy, rad, bevel);
        return read();
      }
      const { section, guard } = mask(s, seg, edges, lib, keep);
      const prism = keep(keep(M.extrude(section, 6)).translate([0, 0, -1]));
      if (s.original_coupon && !h) return prism;
      let env = envelope(h);
      if (guard && (h || s.original_coupon)) {
        const shield = keep(M.extrude(keep(guard.offset(1.2, 'Round')), 4));
        env = keep(env.add(shield));
        if (!s.original_coupon) env = keep(env.intersect(envelope(0)));
      }
      return keep(env.intersect(prism));
    });
    const body = measure('Cut joints and chamfers', () => {
      const result = keep(cells.intersect(outline));
      if (result.status() !== 'NoError') throw Error('Invalid geometry');
      return result;
    });
    const parts = { body: measure('Read body', () => output(body, origin)) };
    // Slice while the indexed solid is live so switching to Stack reuses both meshes.
    parts.peel = measure('Slice peel', () =>
      output(keep(M.extrude(keep(body.slice(0.0001)), s.original_layer)), origin),
    );
    return parts;
  } finally {
    for (const obj of allocated.reverse()) obj.delete();
  }
}
