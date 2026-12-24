import { kernel, generate, origins, planDrawer } from './geometry.js';
import { unzipSync } from '../bins/lib/fflate.js';

export function validate(action, input, schema) {
  const { defaults, choices, bounds, standardOnly } = schema;
  const s = structuredClone(input);
  for (const [key, def] of Object.entries(defaults)) {
    const v = s[key];
    if (choices[key]) {
      if (!choices[key].includes(v)) throw Error('Choose a valid ' + key + '.');
    } else if (typeof def === 'boolean') {
      if (typeof v !== 'boolean') throw Error('Invalid ' + key);
    } else {
      const [low, high, integer] = bounds[key];
      const values = Array.isArray(def) ? v : [v];
      if (
        !Array.isArray(values) ||
        values.length !== (Array.isArray(def) ? def.length : 1) ||
        values.some(
          (n) => !Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n)),
        )
      )
        throw Error(key + ' must be between ' + low + ' and ' + high + '.');
    }
  }
  if (s.original_grid) {
    for (const key of standardOnly) s[key] = defaults[key];
    const layers = 4 / s.original_layer;
    if (Math.abs(layers - Math.round(layers)) > 1e-6)
      throw Error('Choose a layer height that divides 4 mm evenly, such as 0.16 or 0.20 mm.');
    if (Math.min(...s.edge_adjust) < 0)
      throw Error('Use plate dimensions to reduce the original grid.');
  } else {
    if (s.original_coupon || s.original_part !== 'body')
      throw Error('Choose the original 4 mm profile for stacks, peel layers and joint tests.');
    s.original_border_style = 'solid';
    s.original_chamfer = defaults.original_chamfer;
  }
  if (!s.original_coupon)
    s.manual_border.forEach((n, i) => {
      if (s.alignment[i] === 0.5) {
        s.manual_border[i] = -1;
        return;
      }
      if (n === -1) return;
      if (![0, 1].includes(s.alignment[i]) || n < 0 || n > s.plate_size[i] - 42)
        throw Error('Leave room for a 42 mm cell next to each manual border.');
      if ((i ? [0, 2] : [1, 3]).some((j) => s.edge_adjust[j] !== 0))
        throw Error('Clear edge adjustments before setting a manual border on the same axis.');
    });
  if (s.body_material === s.peel_material)
    throw Error('Choose different body and peel materials so the stack can separate.');
  const copies = action === 'export' && s.original_part === 'stack' ? s.original_copies : 1;
  if (
    !s.original_coupon &&
    Math.ceil(s.plate_size[0] / 42) * Math.ceil(s.plate_size[1] / 42) * copies > 1040
  )
    throw Error('Reduce the drawer dimensions or copy count for this job.');
  return s;
}

export function offsets(s) {
  if (s.original_part !== 'stack') return { [s.original_part]: [0] };
  const body = Array.from({ length: s.original_copies }, (_, i) => i * (4 + s.original_layer));
  return body.length === 1 ? { body } : { body, peel: body.slice(0, -1).map((z) => z + 4) };
}

async function openScad(options) {
  const { default: createOpenSCAD } = await import('../bins/lib/scadlite-v1/runtime.js');
  return createOpenSCAD(options);
}
async function execute(files, defs, plan, factory) {
  const messages = [],
    print = (s) => messages.push(s);
  const engine = await factory({ print, printErr: print });
  const fs = engine.FS;
  const dirs = new Set();
  for (const [path, bytes] of Object.entries(files)) {
    let dir = '';
    for (const name of path.split('/').slice(0, -1)) {
      dir += '/' + name;
      if (!dirs.has(dir)) {
        fs.mkdir(dir);
        dirs.add(dir);
      }
    }
    fs.writeFile('/' + path, bytes);
  }
  const args = Object.entries(defs).flatMap(([k, v]) => ['-D', k + '=' + JSON.stringify(v)]);
  const target = plan ? '/split.echo' : '/mesh.stl';
  const code = engine.callMain([
    '/gridflock.scad',
    '--backend=Manifold',
    ...args,
    '--export-format=' + (plan ? 'echo' : 'binstl'),
    '-o',
    target,
  ]);
  if (plan && fs.analyzePath(target).exists)
    messages.push(...fs.readFile(target, { encoding: 'utf8' }).split('\n'));
  const error = messages.find((s) => /^ERROR:|^\s*Status:\s+(?!NoError)\w+/.test(s));
  if (error || code)
    throw Error(error || 'OpenSCAD could not render this segment. Check bed size and borders.');
  const warnings = messages.filter(
    (s) => /^WARNING:/.test(s) && !s.includes('Viewall and autocenter'),
  );
  if (!plan) {
    const bytes = fs.readFile(target);
    if (
      bytes.length < 134 ||
      new DataView(bytes.buffer).getUint32(80, true) * 50 + 84 !== bytes.length
    )
      throw Error('Invalid segment mesh.');
    return { bytes, warnings };
  }
  const segments = [],
    edges = [];
  let drawer_border = null;
  for (const line of messages) {
    const m = line.match(/^ECHO: segment = (\d+), cells = (\[[^\]]+\]), padding = (\[[^\]]+\])/);
    if (m) edges[Number(m[1])] = JSON.parse(line.match(/connectors = (\[[^\]]+\])/)[1]);
    if (m)
      segments.push({ index: Number(m[1]), cells: JSON.parse(m[2]), padding: JSON.parse(m[3]) });
    if (line.startsWith('ECHO: drawer_border = ')) drawer_border = JSON.parse(line.split(' = ')[1]);
  }
  if (!segments.length || new Set(segments.map((s) => s.index)).size !== segments.length)
    throw Error('Invalid split. Check the drawer, bed and border dimensions.');
  return { segments, edges, drawer_border, warnings };
}

