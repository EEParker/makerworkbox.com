// Flat-base bodies. Factory measurements can include feet seated below the case floor.
// A medium cell measures 39.5 × 55 at the rim and 36.5 × 52 on the bed.
// Keep the measured case pitches when joining adjacent cells.
function medium(height) {
  const draft = Math.atan(0.35 / height) * 180 / Math.PI;
  return { sku: 93928, pitchX: 40.6, pitchY: 55.5, height, draft: +draft.toFixed(5), gap: 1.1, gapY: 0.5 };
}
export const profiles = {
  short: medium(46.25),
  high: medium(49.25),
  tall: { sku: 93927, pitchX: 40, pitchY: 55, height: 94, draft: 1, gap: 1.7, gapY: 1.7 },
};

const lidClearance = 1.5;
const snapDepth = 1.5;

// Divider positions follow the base. End compartments gain the wall taper at the rim.

export function labelSpans(s, count) {
  if (!Number.isInteger(count) || count < 1 || count > 10) throw Error('Use 0–9 width dividers.');
  const rim = s.width * s.pitchX - s.gap;
  const tangent = Math.tan((s.draft * Math.PI) / 180);
  const base = rim - 2 * (s.height * tangent + (s.reinforcement ?? 0.8));
  const edges = Array.from({ length: count + 1 }, (_, i) =>
    i === 0 ? -rim / 2 : i === count ? rim / 2 : (i / count - 0.5) * (base - s.wall),
  );
  const spans = edges.slice(1).map((x, i) => x - edges[i]);
  const minSpan = Math.min(...spans);
  const margin = Math.max(0.8 + (lidClearance + snapDepth) * tangent, count > 1 ? s.wall / 2 + 0.2 : 0);
  return {
    spans,
    maxTape: Math.floor((minSpan - 2 * (s.wall + (s.reinforcement ?? 0.8) + 2) - 0.5 + 1e-6) * 10) / 10,
    centers: spans.map((size, i) => edges[i] + size / 2),
    minSpan,
    maxSocket: minSpan - 2 * margin,
  };
}

