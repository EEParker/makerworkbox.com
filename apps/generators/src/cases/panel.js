export function panel(s) {
  if (!s.window) return null;
  if (s.stack) throw Error('Choose a solid lid for external stacking plates.');
  const { sheet, play, layer } = s;
  if (!(sheet >= 1 && sheet <= 3 && play >= 0.1 && play <= 0.6 && layer >= 0.1 && layer <= 0.32))
    throw Error('Check sheet thickness, edge clearance and layer height.');
  const layers = (mm) => Math.ceil(mm / layer - 1e-8);
  const seat = layers(0.6);
  const pause = seat + layers(sheet + 0.1);
  const x = 42 * s.width - 14,
    y = 42 * s.depth - 14;
  const z = +(pause * layer).toFixed(3);
  const gap = +((pause - seat) * layer - sheet).toFixed(4);
  const warning = gap > 0.25 ? ' The retaining lip may sag. Try a smaller layer height.' : '';
  return {
    pause,
    defs: {
      Panel_X: x,
      Panel_Y: y,
      Seat_Z: +(seat * layer).toFixed(3),
      Resume_Z: z,
      Play: play,
      Layer_MM: layer,
      Crossbars: s.bars,
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${x}mm" height="${y}mm" viewBox="0 0 ${x} ${y}"><rect width="${x}" height="${y}" rx="3" fill="none" stroke="black" stroke-width="0.01"/></svg>`,
    note: `Cut one ${x} × ${y} × ${sheet} mm sheet with 3 mm corner radii. Pause after layer ${pause} at Z = ${z} mm, before the retaining lip. Gap above sheet: ${gap} mm.${warning} Assumes ${layer} mm for every layer, including the first. Set the pause manually in your slicer. Check that the sheet sits flat below the nozzle path before resuming.`,
  };
}

// Follow rbox_part's lid transforms, without adding the sheet to the print.
export function previewPanel(log, part, s, defs) {
  const match = log.join('\n').match(/"WINDOW", ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)/);
  if (!match) return;
  const [, bottom, top, axis, tolerance] = match.map(Number);
  let z = defs.Seat_Z + s.sheet / 2,
    y = 0,
    angle = 0;
  if (part === 'assembled_closed') z = bottom + top + tolerance - z;
  if (part === 'assembled_open') {
    angle = (4 * Math.PI) / 3;
    y = axis + tolerance - axis * Math.cos(angle) - (top - z) * Math.sin(angle);
    z = bottom - axis * Math.sin(angle) + (top - z) * Math.cos(angle);
  }
  return { x: defs.Panel_X, y: defs.Panel_Y, thickness: s.sheet, position: [0, y, z], angle };
}
