// Corners run clockwise from the upper left. Unit square to photo pixels.
export function projection(corners) {
  const [[a, b], [c, d], [e, f], [g, h]] = corners;
  for (let i = 0; i < 4; i++) {
    const [x, y] = corners[i],
      [u, v] = corners[(i + 1) % 4],
      [l, m] = corners[(i + 2) % 4];
    if ((u - x) * (m - y) - (v - y) * (l - x) < 400 || Math.hypot(u - x, v - y) < 20)
      throw Error('Choose four corners clockwise, starting at the top left. Use a larger area.');
  }
  const dx = c - e,
    dy = d - f,
    ex = g - e,
    ey = h - f,
    sx = a - c + e - g,
    sy = b - d + f - h;
  const det = dx * ey - dy * ex;
  const p = (sx * ey - sy * ex) / det,
    q = (dx * sy - dy * sx) / det;
  return (u, v) => {
    const w = 1 + p * u + q * v;
    return [
      (a + (c - a + p * c) * u + (g - a + q * g) * v) / w,
      (b + (d - b + p * d) * u + (h - b + q * h) * v) / w,
    ];
  };
}

export function flatten(image, corners, mmX, mmY) {
  if (![mmX, mmY].every((n) => n >= 10 && n <= 2000) || Math.max(mmX / mmY, mmY / mmX) > 12)
    throw Error(
      'Use a reference rectangle between 10 and 2,000 mm per side with a similar width and height.',
    );
  const map = projection(corners);
  const scale = 1100 / Math.max(mmX, mmY);
  const w = Math.round(mmX * scale),
    h = Math.round(mmY * scale);
  const result = new ImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [px, py] = map((x + 0.5) / w, (y + 0.5) / h);
      const src =
        (Math.min(image.height - 1, Math.floor(py)) * image.width +
          Math.min(image.width - 1, Math.floor(px))) *
        4;
      const dest = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) result.data[dest + k] = image.data[src + k];
    }
  return result;
}

// Locate isolated square rings on the printed sheet. Ambiguous results require manual placement.
export function targets({ data, width: w, height: h }) {
  const size = Math.max(w, h),
    seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  const found = [[], [], [], []];
  for (let i = 0; i < w * h; i++)
    seen[i] = data[4 * i] + data[4 * i + 1] + data[4 * i + 2] < 330 ? 1 : 0;
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    let a = w,
      b = h,
      c = 0,
      d = 0,
      n = 1;
    queue[0] = i;
    seen[i] = 0;
    for (let j = 0; j < n; j++) {
      const k = queue[j],
        x = k % w,
        y = (k - x) / w;
      a = Math.min(a, x);
      b = Math.min(b, y);
      c = Math.max(c, x);
      d = Math.max(d, y);
      for (const next of [k - 1, k + 1, k - w, k + w])
        if (seen[next] && Math.abs((next % w) - x) <= 1) {
          seen[next] = 0;
          queue[n++] = next;
        }
    }
    const dx = c - a + 1,
      dy = d - b + 1,
      r = n / (dx * dy);
    if (dx < size * 0.012 || dx > size * 0.055 || dy < dx * 0.62 || dy > dx * 1.6 || r < 0.4 || r > 0.88)
      continue;
    const x = (a + c + 1) / 2,
      y = (b + d + 1) / 2;
    if (Math.abs(x / w - 0.5) < 0.17 || Math.abs(y / h - 0.5) < 0.14) continue;
    let white = 0;
    for (let j = 0; j < 16; j++) {
      const theta = (Math.PI * j) / 8;
      const idx =
        4 *
        (Math.floor(y + dy * 0.17 * Math.sin(theta)) * w + Math.floor(x + dx * 0.17 * Math.cos(theta)));
      if (data[idx] + data[idx + 1] + data[idx + 2] > 390) white++;
    }
    if (white >= 12) found[y < h / 2 ? (x < w / 2 ? 0 : 1) : x < w / 2 ? 3 : 2].push([x, y]);
  }
  if (found.some((q) => q.length !== 1)) return [];
  const points = found.flat();
  const side = (i) => Math.hypot(...points[i].map((v, k) => v - points[(i + 1) % 4][k]));
  const ratio = (side(0) + side(2)) / (side(1) + side(3));
  return ratio > 1.12 && ratio < 1.95 ? points : [];
}

export function dimensions(points, width, height) {
  const a = points.map((p) => p[0]),
    b = points.map((p) => p[1]);
  const x = Math.min(...a),
    y = Math.min(...b),
    dx = Math.max(...a) - x,
    dy = Math.max(...b) - y;
  if (points.length < 3 || !(dx > 0 && dy > 0))
    throw Error('Mark at least three points around the tool.');
  const round = (n) => +n.toFixed(5);
  return {
    width: +(dx * width).toFixed(2),
    length: +(dy * height).toFixed(2),
    points: points.map(([u, v]) => [round((u - x) / dx), round((v - y) / dy)]),
  };
}

// Test bounding rectangles parallel to the convex hull in millimetres. Keep the
// equivalent orientation nearest to the photo so users can still choose the front.
export function straighten(points, width, height) {
  if (points.length < 3) return dimensions(points, width, height);
  const mm = points.map(([x, y]) => [x * width, y * height]);
  const sorted = mm.slice().sort(([x, y], [u, v]) => x - u || y - v);
  const half = (list) => {
    const stack = [];
    for (const [x, y] of list) {
      while (stack.length >= 2) {
        const [a, b] = stack.at(-2),
          [c, d] = stack.at(-1);
        if ((c - a) * (y - b) > (d - b) * (x - a)) break;
        stack.pop();
      }
      stack.push([x, y]);
    }
    return stack.slice(0, -1);
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  let best = Infinity,
    angle = 0,
    aligned;
  for (let i = 0; i < hull.length; i++) {
    const [x, y] = hull[i],
      [u, v] = hull[(i + 1) % hull.length];
    const direction = Math.atan2(v - y, u - x);
    const turn = direction - (Math.round(direction / (Math.PI / 2)) * Math.PI) / 2;
    const cos = Math.cos(turn),
      sin = Math.sin(turn);
    const candidate = mm.map(([x, y]) => [x * cos + y * sin, y * cos - x * sin]);
    const extent = (k) => {
      const axis = candidate.map((pt) => pt[k]);
      return Math.max(...axis) - Math.min(...axis);
    };
    const area = extent(0) * extent(1);
    if (area < best - 1e-6 || (Math.abs(area - best) < 1e-6 && Math.abs(turn) < Math.abs(angle))) {
      best = area;
      angle = turn;
      aligned = candidate;
    }
  }
  return dimensions(aligned, 1, 1);
}
