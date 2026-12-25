import { measure, estimate, drawing } from './measure.js';
const form = document.querySelector('#options,#settings');
const bar = document.createElement('div'),
  box = document.createElement('dialog');
bar.className = 'bench-bar';
box.className = 'bench-box';
bar.innerHTML =
  '<button type="button" id="undo-edit" title="Undo (Ctrl+Z)">Undo</button><button type="button" id="redo-edit" title="Redo (Ctrl+Y)">Redo</button><button type="button" id="presets-open">Presets</button><button type="button" id="inspect-open">Inspect</button>';
form.prepend(bar);
document.body.append(box);
const [undo, redo, presets, inspect] = bar.children,
  tool = location.pathname,
  key = 'makerworkbox.presets.v1',
  pending = 'workbox.history.' + tool;
let state = { past: [], next: [], current: location.search },
  last = 0;
try {
  const saved = JSON.parse(sessionStorage.getItem(pending));
  sessionStorage.removeItem(pending);
  if (saved?.current === location.search) state = saved;
} catch {}
const update = () => {
  undo.disabled = !state.past.length;
  redo.disabled = !state.next.length;
};
function record(value, group = true) {
  if (state.current === value) return;
  // Changing the preview part doesn't change the design.
  if (tool.startsWith('/bins/cases/')) {
    const design = (query) => {
      const params = new URLSearchParams(query);
      params.delete('part');
      return params.toString();
    };
    if (design(state.current) === design(value)) {
      state.current = value;
      return;
    }
  }
  const now = performance.now();
  if (!group || !last || now - last > 550) state.past = [...state.past.slice(-39), state.current];
  last = now;
  state.current = value;
  state.next = [];
  update();
}
window.recordDesign = () => record(location.search);
function restore() {
  sessionStorage.setItem(pending, JSON.stringify(state));
  const target = new URL(tool + state.current, location.origin);
  window.restorePlannerEdit?.(target);
  location.replace(target);
}
function move(from, to) {
  if (!from.length) return;
  to.push(state.current);
  state.current = from.pop();
  restore();
}
undo.onclick = () => move(state.past, state.next);
redo.onclick = () => move(state.next, state.past);
update();
addEventListener('keydown', (e) => {
  if (
    !(e.ctrlKey || e.metaKey) ||
    e.altKey ||
    box.open ||
    e.target.closest('input,textarea,select,[contenteditable]')
  )
    return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') {
    e.preventDefault();
    (k === 'y' || e.shiftKey ? redo : undo).click();
  }
});
function dialog(title, html) {
  box.innerHTML =
    '<div class="bench-head"><strong>' +
    title +
    '</strong><button type="button" aria-label="Close">×</button></div>' +
    html +
    '<p role="status"></p>';
  box.querySelector('button').onclick = () => box.close();
  if (!box.open) box.showModal();
}
const $ = (s) => box.querySelector(s);
presets.onclick = () => {
  dialog(
    'Design presets',
    '<form><input required maxlength="60" aria-label="Preset name" placeholder="Preset name"><button>Save preset</button></form><div id="saved-designs"></div>',
  );
  const data = JSON.parse(localStorage.getItem(key) || '[]');
  function save(list) {
    try {
      if (list.length > 200) throw Error();
      localStorage.setItem(key, JSON.stringify(list));
      presets.click();
    } catch {
      $('[role=status]').textContent = 'Could not save. Remove a preset or check browser storage.';
    }
  }
  $('form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('input').value.trim();
    if (!name) return;
    const index = data.findIndex((p) => p.tool === tool && p.name === name);
    if (index >= 0 && !confirm('Replace this preset?')) return;
    try {
      const query = window.captureBaseplate?.() ?? location.search;
      if (!form.checkValidity() || query.length > 5000) throw Error();
      save([...data.filter((_, i) => i !== index), { tool, name, query }]);
    } catch {
      $('[role=status]').textContent = 'Check the design before saving.';
    }
  };
  for (const p of data.filter((p) => p.tool === tool)) {
    const row = document.createElement('div');
    row.className = 'bench-head';
    row.innerHTML = '<button></button><button>Delete</button>';
    row.firstChild.textContent = p.name;
    row.firstChild.onclick = () => {
      record(p.query, false);
      restore();
    };
    row.lastChild.onclick = () => save(data.filter((v) => v !== p));
    $('#saved-designs').append(row);
  }
};
function download(ext, content) {
  const url = URL.createObjectURL(new Blob([content])),
    a = document.createElement('a');
  a.href = url;
  a.download = 'workbox-view.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
window.releaseMesh = () => {
  window.printModel = null;
  if (box.open && $('#analysis')) box.close();
};
inspect.onclick = () => {
  const { models = [], stats = {}, cached } = window.printModel || {};
  const time = Object.entries(stats)
    .filter(([k, v]) => k.endsWith('Ms') && Number.isFinite(v))
    .map(([k, v]) => k.slice(0, -2) + ' ' + Math.round(v) + ' ms')
    .join(' · ');
  dialog('Print inspection', '<div id="analysis"></div>');
  $('#analysis').textContent = (cached ? 'Cached · ' : '') + time;
  if (!models.length) {
    $('[role=status]').textContent = 'Choose a printable part and wait for the preview.';
    return;
  }
  const props = [
    ['density', 'Density (g/cm³)', 1.24],
    ['infill', 'Infill (%)', 15],
    ['shell', 'Shell (mm)', 0.8],
    ['price', 'Price ($/kg)', 20],
    ['flow', 'Flow (mm³/s)', 8],
  ];
  $('#analysis').insertAdjacentHTML(
    'afterend',
    '<select aria-label="Print mesh" id="part-idx"></select><p id="checks"></p><div class="bench-fields">' +
      props
        .map(
          ([k, t, v]) =>
            '<label>' +
            t +
            '<input id="' +
            k +
            '" type="number" step="any" min="0" required value="' +
            v +
            '"></label>',
        )
        .join('') +
      '</div><p id="mass"></p><small>Estimates use surface area × shell thickness plus infill. Time excludes travel and warm-up. Check supports, corners and sampled wall spans in your slicer.</small><hr><div class="bench-head"><select aria-label="Drawing view"><option value="2">Top</option><option value="1">Front</option><option value="0">Side</option></select><button>SVG</button><button>DXF</button><button>Print / PDF</button></div><div id="draft"></div><small>Projected contours in mm. Internal and hidden outlines may overlap.</small>',
  );
  const select = $('#part-idx'),
    view = $('.bench-head select');
  models.forEach((m, i) =>
    select.add(new Option('Part ' + (i + 1) + ' × ' + (m.zOffsets?.length || 1), i)),
  );
  let mesh, report, copies;
  function recalc() {
    const values = Object.fromEntries(props.map(([k]) => [k, $('#' + k).valueAsNumber]));
    if (
      !props.every(([k]) => $('#' + k).checkValidity()) ||
      !values.flow ||
      !values.density ||
      values.infill > 100
    ) {
      $('#mass').textContent = 'Check material settings and use 0–100% infill.';
      return;
    }
    const r = estimate(report, values);
    $('#mass').textContent =
      (r.grams * copies).toFixed(2) +
      ' g · $' +
      (r.cost * copies).toFixed(2) +
      ' · ' +
      Math.ceil(r.minutes * copies) +
      ' min of extrusion';
  }
  function draw() {
    const { svg, dxf } = drawing(mesh, report, +view.value);
    $('#draft').innerHTML = svg;
    const [a, b, c] = box.querySelectorAll('.bench-head select ~ button');
    a.onclick = () => download('svg', svg);
    b.onclick = () => download('dxf', dxf);
    c.onclick = () => window.print();
  }
  select.onchange = () => {
    const m = models[+select.value];
    mesh = m.bytes;
    report = measure(mesh);
    copies = m.zOffsets?.length || 1;
    const p = window.currentPrinter?.(),
      [w, d, h] = report.size;
    const notes = [
      report.size.map((n) => +n.toFixed(2)).join(' × ') + ' mm',
      (report.volume / 1000).toFixed(2) + ' cm³ per part',
    ];
    if (
      p &&
      (((w > p.width || d > p.depth) && (d > p.width || w > p.depth)) ||
        h + (m.zOffsets?.at(-1) || 0) > p.height)
    )
      notes.push('Exceeds printer limits');
    if (report.overhang > 0.1)
      notes.push(Math.ceil(report.overhang) + ' mm² steeper than 45° from vertical');
    if (report.thin < (p?.nozzle || 0.4) * 2)
      notes.push('Narrow span ' + report.thin.toFixed(2) + ' mm');
    $('#checks').textContent = notes.join(' · ');
    recalc();
    draw();
  };
  view.onchange = draw;
  $('.bench-fields').oninput = recalc;
  select.onchange();
};
