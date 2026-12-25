import { designer } from './designer.js';
import { parts } from './model.js';
import { profiles, storehouse, labelSpans } from './storehouse.js';
import { bedWarning, labelButton } from './printer.js';
const $ = (s) => document.querySelector(s);
const checkBed = bedWarning($('#bed-warning'));
let sockets = 1;
const showPlanner = labelButton($('#case-planner'), () => ({
  system: 'hf', units: Number($('[name=units]').value), texts: [], count: sockets,
}));
const defaultProfile = profiles[$('[name=profile]').value];
const defaults = { ...defaultProfile, wall: 1.2, reinforcement: 0.8 };
for (const [key, title, min, max] of [
  ['height', 'Body height', 20, 105],
  ['wall', 'Wall & floor', 1, 2.4],
  ['pitchX', 'Width pitch', 36, 44],
  ['pitchY', 'Depth pitch', 50, 60],
  ['gap', 'Width clearance', 0.1, 8],
  ['gapY', 'Depth clearance', 0.1, 8],
  ['reinforcement', 'Outer rim width', 0, 1.2],
  ['draft', 'Draft (°)', 0, 3],
]) {
  $('#tuning').insertAdjacentHTML(
    'beforeend',
    '<label>' +
      title +
      '<input required type="number" step="any" name="' +
      key +
      '" min="' +
      min +
      '" max="' +
      max +
      '" value="' +
      defaults[key] +
      '"></label>',
  );
}
for (let n = 5; n <= 80; n++) {
  const u = n / 10;
  const option = new Option(
    u + ' U · ' + Number((42 * u - 6).toFixed(1)) + ' mm',
    String(u),
    u === 1,
    u === 1,
  );
  $('[name=units]').add(option);
}
designer({
  model: 'storehouse',
  steps: [
    ['dimensions', 'width', 'Width', 1, 10],
    ['dimensions', 'depth', 'Depth', 1, 10],
    ['chambers', 'across', 'Across width', 0, 9, 0],
    ['chambers', 'along', 'Along length', 0, 9, 0],
  ],
  configure(form, f, args) {
    if (args.has('ledge') && Number(args.get('ledge'))>0 &&
        ![...f.ledge.options].some(o=>o.value===args.get('ledge'))) {
      f.ledge.value='custom';
      f.customTape.value=args.get('ledge');
    }
    if (!f.position.value) f.position.value = 'fill';
    if (!args.has('label') && args.get('ledge') === '0') f.label.value = 'none';
    // Migrate saved links that counted compartments instead of dividers.
    for (const [old, key] of [
      ['columns', 'across'],
      ['rows', 'along'],
    ])
      if (args.has(old) && !args.has(key)) f[key].value = Number(args.get(old)) - 1;
    let previous = profiles[f.profile.value];
    function apply(initial) {
      const selected = profiles[f.profile.value];
      if (!initial && previous.sku === 93928 && selected.sku === 93928) {
        if (f.gap.valueAsNumber === previous.gap) f.gap.value = selected.gap;
        if (f.draft.valueAsNumber === previous.draft) f.draft.value = selected.draft;
        f.height.value = selected.height;
        previous = selected;
        return;
      }
      previous = selected;
      for (const [key, value] of Object.entries(profiles[f.profile.value])) {
        if (f[key] && !(initial && args.has(key))) f[key].value = value;
      }
      if (!initial) {
        f.width.value = f.depth.value = profiles[f.profile.value].sku === 93927 ? 2 : 1;
        f.across.value = f.along.value = 0;
      }
    }
    apply(true);
    if (args.has('gap') && !args.has('gapY')) f.gapY.value = f.gap.value;
    if (previous.sku === 93927) {
      if (!args.has('width')) f.width.value = 2;
      if (!args.has('depth')) f.depth.value = 2;
    }
    form.addEventListener('reset', () => {
      previous = defaultProfile;
    });
    f.profile.addEventListener('input', () => apply(false));
  },
  describe(f, state) {
    const s = state();
    const custom = s.ledge === 'custom';
    $('#custom-tape').hidden = !custom || s.label !== 'adhesive';
    s.ledge = custom ? s.customTape : Number(s.ledge);
    s.units = Number(f.units.value);
    $('#placement').hidden = s.label === 'none';
    $('#tape-length').hidden = s.label !== 'adhesive' || s.position === 'fill';
    if (!f.tapeLength.value) delete s.tapeLength;
    s.slope = Number(s.slope);
    s.scoop = Number(s.scoop);
    $('#slope').hidden = s.label === 'none';
    s.columns = s.across + 1;
    s.rows = s.along + 1;
    $('#parts').textContent = Number.isFinite(s.columns * s.rows)
      ? s.columns +
        ' across × ' +
        s.rows +
        ' deep · ' +
        s.columns * s.rows +
        ' compartment' +
        (s.columns * s.rows === 1 ? '' : 's')
      : 'Enter a divider count.';
    $('#distribution').hidden = s.label === 'none' || (s.rows === 1 && s.columns === 1);
    const split = ['each', 'columns'].includes(s.distribution) ? s.columns : 1;
    const snap = s.label === 'v2';
    $('#tape').hidden = s.label !== 'adhesive';
    $('#snap-width').hidden = s.label !== 'v2';
    $('#label-guide').hidden = s.label === 'none';
    $('#pocket').textContent = '';
    $('#label-help').textContent = '';
    showPlanner(false);
    for (const n of [s.across, s.along])
      if (!Number.isInteger(n) || n < 0 || n > 9)
        throw Error('Use 0–9 dividers in each direction.');
    const { maxSocket, maxTape } = labelSpans(s, split);
    f.tapeLength.max = maxTape;
    f.tapeLength.placeholder = 'Auto · ' + Math.min(30, maxTape);
    for (const option of f.units.options)
      option.disabled = 42 * Number(option.value) - 5.7 > maxSocket;
    const sku = profiles[s.profile].sku;
    $('#summary').textContent = sku + ' · ' + s.width + ' × ' + s.depth;
    const revision = { short: 'Old medium', high: 'New medium', tall: 'Both large revisions' }[
      s.profile
    ];
    $('#fit-note').textContent =
      revision +
      ' · ' +
      (Number.isFinite(s.height) ? s.height + ' mm flat-bottom bin.' : 'Enter a body height.');
    $('#span').textContent =
      s.depth > 4
        ? 'Custom depth exceeds four case rows. Check the available space.'
        : '10 across × 4 deep · Select the opposite corner.';
    $('#base').textContent = $('#rim').textContent = '';
    const { w, d, h, baseBevel, rimW, rimD, pocketWidth, pocketDepth, recess, shelfDrop, labelCols, labelRows } =
      storehouse(s);
    checkBed(rimW, rimD);
    showPlanner(snap);
    sockets = labelCols * labelRows;
    $('#case-planner').textContent = sockets === 1 ? 'Make matching label →' : `Make ${sockets} matching labels →`;
    const dims = (...values) => values.map((v) => +v.toFixed(2)).join(' × ') + ' mm';
    $('#pocket').textContent =
      (labelCols * labelRows === 1 ? 'Inset' : labelCols * labelRows + ' insets') +
      ' · ' +
      dims(pocketWidth, pocketDepth, recess);
    $('#label-help').textContent = snap
      ? 'Cullenect V2 · ' + s.units + ' U snap label.'
      : 'Cut ' + s.ledge + ' mm tape to ' + Math.floor((pocketWidth - 0.5 + 1e-6) * 10) / 10 + ' mm or shorter.';
    $('#label-help').textContent += ' The shelf sits ' + shelfDrop + ' mm below the rim for lid clearance.';
    $('#base').textContent = 'Bottom face · ' + dims(w - 2 * baseBevel, d - 2 * baseBevel);
    $('#rim').textContent = 'Rim and height · ' + dims(rimW, rimD, h);
    return s;
  },
  source: (s) => parts('./storehouse.scad', 'storehouse.scad', 'difference() {', storehouse(s)),
  file: (s) =>
    [
      'storehouse',
      profiles[s.profile].sku,
      s.profile,
      [s.width, s.depth, s.height].join('x'),
      s.columns + 'x' + s.rows + 'parts',
      s.label === 'v2' ? 'v2-' + s.units + 'u' : s.label,
      ...(s.label !== 'none' && s.position !== 'fill' ? [s.position] : []),
      ...(s.scoop ? ['r' + s.scoop] : []),
    ].join('-'),
});
