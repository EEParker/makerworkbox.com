export function parameters(s) {
  for (const [key, max] of Object.entries({
    width: 7,
    depth: 7,
    height: 20,
    columns: s.width,
    rows: s.depth,
    units: s.width,
  })) {
    if (!Number.isInteger(s[key]) || s[key] < 1 || s[key] > max)
      throw Error('Check ' + key + ' and bin dimensions.');
  }
  if (
    !['disabled', 'cullenect', 'cullenect_legacy'].includes(s.style) ||
    !['front', 'back'].includes(s.wall) ||
    !['left', 'center', 'right', 'fill'].includes(s.position) ||
    !['normal', 'reduced', 'reduced_double', 'minimum', 'none'].includes(s.lip) ||
    !['disabled', 'intersection', 'center_wall', 'both'].includes(s.clip ?? 'disabled')
  )
    throw Error('Invalid bin option.');
  if (s.style !== 'disabled' && s.height < 3)
    throw Error('Use at least 3U for a socket or turn labels off.');
  if (s.style === 'cullenect_legacy' && s.units !== 1)
    throw Error('Legacy latches need a 1U label.');
  const lip = s.lip !== 'none';
  const top = lip && s.relief;
  const side = lip ? [s.sideX ?? 1, s.sideY ?? 1] : [1, 1];
  if (side.some((v) => !Number.isFinite(v) || v < 0 || v > 9))
    throw Error('Use side relief thresholds from 0 to 9 U.');
  if (top && !(s.topHeight >= 0 && s.topHeight <= 3.9 && s.topWidth >= 1 && s.topWidth <= 20))
    throw Error('Use a remaining height of 0–3.9 mm and keep 1–20 mm at each end.');
  // The front wall uses a local coordinate system rotated by 180 degrees.
  const fill = s.position === 'fill';
  const position = fill ? 'center' : s.wall === 'front'
    ? { left: 'right', right: 'left', center: 'center' }[s.position]
    : s.position;
  // The upstream socket offset includes the shelf corner radius and end padding.
  const radius = s.style === 'cullenect_legacy' ? 0.7 : { left: 0.6, center: 0.4, right: 0.2 }[position];
  return {
    width: [s.width, 0],
    depth: [s.depth, 0],
    height: [s.height, 0],
    // Use matching quadrant vertices on the pad bevels and the outer wall.
    fn: 64,
    vertical_chambers: s.columns,
    horizontal_chambers: s.rows,
    enable_magnets: !!s.magnets,
    enable_screws: !!s.screws,
    lip_style: s.lip,
    lip_side_relief_trigger: side,
    lip_top_relief_height: top ? s.topHeight : -1,
    lip_top_relief_width: top ? s.topWidth : -1,
    lip_top_notches: lip && !!s.notches,
    lip_clip_position: lip ? s.clip ?? 'disabled' : 'disabled',
    fingerslide: s.scoop ? 'rounded' : 'none',
    fingerslide_walls: s.wall === 'front' && s.style !== 'disabled' ? [0, 1, 0, 0] : [1, 0, 0, 0],
    label_style: s.style,
    label_position: position,
    label_size: [fill ? 0 : s.units, 14, 0, radius],
    label_relief: [s.style === 'cullenect' ? 42 * s.units - 5.7 : 0, 11.3, 0, 0.6],
    label_walls: s.wall === 'back' ? [0, 1, 0, 0] : [1, 0, 0, 0],
    // Explicit size avoids the automatic font probe for disabled base lettering.
    text_size: 5,
  };
}

export function render(engine, source, settings, define = parameters) {
  const defs = Object.entries(define(settings)).flatMap(([name, value]) => [
    '-D',
    name + '=' + JSON.stringify(value),
  ]);
  engine.FS.writeFile('/bin.scad', source);
  const code = engine.callMain([
    '/bin.scad',
    '--backend=Manifold',
    ...defs,
    '--export-format=binstl',
    '-o',
    '/bin.stl',
  ]);
  if (code) throw Error('OpenSCAD could not render this combination.');
  const data = engine.FS.readFile('/bin.stl');
  if (
    data.length < 134 ||
    new DataView(data.buffer, data.byteOffset).getUint32(80, true) * 50 + 84 !== data.length
  )
    throw Error('The model has no valid mesh.');
  return data;
}
