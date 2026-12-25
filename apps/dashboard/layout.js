import { profiles, storehouse } from './bins/storehouse.js';
import { colorDefaults, colors, colorFields, showColors } from './bins/colors.js';
import { parameters, parts } from './bins/model.js';
import { enqueue } from './queue.js';

import { assemblyMap } from './planner/assembly.js';
import { arrangeDialog } from './planner/arrange.js';
import { previewLayout } from './planner/preview.js';
import { toolFit, toolSource } from './bins/tool-bin.js';
import { toolDialog, sketch } from './planner/tool-editor.js';
import { layoutHistory } from './planner/history.js';
import { partsDialog } from './planner/parts.js';

const journal = layoutHistory();
const fresh = () => ({ profile: 'gf', width: 420, depth: 294, height: 4, bins: [] });
const key = 'makerworkbox.layout.v1';
let plan = fresh(),
  selected = -1;
function grid(p) {
  return p.profile === 'gf' ? [Math.floor(p.width / 42), Math.floor(p.depth / 42)] : [p.width, p.depth];
}
const fronts = (p) => p.profile !== 'gf' && p.width === 10 && p.depth === 4;
const span = (b) => (b.section ? [b.d, b.w] : [b.w, b.d]);
const defaults = { ...colorDefaults, label: 'named', position: 'center', scoop: 0, tape: 9 };
function fits(p, b, skip = -1) {
  if (b.section !== undefined && (!fronts(p) || !['left', 'right'].includes(b.section))) return false;
  if (b.tool !== undefined) {
    if (p.profile !== 'gf' || b.custom !== undefined) return false;
    try {
      toolFit(b.tool, b.w, b.d, p.height);
    } catch {
      return false;
    }
  }
  const [cols, rows] = b.section ? [2, 2] : grid(p);
  const [w, d] = span(b);
  const max = p.profile === 'gf' ? 7 : 10;
  return (
    [b.x, b.y, w, d].every(Number.isInteger) &&
    w > 0 &&
    d > 0 &&
    w <= max &&
    d <= max &&
    b.x >= 0 &&
    b.y >= 0 &&
    b.x + w <= cols &&
    b.y + d <= rows &&
    !p.bins.some((a, i) => {
      if (i === skip || a.section !== b.section) return false;
      const [aw, ad] = span(a);
      return b.x < a.x + aw && b.x + w > a.x && b.y < a.y + ad && b.y + d > a.y;
    })
  );
}
export function validatePlan(p) {
  if (
    p?.caseQuery !== undefined &&
    (typeof p.caseQuery !== 'string' || p.caseQuery.length > 5000 || !p.interior || p.profile !== 'gf')
  )
    throw Error('Check the linked case settings.');
  const o = p.options === undefined ? defaults : p.options;
  if (
    !o ||
    !['plain', 'single', 'shelf', 'rim', 'labelRim', 'band'].includes(o.paint ?? 'plain') ||
    ![o.bodyColor, o.accent].every(
      (c) => c === undefined || (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)),
    ) ||
    (o.band !== undefined && (!Number.isFinite(o.band) || o.band < 0.2)) ||
    !['named', 'snap', 'adhesive', 'none'].includes(o.label) ||
    !['left', 'center', 'right', 'fill'].includes(o.position) ||
    ![6, 9, 12, 18, 24].includes(o.tape) ||
    !(p.profile === 'gf' ? [0, 1] : [0, 12, 18, 24, 32, 40]).includes(o.scoop)
  )
    throw Error('Invalid planner options.');
  const gf = p.profile === 'gf',
    [cols, rows] = grid(p);
  if (
    !(gf || Object.hasOwn(profiles, p.profile)) ||
    ![p.width, p.depth].every(Number.isFinite) ||
    ![cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 24) ||
    !Number.isInteger(p.height) ||
    p.height < 3 ||
    p.height > 20 ||
    !Array.isArray(p.bins) ||
    p.bins.length > 576 ||
    !p.bins.every(
      (b, i) =>
        (b.custom === undefined ||
          (b.custom &&
            typeof b.custom === 'object' &&
            !Array.isArray(b.custom) &&
            Object.entries(b.custom).every(
              ([k, v]) =>
                /^[a-z][a-zA-Z0-9]{0,30}$/.test(k) &&
                ['boolean', 'number', 'string'].includes(typeof v) &&
                String(v).length <= 60,
            ))) &&
        typeof b.text === 'string' &&
        b.text.length <= 60 &&
        fits(p, b, i),
    )
  )
    throw Error('Check the grid size and make sure all bins fit without overlapping.');
  return p;
}
export const snapshot = () => structuredClone(plan);
export function loadLayout(p, keepHistory = false) {
  validatePlan(p);
  localStorage.setItem(key, JSON.stringify(p));
  if (!keepHistory) journal.reset();
  plan = structuredClone(p);
  selected = -1;
}
try {
  plan = validatePlan(JSON.parse(localStorage.getItem(key)));
} catch {}
function settings(b) {
  const { profile, height, options: o = defaults } = plan;
  const snap = o.label === 'snap' || (o.label === 'named' && !!b.text.trim());
  const tape = o.label === 'adhesive';
  const common = {
    paint: o.paint,
    bodyColor: o.bodyColor,
    accent: o.accent,
    band: o.band,
    columns: 1,
    rows: 1,
    units: 1,
    position: o.position,
    ledge: o.tape,
    ...b.custom,
    width: b.w,
    depth: b.d,
  };
  if (b.tool)
    return {
      ...common,
      height,
      wall: 'back',
      lip: 'reduced',
      style: 'disabled',
      scoop: false,
      tool: b.tool,
      paint: ['shelf', 'labelRim'].includes(common.paint) ? 'rim' : common.paint,
    };
  return profile === 'gf'
    ? {
        height,
        style: tape ? 'adhesive' : snap ? 'cullenect' : 'disabled',
        wall: 'back',
        lip: 'reduced',
        scoop: !!o.scoop,
        ...common,
      }
    : {
        ...profiles[profile],
        wall: 1.2,
        reinforcement: 0.8,
        slope: 45,
        scoop: o.scoop,
        label: tape ? 'adhesive' : snap ? 'v2' : 'none',
        distribution: 'one',
        ...common,
        profile,
      };
}