export function renderer(archive, schema, loadRust, factory = openScad) {
  let files;
  // Cache one drawer layout. Changing materials or stack height reuses each
  // segment mesh. Release the previous layout immediately on geometry edits.
  const cache = new Map();
  let lastKey,
    used = 0;
  let runtime;
  return async (s, progress, requested = 'rust') => {
    const steps = [];
    const start = performance.now();
    function record(stage, t, segment, cacheHit = false) {
      steps.push({ stage, segment, ms: performance.now() - t, cacheHit });
    }
    const defs = Object.fromEntries(
      Object.keys(schema.defaults)
        .filter(
          (k) =>
            ![
              'printer',
              'printer_bed',
              'body_material',
              'peel_material',
              'original_segment',
              'original_part',
              'original_copies',
            ].includes(k),
        )
        .map((k) => [k, s[k]]),
    );
    const key = requested + JSON.stringify(defs);
    if (key !== lastKey) {
      cache.clear();
      used = 0;
      lastKey = key;
    }
    function save(id, result) {
      const size = result.bytes?.length || 0;
      if (!cache.has(id) && used + size <= 128 * 1024 * 1024) {
        cache.set(id, result);
        used += size;
      }
    }
    async function get(segment, part) {
      const id = segment + part;
      const t = performance.now();
      const stage = segment === -1 ? 'Plan splits' : 'OpenSCAD ' + part;
      if (cache.has(id)) {
        record(stage, t, segment, true);
        return cache.get(id);
      }
      files ??= unzipSync(typeof archive === 'function' ? await archive() : archive);
      const result = await execute(
        files,
        { ...defs, original_segment: segment, original_part: part },
        segment === -1,
        factory,
      );
      record(stage, t, segment);
      save(id, result);
      return result;
    }
    progress('Planning drawer splits…');
    const fast = requested !== 'scad' && s.original_grid;
    if (fast && !runtime) {
      const t = performance.now();
      runtime = await kernel(await loadRust());
      record('Load Rust and Manifold', t);
    }
    const planStart = performance.now();
    const plan = fast ? planDrawer(runtime.rust, s) : await get(-1, 'body');
    if (fast) record('Plan splits', planStart);
    const selected = plan.segments.filter(
      (seg) => s.original_segment === -1 || s.original_segment === seg.index,
    );
    if (!selected.length) throw Error('Choose All segments to preview the new layout.');
    if (selected.length > 36)
      throw Object.assign(
        Error('More than 36 segments. Increase the bed size or select one segment.'),
        { segments: plan.segments },
      );
    const warnings = new Set(plan.warnings),
      models = [];
    const positions = fast ? origins(plan.segments, plan.edges) : [];
    const parts = Object.entries(offsets(s));
    for (const [i, seg] of selected.entries()) {
      let fresh;
      for (const [material, zOffsets] of parts) {
        progress(
          'Rendering ' + material + ' · segment ' + (i + 1) + ' of ' + selected.length + '…',
          models.length,
          parts.length * selected.length,
          selected.length,
        );
        let result;
        if (fast) {
          const id = seg.index + ':rust:' + material;
          result = cache.get(id);
          if (!result && !fresh) {
            fresh = generate(
              runtime,
              s,
              seg,
              plan.seams?.[seg.index] ?? plan.edges[seg.index],
              positions[seg.index],
              (stage, fn) => {
                const t = performance.now();
                const value = fn();
                record(stage, t, seg.index);
                return value;
              },
            );
            for (const [role, bytes] of Object.entries(fresh))
              save(seg.index + ':rust:' + role, { bytes, warnings: [] });
          } else if (!fresh) record('Reuse ' + material, performance.now(), seg.index, true);
          result ??= { bytes: fresh[material], warnings: [] };
        } else result = await get(seg.index, material);
        for (const line of result.warnings) warnings.add(line);
        models.push({ segment: seg.index, material, zOffsets, bytes: result.bytes });
      }
    }
    const stats = {
      engine: fast ? 'Rust + Manifold' : 'OpenSCAD',
      steps,
      generationMs: performance.now() - start,
      meshes: models.map(({ segment, material, bytes, zOffsets }) => ({
        segment,
        material,
        triangles: (bytes.length - 84) / 50,
        copies: zOffsets.length,
        bytes: bytes.length,
      })),
    };
    return { ...plan, models, selected: selected.length, warnings: [...warnings], stats };
  };
}