export function storehouse(s) {
  if (!Object.hasOwn(profiles, s.profile)) throw Error('Select a case.');
  s = { reinforcement: 0.8, scoop: 0, slope: 45, ...s };
  if (s.label === 'none' || s.label === 'v2') s.ledge = 0;
  s.gapY ??= s.gap;
  const limits = {
    width: [1, 10],
    depth: [1, 10],
    columns: [1, 10],
    rows: [1, 10],
    pitchX: [36, 44],
    pitchY: [50, 60],
    height: [20, 105],
    draft: [0, 3],
    wall: [1, 2.4],
    slope: [45, 60],
    scoop: [0, 40],
    gap: [0.1, 8],
    gapY: [0.1, 8],
    ledge: [0, 36],
    reinforcement: [0, 1.2],
  };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (
      !Number.isFinite(s[key]) ||
      s[key] < min ||
      s[key] > max ||
      (['width', 'depth', 'columns', 'rows'].includes(key) && !Number.isInteger(s[key]))
    )
      throw Error('Check ' + key + ' (' + min + '–' + max + ').');
  }
  // Reserve the outer bead inside the case pitch. Keep the interior draft continuous.
  const flare = 2 * s.height * Math.tan((s.draft * Math.PI) / 180);
  const rimW = s.width * s.pitchX - s.gap;
  const rimD = s.depth * s.pitchY - s.gapY;
  const w = rimW - flare - 2 * s.reinforcement,
    d = rimD - flare - 2 * s.reinforcement;
  const frontDepth = (d - s.wall) / s.rows - s.wall;
  if (s.scoop && (s.scoop < 5 || s.scoop + 3 > frontDepth || s.scoop + s.wall + 3 > s.height))
    throw Error('Choose a smaller scoop, increase bin size or remove a length divider.');
  const style = s.label ?? (s.ledge ? 'adhesive' : 'none');
  if (!['none', 'adhesive', 'v2'].includes(style)) throw Error('Select a label type.');
  const snap = style === 'v2';
  const units = style === 'v2' ? (s.units ?? 1) : 1;
  if (!Number.isInteger(units * 10) || units < 0.5 || units > 8)
    throw Error('Use 0.5–8 U in 0.1 U steps.');
  const recess = { none: 0, adhesive: 0.5, v2: snapDepth }[style];
  const shelfDrop = style === 'none' ? 0 : lidClearance;
  const underside = shelfDrop + recess + s.wall;
  const distribution = style === 'none' ? 'one' : (s.distribution ?? 'one');
  if (!['one', 'each', 'columns', 'rows'].includes(distribution))
    throw Error('Choose a label layout.');
  const labelCols = ['each', 'columns'].includes(distribution) ? s.columns : 1;
  const labelRows = ['each', 'rows'].includes(distribution) ? s.rows : 1;
  const position = s.position ?? 'fill';
  if (!['left', 'center', 'right', 'fill'].includes(position)) throw Error('Choose a shelf position.');
  const { centers: midpoints, spans, minSpan, maxSocket, maxTape } = labelSpans(s, labelCols);
  const full = position === 'fill';
  const tapeLength = s.tapeLength ?? Math.min(30, maxTape);
  if (style === 'adhesive' && !full && (!Number.isFinite(tapeLength) || tapeLength < 5 || tapeLength > maxTape))
    throw Error(maxTape < 5 ? 'Use fewer labels or a wider bin.' : 'Choose a tape length from 5 to ' + maxTape + ' mm.');
  const pocketWidth = snap ? 42 * units - 5.7 : full
    ? minSpan - 2 * (s.wall + s.reinforcement + 2) : tapeLength + 0.5;
  // Place each pocket relative to its actual divider span. Keep the chosen
  // socket width even when a full shelf runs from wall to wall.
  const direction = position === 'left' ? -1 : position === 'right' ? 1 : 0;
  const centers = midpoints.map((mid, i) => {
    const outside = direction < 0 ? i === 0 : i === labelCols - 1;
    const edge = outside ? s.wall + s.reinforcement : s.wall / 2;
    return mid + direction * Math.max(0, (spans[i] - pocketWidth) / 2 - edge - 1);
  });
  if (!snap && style !== 'none' && pocketWidth < 5) throw Error('Use fewer labels or a wider bin.');
  const pocketDepth = snap ? 11.3 : s.ledge + 0.4;
  const setback = snap ? 4 : s.wall + s.reinforcement + 1;
  const shelfDepth = style === 'none' ? 0 : setback + pocketDepth + 1 - s.wall - s.reinforcement;
  if (style === 'adhesive' && s.ledge < 1) throw Error('Select a tape width.');
  if (snap && maxSocket < 15.3)
    throw Error('No snap label fits. Share a label, remove dividers or widen the bin.');
  if (snap && pocketWidth > maxSocket)
    throw Error('Socket too wide. Choose a wider bin or a narrower snap label.');
  for (const [span, count, shelf] of [
    [w, s.columns, 0],
    [d, s.rows, shelfDepth],
  ]) {
    const clear = (span - s.wall) / count - s.wall;
    // At the underside of the shelf the opposite drafted wall can be tighter than at the rim.
    const shrink =
      shelf && count === 1
        ? (underside * flare) / (2 * s.height)
        : 0;
    const opening = clear + (count === 1 ? 2 : 1) * (flare / 2) - shelf - shrink;
    if (Math.min(clear, opening) < 9)
      throw Error('Allow at least 9 mm of clear space per compartment.');
  }
  // With two rows the front compartment also benefits from the outside draft.
  const extraSpace = labelRows === 2 ? (flare / 2) * (1 - underside / s.height) : 0;
  if (labelRows > 1 && frontDepth - pocketDepth - 2 + extraSpace < 9)
    throw Error('Use a shared label, narrower tape or fewer length dividers.');
  if (
    shelfDepth &&
    Math.max(shelfDepth, labelRows > 1 ? pocketDepth + 2 : 0) *
      Math.tan((s.slope * Math.PI) / 180) +
      underside +
      s.wall >=
      s.height
  )
    throw Error('Choose a shallower shelf angle, narrower tape or a taller bin.');
  return {
    w,
    d,
    baseBevel: profiles[s.profile].sku === 93928 ? 0.35 : 2,
    rimW,
    rimD,
    reinforcement: s.reinforcement,
    h: s.height,
    wall: s.wall,
    flare,
    cols: s.columns,
    rows: s.rows,
    ledge: shelfDepth,
    scoop: s.scoop,
    label: style,
    centers,
    shelfWidth: full ? 0 : pocketWidth + 2,
    labelCols,
    labelRows,
    slope: s.slope,
    pocketWidth,
    pocketDepth,
    shelfDrop,
    recess,
    setback,
  };
}