// The active case can be reached through either toolbar. A stale child or a
// template draft must never substitute another project for the linked shell.
function caseKey(query) {
  const p = new URLSearchParams(query);
  p.delete('part');
  p.sort();
  return p.toString();
}
window.linkedCaseQuery = () => {
  if (!plan.interior || plan.profile !== 'gf') return '';
  const p = new URLSearchParams(plan.caseQuery);
  p.set('width', plan.width / 42);
  p.set('depth', plan.depth / 42);
  if (!p.has('bottom')) p.set('bottom', plan.height);
  p.set('part', 'assembled_open');
  return p.toString();
};
window.updateLinkedCase = (frame, previous, params) => {
  if (
    !plan.interior ||
    frame !== document.querySelector('iframe[title="Cases"]') ||
    caseKey(previous) !== caseKey(window.linkedCaseQuery()) ||
    Number(params.get('width')) * 42 !== plan.width ||
    Number(params.get('depth')) * 42 !== plan.depth
  )
    return;
  const saved = params.toString();
  if (saved.length > 5000 || caseKey(saved) === caseKey(plan.caseQuery)) return;
  const before = JSON.stringify(plan);
  journal.relink(plan.caseQuery, saved);
  plan.caseQuery = saved;
  try {
    if (localStorage.getItem(key) === before) localStorage.setItem(key, JSON.stringify(plan));
  } catch {
    // The live case remains usable. Planner reports storage errors on the next edit.
  }
};

