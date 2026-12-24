import { designer } from './designer.js';
import { parameters } from './model.js';
const $ = (s) => document.querySelector(s);
const steps = [
  ['dimensions', 'width', 'Width', 2, 8],
  ['dimensions', 'depth', 'Depth', 1, 8],
  ['dimensions', 'height', 'Height', 4, 20],
  ['chambers', 'columns', 'Columns', 1, 8],
  ['chambers', 'rows', 'Rows', 1, 8],
  ['labelWidth', 'units', 'Label width (U)', 1, 8],
];

designer({
  steps,
  configure(form, fields) {
    if (!fields.position.value) fields.position.value = 'fill';
    const planner = $('#planner');
    if (window.frameElement && parent.document.querySelector('a[data-app][href="#labels"]')) {
      planner.hidden = false;
    }
  },
  describe(fields, state) {
    const legacy = fields.style.value === 'cullenect_legacy';
    $('#socket').hidden = fields.style.value === 'disabled';
    if (legacy || ($('#socket').hidden && !fields.units.validity.valid)) fields.units.value = '1';
    for (const [key, limit] of [
      ['units', legacy ? 1 : fields.width.valueAsNumber],
      ['columns', fields.width.valueAsNumber],
      ['rows', fields.depth.valueAsNumber],
    ]) {
      const f = fields[key];
      if (limit > 0 && limit <= 8) {
        f.max = limit;
        if (f.valueAsNumber > limit) f.value = limit;
      }
    }
    const s = state();
    $('#lip-fit').hidden = s.lip === 'none';
    $('#top-fit').hidden = !s.relief;
    $('#summary').textContent = [s.width, s.depth, s.height].join(' × ') + ' U';
    $('#measure').textContent = '';
    $('#pitch').textContent = '42 mm grid · 7 mm height units, excluding lip';
    $('#size').textContent = s.units + 'U label · ' + (42 * s.units - 6) + ' × 11 mm';
    $('#hint').textContent =
      s.units === 1
        ? legacy
          ? 'Enable V1-compatible latches in the planner.'
          : 'Turn off V1-compatible latches in the planner.'
        : 'Match the width in the label planner.';

    parameters(s);
    return s;
  },
  file(s) {
    return (
      'bin-' +
      [s.width, s.depth, s.height].join('x') +
      (s.style === 'disabled' ? '' : '-' + s.style + '-' + s.units + 'u')
    );
  },
});
