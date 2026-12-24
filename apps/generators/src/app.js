import { designer } from './designer.js';
import { parameters, parts } from './model.js';
import { bedWarning, labelButton } from './printer.js';
const $ = (s) => document.querySelector(s);
const steps = [
  ['dimensions', 'width', 'Width', 2, 7],
  ['dimensions', 'depth', 'Depth', 1, 7],
  ['dimensions', 'height', 'Height', 4, 20],
  ['chambers', 'columns', 'Columns', 1, 7],
  ['chambers', 'rows', 'Rows', 1, 7],
  ['labelWidth', 'units', 'Label width (U)', 1, 7],
];
const checkBed = bedWarning($('#bed-warning'));
const showPlanner = labelButton($('#planner'), () => ({
  system: 'gf', units: $('#units').valueAsNumber, texts: [],
}));

designer({
  steps,
  configure(form, fields) {
    if (!fields.position.value) fields.position.value = 'fill';
  },
  describe(fields, state) {
    const tape = fields.style.value === 'adhesive';
    $('#socket').hidden = fields.style.value === 'disabled';
    $('#tape').hidden = !tape;
    $('#custom-tape').hidden = !tape || fields.ledge.value !== 'custom';
    showPlanner(false);
    const fillTape = tape && fields.position.value === 'fill';
    $('#labelWidth').hidden = fillTape;
    if ((fillTape || $('#socket').hidden) && !fields.units.validity.valid) fields.units.value = '1';
    for (const [key, limit] of [
      ['units', fields.width.valueAsNumber],
      ['columns', fields.width.valueAsNumber],
      ['rows', fields.depth.valueAsNumber],
    ]) {
      const f = fields[key];
      if (limit > 0 && limit <= 7) {
        f.max = limit;
        if (f.valueAsNumber > limit) f.value = limit;
      }
    }
    const s = state();
    checkBed(42 * s.width - 0.5, 42 * s.depth - 0.5);
    $('#lip-fit').hidden = s.lip === 'none';
    $('#top-fit').hidden = !s.relief;
    $('#summary').textContent = [s.width, s.depth, s.height].join(' × ') + ' U';
    $('#measure').textContent = '';
    $('#pitch').textContent = '42 mm grid · 7 mm height units, excluding lip';
    $('#size').textContent = $('#hint').textContent = '';
    const model = parameters(s);
    showPlanner(s.style === 'cullenect');
    if (tape) {
      $('#size').textContent = model.label_relief[0] + ' × ' + +model.label_relief[1].toFixed(1) + ' mm inset';
      $('#hint').textContent = 'Cut ' + (s.ledge === 'custom' ? s.customTape : s.ledge) +
        ' mm tape to ' + (model.label_relief[0] - 0.5) + ' mm or shorter.';
    } else {
      $('#size').textContent = s.units + 'U label · ' + (42 * s.units - 6) + ' × 11 mm';
      $('#hint').textContent = 'Cullenect V2 snap label';
    }
    return s;
  },
  source: (s) => parts('./lib/bin.scad', 'gridfinity-extended.scad', 'set_environment(', parameters(s)),
  file(s) {
    const name = 'bin-' + [s.width, s.depth, s.height].join('x');
    if (s.style === 'adhesive') {
      const width = s.position === 'fill' ? s.width : s.units;
      const tape = s.ledge === 'custom' ? s.customTape : s.ledge;
      return name + '-tape-' + tape + 'mm-' + width + 'u-' + s.wall + '-' + s.position;
    }
    return s.style === 'disabled' ? name : name + '-' + s.style + '-' + s.units + 'u';
  },
});