window.designInterior = ({ width, depth, bottom }, caseQuery) => {
  const sameCase =
    plan.interior &&
    plan.width === width * 42 &&
    plan.depth === depth * 42 &&
    caseKey(caseQuery) === caseKey(window.linkedCaseQuery());
  const area = {
    width: width * 42,
    depth: depth * 42,
    height: Math.min(sameCase ? plan.height : 20, bottom),
    interior: true,
    caseQuery: sameCase && plan.caseQuery ? plan.caseQuery : caseQuery,
  };
  if (
    plan.bins.length &&
    plan.profile === 'gf' &&
    !plan.interior &&
    !confirm('Use this layout for the case? Its dimensions and bin height will change.')
  )
    return;
  const next = { ...(plan.profile === 'gf' ? plan : fresh()), ...area };
  try {
    if (plan.profile !== 'gf') throw Error();
    validatePlan(next);
  } catch {
    if (
      plan.bins.length &&
      !confirm('Replace the current layout with an empty case? Cancel to save your project first.')
    )
      return;
    next.bins = [];
  }
  loadLayout(next, true);
  location.hash = '#planner';
};
window.caseContents = ({ width, depth, bottom }, query) => {
  if (!plan.interior) return [];
  if (plan.profile !== 'gf' || plan.width !== width * 42 || plan.depth !== depth * 42)
    throw Error('Case size changed. Select Design interior to update the layout.');
  if (plan.caseQuery && query !== undefined && caseKey(query) !== caseKey(window.linkedCaseQuery()))
    throw Error(
      'These bins belong to another case. Return to the linked case from Planner or select Design interior to link this one.',
    );
  return plan.bins.map((bin) => {
    const config = settings(bin);
    parameters(config);
    if (config.height > bottom)
      throw Error('A bin exceeds the base height. Reduce its height in Planner.');
    return { x: bin.x, y: bin.y, text: bin.text, settings: config };
  });
};
export function layout({ body, close, note, open }) {
  const $ = (s) => body.querySelector(s);
  const gf = plan.profile === 'gf',
    [cols, rows] = grid(plan);
  body.innerHTML = `<section class="plan-settings"><h2>${plan.interior ? 'Case interior' : 'Plan a drawer or case'}</h2>
  ${plan.interior ? '<button id="return-case" class="primary">Return to case</button>' : ''}
  <div class="row"><label>System<select id="system"><option value="gf">${plan.interior ? 'Gridfinity case' : 'Gridfinity drawer'}</option><option value="high">HF medium · New</option><option value="short">HF medium · ⚠️ Old</option><option value="tall">HF large</option></select></label>
  <label>${gf ? 'Width (mm)' : 'Columns'}<input type="number" id="wide" value="${plan.width}"></label>
  <label>${gf ? 'Depth (mm)' : 'Rows'}<input type="number" id="deep" value="${plan.depth}"></label>
  ${gf ? '<label>Height (U)<input type="number" id="high" value="' + plan.height + '"></label>' : ''}
  <button id="apply">Apply size</button></div>
  <p>${gf ? '42 mm grid · ' + +(plan.width - cols * 42).toFixed(2) + ' × ' + +(plan.depth - rows * 42).toFixed(2) + ' mm remaining along the edges.' : 'The 10 × 4 case includes two rotated 2 × 2 sections beside the handle. Custom sizes use a rectangular grid.'}</p>
  ${gf && !plan.interior ? '<div class="case-actions"><button id="fit-bins">Fit grid to bins</button><button id="make-case">Build a case around this grid</button></div>' : ''}
  <div class="row card wb-defaults">
  <strong>Bin defaults</strong>
  <label>Labels<select id="label-type"><option value="named">Snap on named bins</option><option value="snap">Snap on all bins</option><option value="adhesive">Adhesive</option><option value="none">None</option></select></label>
  <label>Position<select id="align"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="fill">Full width</option></select></label>
  <label>Tape (mm)<select id="tape">${[6, 9, 12, 18, 24].map((n) => '<option>' + n + '</option>').join('')}</select></label>
  <label>Finger scoop<select id="scoops"><option value="0">None</option>${gf ? '<option value="1">Rounded</option>' : [12, 18, 24, 32, 40].map((n) => '<option value="' + n + '">' + n + ' mm radius</option>').join('')}</select></label>
  <div id="planner-colors">${colorFields(!gf)}</div></div>
  </section><div class="wb-layout"><div>
  <div class="plan-bar">
    <button id="add" class="primary">+ Add bin</button>
    <button id="add-parts">Parts list</button>
    ${gf ? '<button id="add-tool">Add tool</button>' : ''}
    <button id="preview-layout">3D preview</button>
    <button id="plan-reset" aria-haspopup="dialog">Reset</button>
    <div class="plan-history">
      <button id="plan-undo" aria-label="Undo layout change" title="Undo layout change (Ctrl+Z)">↶</button>
      <button id="plan-redo" aria-label="Redo layout change" title="Redo layout change (Ctrl+Shift+Z)">↷</button>
    </div>
  </div>
  <div id="case-grid"><div id="wb-board" class="wb-grid" aria-label="Bin layout"></div>
  ${fronts(plan) ? '<div class="fronts"><div id="left" class="wb-grid" aria-label="Front left"></div><span>Handle<br>↻ 90°</span><div id="right" class="wb-grid" aria-label="Front right"></div></div>' : ''}</div>
  <p id="summary"></p></div><div class="wb-options"><strong>Bin settings</strong>
  <div class="row">
  <label>Width (cells)<input type="number" min="1" id="bw"></label>
  <label>Depth (cells)<input type="number" min="1" id="bd"></label>
  <label class="grow">Label text (optional)<input maxlength="60" id="caption" placeholder="M3 screws"></label></div>
  <div class="row"><button id="rotate">Rotate</button><button id="copy">Duplicate</button><button id="remove">Remove</button><button id="edit">Edit bin</button><button id="plan-scad" title="Open an independent copy of this bin in the SCAD editor">Copy to SCAD</button><button id="inherit" hidden>Use defaults</button>
  ${gf ? '<button id="base">Create baseplate</button>' : ''}</div>
  <p>Drag across empty cells to draw a bin. Drag a bin to move it, or drag its lower right corner to resize. Arrow keys move a selected bin.</p>
  </div></div><div class="row card"><div class="grow"><strong>Parts list</strong><small id="list"></small></div>
  <button id="save">Save project</button><button id="labels">Make labels</button><button class="primary" id="batch">Queue bins</button></div>
  <div class="plan-downloads"><button id="csv">Download parts CSV</button><button id="assembly-map" title="Numbered layout with the front at the bottom">Layout map (SVG)</button></div>`;
  if (plan.interior) {
    const detach = document.createElement('button');
    detach.textContent = 'Use as drawer';
    detach.onclick = () => {
      delete plan.interior;
      delete plan.caseQuery;
      open('layout');
    };
    $('#return-case').after(detach);
    $('#wide').disabled = $('#deep').disabled = true;
    $('#return-case').onclick = () => {
      const frame = document.querySelector('iframe[title="Cases"]');
      const query = window.linkedCaseQuery();
      if (frame) {
        const current = frame.contentWindow.location.search;
        if (caseKey(current) === caseKey(query)) {
          location.hash = '#cases';
          return;
        }
        if (
          !confirm(
            'Replace the open case with the case linked to this layout? Cancel to keep your current case edits.',
          )
        )
          return;
      }
      window.openTool('#cases', query);
    };
  }
  const unapplied = () =>
    $('#wide').valueAsNumber !== plan.width ||
    $('#deep').valueAsNumber !== plan.depth ||
    $('#high').valueAsNumber !== plan.height;
  if ($('#fit-bins'))
    $('#fit-bins').onclick = () => {
      if (unapplied()) return note('Apply your size changes before fitting the grid.');
      try {
        arrangeDialog(body, plan, (next) => {
          try {
            loadLayout(next, true);
            open('layout');
          } catch (err) {
            note(err.message);
          }
        });
      } catch (err) {
        note(err.message);
      }
    };
  if ($('#make-case'))
    $('#make-case').onclick = () => {
      if (unapplied()) return note('Apply your size changes before building a case.');
      if (cols > 12 || rows > 12)
        return note('Cases fit up to 12 × 12 cells. Reduce the grid size first.');
      const frame = document.querySelector('iframe[title="Cases"]');
      const params = new URLSearchParams(frame?.contentWindow.location.search ?? '');
      const shell = { width: cols, depth: rows, bottom: plan.height };
      const resized = Object.entries(shell).some(([k, v]) => Number(params.get(k)) !== v);
      if (
        frame &&
        resized &&
        !confirm('Resize the open case to this grid? This removes its fitted nameplate and insert.')
      )
        return;
      if (resized) {
        params.delete('nameplate');
        params.delete('profileId');
      }
      for (const [k, v] of Object.entries(shell)) params.set(k, v);
      params.set('part', 'assembled_open');
      if (params.get('latch') === 'draw' && plan.height + Number(params.get('lid')) < 9)
        params.set('latch', 'clip');
      if (plan.bins.some((bin) => settings(bin).height > plan.height))
        return note('A custom bin is taller than this case. Increase the grid height first.');
      try {
        loadLayout(
          { ...plan, width: cols * 42, depth: rows * 42, interior: true, caseQuery: params.toString() },
          true,
        );
        journal.record(JSON.stringify(plan), selected);
        window.openTool('#cases', params);
      } catch (err) {
        note(err.message);
      }
    };
  const palette = $('#planner-colors');
  for (const input of palette.querySelectorAll('select,input')) {
    input.value = (plan.options ?? defaults)[input.name] ?? colorDefaults[input.name];
    input.onchange = () => {
      const value = input.type === 'number' ? input.valueAsNumber : input.value;
      if (input.type === 'number' && !(value >= 0.2)) {
        input.value = (plan.options ?? defaults).band;
        return;
      }
      plan.options = { ...defaults, ...plan.options, [input.name]: value };
      paint();
    };
  }
  for (const [id, name] of [
    ['#label-type', 'label'],
    ['#align', 'position'],
    ['#tape', 'tape'],
    ['#scoops', 'scoop'],
  ]) {
    $(id).value = (plan.options ?? defaults)[name];
    $(id).onchange = () => {
      plan.options = {
        ...(plan.options ?? defaults),
        [name]: ['scoop', 'tape'].includes(name) ? Number($(id).value) : $(id).value,
      };
      paint();
    };
  }
  $('#inherit').onclick = () => {
    delete current().custom;
    paint();
  };
  $('#system').value = plan.profile;
  $('#system').onchange = (e) => {
    const profile = e.target.value;
    if (profile === 'gf' || gf) {
      if (plan.bins.length && !confirm('Start a new layout and clear the current bins?')) {
        e.target.value = plan.profile;
        return;
      }
      loadLayout(profile === 'gf' ? fresh() : { ...fresh(), profile, width: 10, depth: 4 }, true);
      open('layout');
    } else {
      loadLayout({ ...plan, profile }, true);
      open('layout');
    }
  };
  $('#apply').onclick = () => {
    const p = {
      ...plan,
      width: $('#wide').valueAsNumber,
      depth: $('#deep').valueAsNumber,
      height: gf ? $('#high').valueAsNumber : 4,
    };
    try {
      loadLayout(p, true);
      open('layout');
    } catch (e) {
      note('Use 1–24 cells per side and 3–20 U height. ' + e.message);
    }
  };
  const board = $('#case-grid');
  const pitch = gf ? 1 : profiles[plan.profile].pitchX / profiles[plan.profile].pitchY;
  const grids = new Map();
  function region(section, el, width, depth, aspect) {
    el.style.gridTemplateColumns = 'repeat(' + width + ',minmax(0,1fr))';
    el.style.gridTemplateRows = 'repeat(' + depth + ',minmax(0,1fr))';
    el.style.aspectRatio = aspect;
    grids.set(section, { section, el, width, depth });
  }
  region(undefined, $('#wb-board'), cols, rows, (cols * pitch) / rows);
  if (fronts(plan)) {
    board.style.setProperty('--front-width', 200 / (cols * pitch) + '%');
    for (const side of ['left', 'right']) region(side, $('#' + side), 2, 2, 1 / pitch);
  }
  board.style.width =
    'min(100%,' + ((cols * pitch) / (rows + (fronts(plan) ? 2 * pitch : 0))) * 52 + 'dvh)';
  function area(el, b) {
    const [w, d] = span(b);
    el.style.gridArea = [b.y + 1, b.x + 1, 'span ' + d, 'span ' + w].join('/');
  }
  function gesture(e, b, i) {
    if (!e.isPrimary || e.button !== 0 || board.onpointermove) return;
    const create = i === plan.bins.length;
    const resize = e.target.classList.contains('grip');
    const moving = !resize && !create;
    const original = grids.get(b.section);
    note();
    const preview = document.createElement('div');
    preview.className = 'drag-preview';
    const summary = $('#summary'),
      before = summary.textContent;
    const cell = (region, event) => {
      const r = region.el.getBoundingClientRect();
      return [
        Math.floor(((event.clientX - r.left) * region.width) / r.width),
        Math.floor(((event.clientY - r.top) * region.depth) / r.height),
      ];
    };
    const [sx, sy] = cell(original, e);
    board.setPointerCapture(e.pointerId);
    function candidate(ev) {
      const region = moving
        ? [...grids.values()].find((g) => {
            const [x, y] = cell(g, ev);
            return x >= 0 && y >= 0 && x < g.width && y < g.depth;
          })
        : original;
      if (!region) return;
      const [x, y] = cell(region, ev);
      if (x < 0 || y < 0 || x >= region.width || y >= region.depth) return;
      if (moving) {
        const next = { ...b, section: region.section };
        const [w, d] = span(next);
        next.x = x - Math.min(sx - b.x, w - 1);
        next.y = y - Math.min(sy - b.y, d - 1);
        return next;
      }
      if (resize && (x < b.x || y < b.y)) return;
      const w = Math.abs(b.x - x) + 1,
        d = Math.abs(b.y - y) + 1;
      return {
        ...b,
        x: Math.min(x, b.x),
        y: Math.min(y, b.y),
        w: b.section ? d : w,
        d: b.section ? w : d,
      };
    }
    function move(ev) {
      if (ev.pointerId !== e.pointerId) return;
      const next = candidate(ev);
      preview.remove();
      if (!next) {
        summary.textContent = 'Outside the grid';
        return;
      }
      const valid = fits(plan, next, i);
      const size = next.w + ' × ' + next.d;
      summary.textContent = size + (valid ? ' cells' : ' · Does not fit');
      const g = grids.get(next.section),
        [w, d] = span(next);
      if (next.x < 0 || next.y < 0 || next.x + w > g.width || next.y + d > g.depth) return;
      preview.textContent = size;
      preview.classList.toggle('blocked', !valid);
      area(preview, next);
      g.el.append(preview);
    }
    function finish(ev) {
      if (ev.pointerId !== e.pointerId) return;
      preview.remove();
      summary.textContent = before;
      board.onpointermove =
        board.onpointerup =
        board.onpointercancel =
        board.onlostpointercapture =
          null;
      if (ev.type !== 'pointerup') return;
      const next = candidate(ev);
      if (!next) return note('Keep the bin inside one section.');
      if (place(next, i)) board.querySelector('.chosen').focus({ preventScroll: true });
    }
    board.onpointermove = move;
    board.onpointerup = board.onpointercancel = board.onlostpointercapture = finish;
  }
  function place(b, i) {
    if (!fits(plan, b, i)) {
      note('That bin overlaps another bin or extends past the edge.');
      return false;
    }
    plan.bins[i] = b;
    selected = i;
    paint();
    return true;
  }
  function findSpace(b) {
    for (const { section, width, depth } of grids.values())
      for (let y = 0; y < depth; y++)
        for (let x = 0; x < width; x++) {
          const next = { ...b, x, y, section };
          if (fits(plan, next)) return next;
        }
  }
  function add(b) {
    const next = findSpace(b);
    if (next) return place(next, plan.bins.length);
    note('No available space for this bin.');
  }
  const current = () => plan.bins[selected];
  function pocket(bin) {
    const index = bin ? selected : plan.bins.length;
    toolDialog(
      body,
      plan,
      bin,
      (b) => {
        if (!bin) return findSpace(b);
        const next = { ...bin, ...b };
        return fits(plan, next, index) ? next : null;
      },
      (b) => place(b, index),
    );
  }
  if (gf) $('#add-tool').onclick = () => pocket();
  $('#add-parts').onclick = () =>
    partsDialog(body, plan, grids, (bins) => {
      selected = plan.bins.length;
      plan.bins.push(...bins);
      paint();
    });
  $('#plan-reset').onclick = () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'planner-dialog';
    dialog.setAttribute('aria-labelledby', 'reset-title');
    dialog.innerHTML = `<h2 id="reset-title">Reset this layout?</h2>
      <p>Clear all bins and tool pockets. Keep the current size and bin defaults.</p>
      ${plan.interior ? '<p>The layout will stay linked to this case.</p>' : ''}
      <p>Saved projects and queued prints stay unchanged. You can undo this reset.</p>
      <div class="dialog-actions">
        <button autofocus value="cancel">Cancel</button>
        ${plan.interior ? '' : '<button value="fresh">Restore planner defaults</button>'}
        <button class="primary" value="clear">Clear bins</button>
      </div>`;
    dialog.onclick = (event) => {
      const button = event.target.closest('button');
      if (button) dialog.close(button.value);
    };
    dialog.onclose = () => {
      dialog.remove();
      if (!['fresh', 'clear'].includes(dialog.returnValue)) return;
      plan = dialog.returnValue === 'fresh' ? fresh() : { ...plan, bins: [] };
      selected = -1;
      open('layout');
      $('#plan-reset').focus({ preventScroll: true });
    };
    body.append(dialog);
    dialog.showModal();
  };
  function travel(redo) {
    const item = journal.move(redo);
    if (!item) return;
    plan = item.plan;
    selected = item.selected;
    const top = body.closest('dialog').scrollTop;
    open('layout');
    body.closest('dialog').scrollTop = top;
    $(redo ? '#plan-undo' : '#plan-redo')?.focus({ preventScroll: true });
  }
  $('#plan-undo').onclick = () => travel(false);
  $('#plan-redo').onclick = () => travel(true);
  body.onkeydown = (e) => {
    if (
      !$('#case-grid') ||
      body.querySelector('dialog[open]') ||
      !(e.ctrlKey || e.metaKey) ||
      e.target.matches('input,textarea,select,[contenteditable]')
    )
      return;
    const key = e.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      e.preventDefault();
      travel(key === 'y' || e.shiftKey);
    }
  };
  $('#add').onclick = () => add({ w: 1, d: 1, text: '' });
  $('#copy').onclick = () => add(current());
  $('#remove').onclick = () => {
    plan.bins.splice(selected, 1);
    selected = -1;
    paint();
  };
  $('#rotate').onclick = () => {
    const b = current(),
      next = { ...b, w: b.d, d: b.w };
    if (b.tool) next.tool = { ...b.tool, turn: (b.tool.turn + 1) % 4 };
    place(next, selected);
  };
  for (const [id, k] of [
    ['#bw', 'w'],
    ['#bd', 'd'],
  ])
    $(id).onchange = (e) => {
      if (!place({ ...current(), [k]: e.target.valueAsNumber }, selected)) e.target.value = current()[k];
    };
  let typing;
  $('#caption').onfocus = () => {
    typing = {};
  };
  $('#caption').oninput = (e) => {
    current().text = e.target.value;
    paint(typing);
  };
  $('#plan-scad').onclick = async (e) => {
    const bin = current(),
      button = e.currentTarget;
    const s = settings(bin);
    button.disabled = true;
    try {
      const src = gf
        ? await parts(
            '/bins/lib/bin.scad',
            'gridfinity-extended.scad',
            'set_environment(',
            parameters(s),
          )
        : await parts('/bins/storehouse.scad', 'storehouse.scad', 'difference() {', storehouse(s));
      if (!button.isConnected || bin !== current()) return;
      if (s.tool) src.call = toolSource(src.call);
      const name =
        (gf ? (s.tool ? 'tool-pocket' : 'gridfinity') : 'hf-bin') + '-' + s.width + 'x' + s.depth;
      window.editModel({ name, ...src });
    } catch (err) {
      note(err.message);
    } finally {
      button.disabled = !current();
    }
  };
  $('#edit').onclick = () => {
    if (current().tool) return pocket(current());
    const bin = current(),
      original = JSON.stringify(settings(bin));
    const args = settings(bin);
    for (const k of Object.keys(args)) {
      if (args[k] === true) args[k] = 'on';
      if (args[k] === false) delete args[k];
    }
    const token = crypto.randomUUID();
    window.layoutEdit = {
      token,
      apply(next, initial) {
        const index = plan.bins.indexOf(bin);
        if (index < 0 || JSON.stringify(settings(bin)) !== original)
          throw Error('This bin changed in the planner. Reopen it from the layout.');
        if (!gf && next.profile !== plan.profile) throw Error('Choose the same case as the layout.');
        const custom = { ...bin.custom };
        for (const k of new Set([...Object.keys(initial), ...Object.keys(next)])) {
          if (
            ['width', 'depth', 'profile', 'across', 'along'].includes(k) ||
            Object.is(initial[k], next[k])
          )
            continue;
          if (next[k] === undefined) {
            if (typeof initial[k] === 'boolean') custom[k] = false;
            else delete custom[k];
          } else if (typeof next[k] !== 'number' || Number.isFinite(next[k])) custom[k] = next[k];
        }
        const updated = { ...bin, w: next.width, d: next.depth, custom };
        if (!Object.keys(custom).length) delete updated.custom;
        if (!fits(plan, updated, index))
          throw Error('This size overlaps another bin or extends past the edge.');
        (gf ? parameters : storehouse)(settings(updated));
        plan.bins[index] = updated;
        selected = index;
        delete window.layoutEdit;
        location.hash = '#planner';
      },
    };
    window.openTool(gf ? '#bins' : '#storehouse', { ...args, layoutEdit: token });
  };
  if (gf)
    $('#base').onclick = () => {
      if (plan.width > 900 || plan.depth > 900)
        return note('Baseplates support up to 900 mm on each side.');
      close();
      window.openTool('#gridclick', { plate_size: [plan.width, plan.depth] });
    };
  function matchingLabels() {
    return plan.bins.flatMap((b) => {
      const s = settings(b);
      if (!b.text.trim() || (gf ? s.style !== 'cullenect' : s.label !== 'v2')) return [];
      const count = gf
        ? 1
        : (['columns', 'each'].includes(s.distribution) ? s.columns : 1) *
          (['rows', 'each'].includes(s.distribution) ? s.rows : 1);
      return Array.from({ length: Math.min(201, count) }, () => ({
        text: b.text.trim(),
        units: s.units,
      }));
    });
  }
  $('#labels').onclick = () => {
    const labels = matchingLabels();
    const texts = labels.map((b) => b.text);
    try {
      window.makeLabels({
        system: gf ? 'gf' : 'hf',
        units: 1,
        texts,
        widths: labels.map((b) => b.units),
      });
      close();
    } catch (e) {
      note(e.message);
    }
  };
  $('#save').onclick = () => open('projects');
  $('#assembly-map').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(assemblyMap(plan, settings));
    a.download = 'bin-layout.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  $('#csv').onclick = () => {
    const data = plan.bins.map((b, index) =>
      [
        plan.profile,
        b.section || 'main',
        b.x + 1,
        b.y + 1,
        b.w,
        b.d,
        settings(b).height * (gf ? 7 : 1),
        '"' + b.text.replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"',
        index + 1,
        b.tool?.shape ?? '',
        b.tool?.width ?? '',
        b.tool?.length ?? '',
        b.tool?.depth ?? '',
        b.tool?.clearance ?? '',
        b.tool ? b.tool.turn * 90 : '',
        b.tool ? Number(b.tool.grips) : '',
      ].join(','),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [
          [
            'system,section,column,row,width_cells,depth_cells,body_mm,label,map_id,pocket,width_mm,length_mm,pocket_depth_mm,clearance_mm,rotation_deg,notches',
            ...data,
          ].join('\r\n'),
        ],
        {
          type: 'text/csv',
        },
      ),
    );
    a.download = 'bin-layout.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  function groups() {
    const map = new Map();
    for (const b of plan.bins) {
      const s = settings(b);
      const type = gf ? s.style : s.label;
      const name =
        (gf ? 'Gridfinity' : 'HF ' + plan.profile) +
        ' ' +
        b.w +
        ' × ' +
        b.d +
        (['v2', 'cullenect'].includes(type) ? ' · snap' : type === 'adhesive' ? ' · tape' : '') +
        (s.scoop ? ' · scoop' + (gf ? '' : ' ' + s.scoop + ' mm') : '') +
        (b.custom ? ' · custom' : '') +
        (b.tool
          ? ' · ' +
            (b.text.trim() || b.tool.shape) +
            ' · ' +
            b.tool.width +
            ' × ' +
            b.tool.length +
            ' × ' +
            b.tool.depth +
            ' mm · ' +
            b.tool.turn * 90 +
            '° · ' +
            b.tool.clearance +
            ' mm clearance' +
            (b.tool.grips ? ' · notches' : '')
          : '');
      const key = JSON.stringify([s, b.tool ? b.text : '']);
      if (!map.has(key))
        map.set(key, { name, kind: 'bin', model: gf ? 'bins' : 'storehouse', settings: s, qty: 0 });
      map.get(key).qty++;
    }
    return [...map.values()];
  }
  $('#preview-layout').onclick = () => previewLayout(body, plan, settings);
  $('#batch').onclick = () => {
    enqueue(...groups());
    open('queue');
  };
  function paint(edit) {
    note();
    const json = JSON.stringify(plan);
    journal.record(json, selected, edit);
    $('#plan-undo').disabled = !journal.undo;
    $('#plan-redo').disabled = !journal.redo;
    try {
      localStorage.setItem(key, json);
    } catch {
      note('Storage full. This layout is only available in this tab.');
    }
    for (const { el } of grids.values()) el.replaceChildren();
    const o = plan.options ?? defaults;
    showColors(palette);
    $('#tape').parentElement.hidden = o.label !== 'adhesive';
    $('#align').disabled = o.label === 'none';
    $('#inherit').hidden = !current()?.custom;
    const chosen = current();
    $('#edit').textContent = chosen?.tool ? 'Edit pocket' : 'Edit bin';
    $('#caption').parentElement.firstChild.textContent = chosen?.tool
      ? 'Tool name'
      : 'Label text (optional)';
    $('#caption').placeholder = chosen?.tool ? 'Socket wrench' : 'M3 screws';
    for (const id of ['#bw', '#bd', '#caption', '#remove', '#copy', '#rotate', '#edit', '#plan-scad'])
      $(id).disabled = !chosen;
    $('#bw').value = chosen?.w ?? '';
    $('#bd').value = chosen?.d ?? '';
    if (document.activeElement !== $('#caption')) $('#caption').value = chosen?.text ?? '';
    const free = cols * rows + (fronts(plan) ? 8 : 0) - plan.bins.reduce((n, b) => n + b.w * b.d, 0);
    $('#summary').textContent =
      cols +
      ' × ' +
      rows +
      ' grid · ' +
      plan.bins.length +
      (plan.bins.length === 1 ? ' bin · ' : ' bins · ') +
      free +
      ' empty cells';
    $('#list').textContent =
      groups()
        .map((g) => g.qty + ' × ' + g.name)
        .join(' / ') || 'Add your first bin to begin.';
    if ($('#fit-bins')) $('#fit-bins').disabled = !plan.bins.length;
    $('#labels').disabled = !matchingLabels().length;
    $('#preview-layout').disabled =
      $('#batch').disabled =
      $('#csv').disabled =
      $('#assembly-map').disabled =
        !plan.bins.length;
    for (const b of plan.bins) {
      try {
        (gf ? parameters : storehouse)(settings(b));
        colors(settings(b), !gf);
      } catch (err) {
        note((b.text || b.w + ' × ' + b.d) + ' · ' + err.message);
        $('#batch').disabled = true;
        break;
      }
    }
    function tile(b, i) {
      const el = document.createElement('button');
      area(el, b);
      grids.get(b.section).el.append(el);
      el.onpointerdown = (e) => gesture(e, b, i);
      el.onclick = () => {
        if (place(b, i)) board.querySelector('.chosen').focus({ preventScroll: true });
      };
      return el;
    }
    for (const { section, width, depth } of grids.values())
      for (let y = 0; y < depth; y++)
        for (let x = 0; x < width; x++) {
          const b = { x, y, section, w: 1, d: 1, text: '' };
          if (!fits(plan, b)) continue;
          tile(b, plan.bins.length).setAttribute(
            'aria-label',
            (section ? 'Front ' + section + ' · ' : '') + 'Add at column ' + (x + 1) + ' row ' + (y + 1),
          );
        }
    plan.bins.forEach((b, i) => {
      const el = tile(b, i);
      el.className = 'tile' + (i === selected ? ' chosen' : '');
      const [w, d] = span(b);
      if (d > w) el.classList.add('vertical');
      el.textContent = b.text || b.w + ' × ' + b.d;
      try {
        const c = colors(settings(b), !gf);
        if (c) {
          el.style.background = c.body;
          const rgb = c.body.match(/[0-9a-f]{2}/gi).map((hex) => parseInt(hex, 16));
          el.style.color = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 150 ? '#111' : 'white';
          if (c.accent) el.style.boxShadow = 'inset 0 0 0 4px ' + c.accent;
        }
      } catch {}
      el.title = el.textContent + ' · ' + b.w + ' × ' + b.d;
      if (b.tool) {
        const name = document.createElement('span');
        name.textContent = el.textContent;
        el.classList.add('tool-tile');
        el.replaceChildren(sketch(b), name);
      }
      if (i === selected) {
        const grip = document.createElement('span');
        grip.className = 'grip';
        grip.title = 'Drag to resize';
        el.append(grip);
      }
      el.onkeydown = (e) => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
          e.key
        ];
        if (!delta) return;
        e.preventDefault();
        if (place({ ...b, x: b.x + delta[0], y: b.y + delta[1] }, i))
          board.querySelector('.chosen').focus();
      };
    });
  }
  paint();
}
