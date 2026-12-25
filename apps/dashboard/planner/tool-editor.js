import { defaultTool, toolFit, toolShape } from '../bins/tool-bin.js';
import { fitSheet } from './fit-sheet.js';
import { photoDialog } from './photo.js';

export function sketch(bin) {
  const { points, grips, radius } = toolShape(bin.tool);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const w = 42 * bin.w,
    d = 42 * bin.d;
  svg.setAttribute('viewBox', [-w / 2, -d / 2, w, d].join(' '));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pocket-sketch');
  function element(tag, attrs) {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  element('rect', {
    x: -w / 2 + 1,
    y: -d / 2 + 1,
    width: w - 2,
    height: d - 2,
    rx: 4,
    fill: 'none',
    stroke: 'currentColor',
    opacity: 0.5,
  });
  element('polygon', {
    points: points.join(' '),
    stroke: 'currentColor',
    'stroke-width': bin.tool.clearance * 2,
    'stroke-linejoin': 'round',
  });
  for (const [cx, cy] of grips) element('circle', { cx, cy, r: radius });
  return svg;
}

export function toolDialog(parent, plan, bin, position, place) {
  const dialog = document.createElement('dialog');
  dialog.className = 'planner-dialog pocket-dialog';
  dialog.setAttribute('aria-labelledby', 'pocket-title');
  const initial = bin?.tool ?? defaultTool;
  let points = initial.points;
  dialog.innerHTML = `<form>
    <div class="dialog-title"><h2 id="pocket-title">${bin ? 'Edit' : 'Add'} tool pocket</h2><button type="button" aria-label="Close">×</button></div>
    <div class="row">
      <label class="grow">Tool name<input name="title" maxlength="60" placeholder="Socket wrench"></label>
      <button type="button" id="trace-photo">Trace photo</button>
    </div>
    <div class="pocket-visual"></div>
    <div class="row">
      <label class="grow">Shape<select name="shape"><option value="capsule">Rounded slot</option><option value="rectangle">Rectangle</option><option value="ellipse">Oval</option><option value="trace">Photo outline</option></select></label>
      <label class="grow">Rotation<select name="turn"><option value="0">0°</option><option value="1">90°</option><option value="2">180°</option><option value="3">270°</option></select></label>
    </div>
    <div class="dimensions">
      <label>Width (mm)<input name="width" type="number" required min="1" max="290" step="any"></label>
      <label>Length (mm)<input name="length" type="number" required min="1" max="290" step="any"></label>
      <label>Pocket depth (mm)<input name="depth" type="number" required min=".5" step="any" max="${plan.height * 7 - 7}"></label>
      <label>Clearance per side (mm)<input name="clearance" type="number" required min="0" max="4" step="any"></label>
    </div>
    <div class="row"><label class="grips"><input type="checkbox" role="switch" name="grips">Finger notches</label><button type="button" id="fit-sheet">1:1 fit check (PDF)</button></div>
    <small>Enter the actual tool size. Check that the tool sits low enough for the lid. Pocket depth is measured from the flat surface below the lip.</small>
    <div class="dialog-actions"><span role="status"></span><button type="submit" class="primary">${bin ? 'Save pocket' : 'Add tool'}</button></div>
  </form>`;
  parent.append(dialog);
  const $ = (s) => dialog.querySelector(s),
    form = $('form'),
    f = form.elements;
  f.title.value = bin?.text ?? '';
  for (const name of ['shape', 'width', 'length', 'depth', 'turn', 'clearance'])
    f.namedItem(name).value = initial[name];
  f.grips.checked = initial.grips;
  const status = $('[role=status]'),
    submit = $('[type=submit]'),
    visual = $('.pocket-visual');
  const preview = () => {
    submit.disabled = $('#fit-sheet').disabled = true;
    visual.replaceChildren();
    $('option[value=trace]').disabled = !points;
    try {
      const tool = { shape: f.shape.value, grips: f.grips.checked, turn: Number(f.turn.value) };
      for (const name of ['width', 'length', 'depth', 'clearance'])
        tool[name] = f.namedItem(name).valueAsNumber;
      if (tool.shape === 'trace') tool.points = points;
      const { cols, rows } = toolShape(tool);
      const rotate = bin && (initial.turn + tool.turn) % 2;
      const w = Math.max(cols, rotate ? bin.d : (bin?.w ?? 0)),
        d = Math.max(rows, rotate ? bin.w : (bin?.d ?? 0));
      toolFit(tool, w, d, plan.height);
      if (w > 7 || d > 7) throw Error('This pocket exceeds the 7 × 7 bin limit.');
      const next = { w, d, tool, text: f.title.value.trim() };
      visual.append(sketch(next));
      $('#fit-sheet').disabled = false;
      $('#fit-sheet').onclick = () => {
        const link = document.createElement('a');
        link.download = 'pocket-fit-check.pdf';
        link.href = URL.createObjectURL(new Blob([fitSheet(tool)], { type: 'application/pdf' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      };
      const target = position(next);
      const size = w + ' × ' + d + ' cells';
      if (!target) throw Error(size + ' won’t fit here. Try rotating the pocket or making space.');
      status.textContent = size + ' · ' + plan.height + ' U high';
      submit.disabled = false;
      return target;
    } catch (err) {
      status.textContent = err.message;
    }
  };
  form.oninput = preview;
  form.onsubmit = (e) => {
    e.preventDefault();
    const target = preview();
    if (target) {
      dialog.close();
      place(target);
    }
  };
  $('#trace-photo').onclick = () =>
    photoDialog(dialog, (result) => {
      points = result.points;
      f.width.value = result.width;
      f.namedItem('length').value = result.length;
      f.shape.value = 'trace';
      f.turn.value = '0';
      preview();
      f.width.focus();
    });
  $('button[aria-label]').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  preview();
}
