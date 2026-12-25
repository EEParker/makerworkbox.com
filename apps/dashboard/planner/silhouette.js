// Estimate background from small samples along the inside border of the calibrated area.
// Thin mat lines drop out of the local majority filter. Keep only the island the user taps.
function foreground({ width: w, height: h, data }, threshold) {
  const samples = [[], [], []];
  for (let i = 0; i < 100; i++) {
    const u = 0.07 + (0.86 * i) / 100;
    for (const [x, y] of [
      [u, 0.035],
      [u, 0.965],
      [0.035, u],
      [0.965, u],
    ]) {
      const k = 4 * (Math.floor(y * h) * w + Math.floor(x * w));
      samples.forEach((channel, c) => channel.push(data[k + c]));
    }
  }
  const [r, g, b] = samples.map((c) => c.sort((a, b) => a - b)[200]);
  const stride = w + 1,
    sum = new Uint32Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let total = 0;
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      if ((data[i] - r) ** 2 + (data[i + 1] - g) ** 2 + (data[i + 2] - b) ** 2 > 3 * threshold ** 2)
        total++;
      sum[(y + 1) * stride + x + 1] = total + sum[y * stride + x + 1];
    }
  }
  const mask = new Uint8Array(w * h);
  const radius = 4;
  for (let y = radius; y < h - radius; y++)
    for (let x = radius; x < w - radius; x++) {
      const l = x - radius,
        r = x + radius + 1,
        t = (y - radius) * stride,
        b = (y + radius + 1) * stride;
      if (sum[b + r] - sum[b + l] - sum[t + r] + sum[t + l] > 40) mask[y * w + x] = 1;
    }
  return mask;
}

// Simplify the ordered pixel perimeter using a distance tolerance, with bounded work on noisy photos.
function simplify(path, limit) {
  const output = [],
    stack = [[0, path.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    const [x, y] = path[start],
      dx = path[end][0] - x,
      dy = path[end][1] - y;
    let best = limit ** 2,
      split = -1;
    for (let i = start + 1; i < end; i++) {
      const u = path[i][0] - x,
        v = path[i][1] - y;
      const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1)));
      const d = (u - t * dx) ** 2 + (v - t * dy) ** 2;
      if (d > best) {
        best = d;
        split = i;
      }
    }
    if (split < 0) output.push(path[start]);
    else stack.push([split, end], [start, split]);
    if (output.length + stack.length > 180) return null;
  }
  return output;
}
export function silhouette(image, [u, v], threshold) {
  const { width: w, height: h } = image,
    mask = foreground(image, threshold);
  const start = Math.floor(v * h) * w + Math.floor(u * w);
  if (!mask[start])
    throw Error('Tap a contrasting part of the tool, lower the threshold or trace by hand.');
  const queue = new Int32Array(w * h);
  let n = 1,
    top = start;
  queue[0] = start;
  mask[start] = 2;
  for (let j = 0; j < n; j++) {
    const k = queue[j];
    top = Math.min(k, top);
    if (k % w <= 4 || k % w >= w - 5 || k < 5 * w || k >= w * (h - 5))
      throw Error(
        'The outline reaches the edge. Increase the threshold or leave more space around the tool.',
      );
    for (const z of [k - 1, k + 1, k - w, k + w])
      if (mask[z] === 1) {
        queue[n++] = z;
        mask[z] = 2;
      }
  }
  if (n < 150) throw Error('This area is too small. Try another point or trace by hand.');
  // Follow the outer boundary clockwise, turning right at a diagonal contact.
  const path = [],
    steps = [1, w, -1, -w],
    right = [0, -1, -1 - w, -w],
    left = [-w, 0, -1, -1 - w];
  let pos = top,
    dir = 0;
  do {
    path.push([pos % w, Math.floor(pos / w)]);
    pos += steps[dir];
    dir = [(dir + 1) % 4, dir, (dir + 3) % 4].find(
      (d) => mask[pos + right[d]] === 2 && mask[pos + left[d]] !== 2,
    );
    if (dir === undefined || path.length > 32000)
      throw Error('The edge is too complex. Try tracing it by hand.');
  } while (pos !== top || dir !== 0);
  path.push(path[0]);
  for (const tolerance of [1.4, 2, 3, 4]) {
    const pts = simplify(path, tolerance);
    if (pts) return pts.map(([x, y]) => [x / w, y / h]);
  }
  throw Error('Too many edges. Adjust the threshold or trace by hand.');
}
