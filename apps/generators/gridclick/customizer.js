import { openSlicer } from '../bins/slicer.js';
import { CustomizerViewer } from './customizer-viewer.js';

const byId = (id) => document.getElementById(id);
const form = byId('settings');
const field = (name) => form.elements.namedItem(name);
const status = byId('status');
const generation = byId('generation');
const previewButton = byId('preview-button');
const exportButton = byId('export-button');
const queueBase = document.createElement('button');
queueBase.id = 'queue-base';
queueBase.className = 'secondary';
queueBase.textContent = '+ Queue';
queueBase.disabled = true;
const editBase = document.createElement('button');
editBase.type = 'button';
editBase.id = 'edit-base';
editBase.className = 'secondary';
editBase.textContent = 'Edit in SCAD';
editBase.title = 'Change the selected segments in the SCAD editor';
if (window.frameElement && parent.document.querySelector('#workbox')) byId('slicer').before(editBase, queueBase);
editBase.onclick = async () => {
  showNotice('error', '');
  try {
    const load = async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw Error('Unable to load ' + path + '.');
      return response;
    };
    const [{ definitions, validate }, { unzipSync, strFromU8 }, schema, archive] = await Promise.all([
      import('./render.js'),
      import('../bins/lib/fflate.js'),
      load('./settings.json').then((response) => response.json()),
      load('./model.zip').then((response) => response.arrayBuffer()),
    ]);
    const s = validate('preview', readOptions(), schema);
    const files = unzipSync(new Uint8Array(archive));
    const library = 'gridflock.scad';
    const source = strFromU8(files[library]);
    const at = source.lastIndexOf('\nif (original_coupon) {');
    if (at < 0) throw Error('Check the GridFlock revision.');
    parent.editModel({
      template: {origin: window.frameElement, hash:'#gridclick',query:window.captureBaseplate()},
      name: 'baseplate-' + s.plate_size.join('x'),
      files: { ...files, [library]: source.slice(0, at + 1) },
      library,
      settings: {
        ...definitions(s, schema),
        original_segment: s.original_segment,
        original_part: s.original_part,
        original_copies: s.original_copies,
      },
      call: s.original_coupon ? source.slice(at) : 'main();',
    });
  } catch (error) {
    showNotice('error', error.message);
  }
};
// The reference engine still expects the full schema for the 4 mm profile.
const fixed = new Set(['original_grid', 'filler_x', 'filler_y', 'filler_fraction',
  'filler_minimum_size', 'intersection_puzzle_fit', 'connector_edge_puzzle',
  'edge_puzzle_gap', 'magnets', 'click', 'hollow', 'solid_base']);
const PLAN_FIELDS =
  /^(printer|plate_size|bed_size|alignment|manual_border|edge_adjust|original_coupon|connector_.*_puzzle|x_segment_algorithm|x_column_count_first|y_row_count_first|separate_edge_padding)/;
const cancel = byId('cancel');
let renderer, rejectJob, projectUrl;

let defaults;
let printers;
let bedModels = new Map();
const selectedBed = () => bedModels.get(field('printer').value);
let viewer;
let working = false;
let hasPreview = false;
let displayRequest;
let revision = 0;
let previewTimer, pendingAction;

function showNotice(id, message = '') {
  const element = byId(id);
  element.textContent = message;
  element.hidden = !message;
}

const historyStats = [];
let reportUrl;
function showStats(stats) {
  historyStats.push(stats);
  if (historyStats.length > 12) historyStats.shift();
  const totals = new Map();
  for (const { stage, ms } of stats.steps) totals.set(stage, (totals.get(stage) || 0) + ms);
  const hits = stats.steps.filter((s) => s.cacheHit).length;
  const count = stats.meshes.reduce((sum, m) => sum + m.triangles * m.copies, 0);
  byId('timing').textContent =
    'Performance · ' +
    (stats.totalMs / 1000).toFixed(2) +
    ' s · ' +
    count.toLocaleString() +
    ' triangles' +
    (hits ? ' · ' + hits + ' cached' : '');
  byId('breakdown').replaceChildren(
    ...[...totals]
      .sort((a, b) => b[1] - a[1])
      .map(([stage, ms]) => {
        const row = document.createElement('div');
        const value = document.createElement('strong');
        value.textContent = ms.toFixed(1) + ' ms';
        row.append(stage, value);
        return row;
      }),
  );
  const engineLine = document.createElement('div');
  engineLine.textContent = 'Engine · ' + stats.engine;
  byId('breakdown').prepend(engineLine);
  if (reportUrl) URL.revokeObjectURL(reportUrl);
  reportUrl = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, runs: historyStats }, null, 2)], {
      type: 'application/json',
    }),
  );
  byId('report').href = reportUrl;
  byId('performance').hidden = false;
  if (performance.getEntriesByName('gridclick:complete').length >= 12)
    performance.clearMarks('gridclick:complete');
  performance.mark('gridclick:complete', { detail: stats });
}

function render(action, settings) {
  renderer ??= new Worker('./worker.js', { type: 'module' });
  return new Promise((resolve, reject) => {
    let timer;
    const finish = (fn, value) => {
      clearTimeout(timer);
      rejectJob = null;
      fn(value);
    };
    rejectJob = (message) => {
      renderer.terminate();
      renderer = null;
      finish(reject, new Error(message));
    };
    function watchdog() {
      clearTimeout(timer);
      timer = setTimeout(
        () => rejectJob('This step took over two minutes. Try a smaller split area.'),
        120000,
      );
    }
    renderer.onerror = () =>
      rejectJob?.('Geometry generation stopped. Try one segment or a smaller split area.');
    renderer.onmessage = ({ data }) => {
      if (data.progress) {
        watchdog();
        status.textContent = data.progress;
        if (data.total) {
          generation.max = data.total;
          generation.value = data.done;
        }
      } else if (data.error) {
        if (data.segments) setSegments(data.segments, -1);
        rejectJob(data.error);
      } else finish(resolve, data.state);
    };
    watchdog();
    renderer.postMessage({ action, settings, engine: byId('engine').value });
  });
}
cancel.onclick = () => rejectJob?.('Rendering canceled.');

function writeField(name, value) {
  const input = field(name);
  if (input.type === 'checkbox') {
    input.checked = value;
    return;
  }
  input.value = name.startsWith('manual_border_') && value === -1 ? '' : String(value);
}

function readField(name, example) {
  const input = field(name);
  if (input.disabled) return example;
  if (input.type === 'checkbox') return input.checked;
  if (typeof example === 'boolean') return input.value === 'true';
  if (name.startsWith('manual_border_') && input.value === '') return example;
  if (typeof example === 'number') return input.value === '' ? NaN : Number(input.value);
  return input.value;
}

function readOptions() {
  const settings = Object.fromEntries(
    Object.entries(defaults).map(([name, value]) => [
      name,
      fixed.has(name) ? value : Array.isArray(value)
        ? value.map((item, i) => readField(`${name}_${i}`, item))
        : readField(name, value),
    ]),
  );
  // The exporter accepts generic dimensions for all non-native machine profiles.
  if (selectedBed()) settings.printer = 'custom';
  return settings;
}

function setSegments(segments, index) {
  const select = field('original_segment');
  const options = segments.map(
    (segment) =>
      new Option(`Segment ${segment.index + 1} · ${segment.cells.join(' × ')}`, segment.index),
  );
  if (index >= 0 && !segments.some((segment) => segment.index === index)) {
    options.push(new Option(`Segment ${index + 1}`, index));
  }
  select.replaceChildren(new Option('All segments', -1), ...options);
  select.value = String(index);
}

function applyOptions(settings) {
  setSegments([], settings.original_segment);
  for (const [name, value] of Object.entries(settings)) {
    if (fixed.has(name)) continue;
    if (Array.isArray(value)) value.forEach((item, i) => writeField(`${name}_${i}`, item));
    else writeField(name, value);
  }
  syncControls();
}

// Presets are for 0.4 mm nozzles and stock beds. Anything else is a custom printer.
function sharedSettings(p) {
  const preset = printers[p.preset];
  const stock = { x1c: [256, 256], x2d: [256, 256], h3c: [330, 320] }[p.preset];
  if (preset && p.nozzle === 0.4 && p.width === stock[0] && p.depth === stock[1])
    return { printer: p.preset, bed_size: preset.bed_size, printer_bed: defaults.printer_bed };
  // Match the presets: 5 mm margins, with 35 mm behind for a prime tower.
  return {
    printer: 'custom',
    bed_size: [Math.max(46, p.width - 10), Math.max(46, p.depth - (p.ams ? 40 : 10))],
    printer_bed: [p.width, p.depth],
  };
}
const dividesPlate = (layer) =>
  layer >= 0.08 && layer <= 0.4 && Math.abs(4 / layer - Math.round(4 / layer)) < 1e-6;

function usePrinter() {
  const p = window.currentPrinter?.();
  if (!p) return;
  const next = sharedSettings(p);
  writeField('printer', next.printer);
  for (const name of ['bed_size', 'printer_bed'])
    next[name].forEach((value, i) => writeField(`${name}_${i}`, value));
  if (dividesPlate(p.layer)) writeField('original_layer', p.layer);
}

function readLocation() {
  const params = new URLSearchParams(location.search);
  function parse(value, type) {
    if (typeof type === 'boolean') return value === 'true' || (value !== 'false' && type);
    if (typeof type === 'number')
      return value.trim() && Number.isFinite(Number(value)) ? Number(value) : type;
    return value;
  }
  const settings = { ...defaults };
  const shared = window.currentPrinter?.();
  if (shared) {
    if (!params.has('printer') && !params.has('bed_size')) Object.assign(settings, sharedSettings(shared));
    if (!params.has('original_layer') && dividesPlate(shared.layer)) settings.original_layer = shared.layer;
  }
  if (Object.hasOwn(printers, params.get('printer')))
    settings.bed_size = printers[params.get('printer')].bed_size;
  for (const [name, value] of Object.entries(settings)) {
    const param = params.get(name);
    if (param === null) continue;
    if (Array.isArray(value)) {
      const items = param.split(',');
      if (items.length === value.length)
        settings[name] = value.map((item, i) => parse(items[i], item));
    } else {
      settings[name] = parse(param, value);
    }
  }
  byId('profile-change').hidden = settings.original_grid;
  if (settings.original_part !== 'stack') settings.original_copies = 1;
  else if (settings.original_copies === 1) settings.original_part = 'body';
  if (!params.has('original_joint_adjustment')) {
    if (params.has('original_joint_clearance')) {
      settings.original_joint_adjustment = Number(
        (parse(params.get('original_joint_clearance'), 0.25) - 0.15).toFixed(6),
      );
    } else if (params.has('intersection_puzzle_fit')) {
      settings.original_joint_adjustment = Number(
        (0.1 - 0.2 * settings.intersection_puzzle_fit).toFixed(6),
      );
    }
  }
  return settings;
}

window.captureBaseplate = () => {
  if (!defaults || !form.checkValidity()) throw Error('Check baseplate settings before saving.');
  return designURL(readOptions()).search;
};
function designURL(settings) {
  const url = new URL(location.href);
  url.search = new URLSearchParams(
    Object.entries(settings).filter(
      ([name, value]) =>
        (name === 'original_copies' ? settings.original_part === 'stack' : String(value) !== String(defaults[name])) ||
        (name === 'bed_size' && settings.printer !== defaults.printer) ||
        // A shared printer replaces the defaults, so a link must state its own.
        (window.currentPrinter?.() && ['printer', 'bed_size', 'original_layer'].includes(name)),
    ),
  );
  if (selectedBed()) url.searchParams.set('bed_model', selectedBed().name);
  if (byId('engine').value === 'scad')
    url.searchParams.set('engine', 'scad');
  return url;
}

function syncControls() {
  byId('edge-help').textContent = {
    solid: 'Fill extra space outside the 42 mm grid with a flat border.',
    partial: 'Fit smaller cells to the space left over for custom bins. Edges under 8 mm stay solid.',
    half: 'Add 21 mm half cells beside the grid. Any space left over stays solid.',
  }[field('original_border_style').value];
  field('original_joint_adjustment').disabled = !field('connector_intersection_puzzle').checked;
  field('x_column_count_first').disabled = field('x_segment_algorithm').value === '0';
  const hasManualBorder = Object.hasOwn(defaults, 'manual_border');
  byId('manual-border-controls').hidden = !hasManualBorder;
  const axisLabels = [
    ['Left', 'Width', 'Right'],
    ['Front', 'Depth', 'Back'],
  ];
  axisLabels.forEach(([start, center, end], index) => {
    const alignment = field(`alignment_${index}`).value;
    const input = field(`manual_border_${index}`);
    const edge = alignment === '0' ? start : alignment === '1' ? end : center;
    input.disabled = !hasManualBorder || alignment === '0.5';
    input.placeholder = alignment === '0.5' ? 'Centered' : 'Auto';
    byId(`border-label-${index}`).textContent = `${edge} border`;
  });
  byId('stack-hint').hidden = field('original_part').value !== 'stack';
  const shared = window.currentPrinter?.();
  const expected = shared && sharedSettings(shared);
  const inUse = shared && expected.printer === field('printer').value &&
    expected.bed_size.every((n, i) => n === field(`bed_size_${i}`).valueAsNumber);
  field('printer').querySelector('[value=custom]').textContent =
    expected?.printer === 'custom' ? shared.name + ' · ' + shared.width + ' × ' + shared.depth + ' mm' : 'Other printer';
  const notes = [];
  if (shared && !inUse) notes.push(`These settings differ from your shared printer, ${shared.name}.`);
  if (inUse) {
    if (shared.nozzle !== 0.4) notes.push(`The joints are designed for a 0.4 mm nozzle. Print a joint sample with your ${shared.nozzle} mm nozzle first.`);
    if (!dividesPlate(shared.layer)) notes.push(`${shared.layer} mm layers don’t divide the 4 mm plate evenly, so this uses ${field('original_layer').value} mm.`);
  }
  const device = selectedBed() ?? (inUse ? shared : null);
  if (field('original_part').value === 'stack' && device && !device.ams && device.preset !== 'x2d')
    notes.push('Stacks print two materials. Check multicolor support before slicing.');
  showNotice('printer-warning', notes.join('\n'));
  byId('shared-printer').hidden = !window.openPrinters;
  byId('shared-printer').textContent = shared ? 'Change shared printer' : 'Choose shared printer';
  byId('printer-help').textContent = selectedBed()
    ? 'Select this printer in your slicer. Usable space excludes margins' + (selectedBed().ams ? ' and a prime tower.' : '.')
    : field('printer').value === 'custom'
    ? 'Choose the printer in your slicer before slicing. The bed area leaves space for margins' + (shared && !shared.ams ? '.' : ' and a prime tower.')
    : field('printer').value === 'x2d'
      ? 'Uses the area shared by both X2D nozzles, with space for a prime tower.'
      : 'Presets allow space for bed margins and a prime tower.';
}

function disableExports() {
  byId('export-hint').hidden = false;
  if (projectUrl) URL.revokeObjectURL(projectUrl);
  projectUrl = null;
  queueBase.disabled = true;
  queueBase.onclick = null;
  byId('slicer').disabled = true;
  byId('slicer').onclick = null;
  byId('project').setAttribute('aria-disabled', 'true');
  byId('orca-help').hidden = true;
  byId('project').removeAttribute('href');
}

function invalidate() {window.releaseMesh?.();
  clearTimeout(previewTimer);
  pendingAction = null;
  revision++;
  rejectJob?.('Settings changed.');
  displayRequest?.abort();
  disableExports();
  byId('performance').hidden = true;
  byId('summary').textContent = '—';
  showNotice('error');
  showNotice('warnings');
  byId('model').classList.toggle('stale', hasPreview);
  byId('segment-layout').hidden = true;
  byId('border-summary').hidden = true;
  if (!form.checkValidity()) {
    status.textContent = 'Check the highlighted settings.';
    return;
  }
  status.textContent = 'Updating preview…';
  previewTimer = setTimeout(() => run('preview'), 350);
}

function showSegmentDimensions(state, descriptions) {
  const selected = new Set(state.models.map((model) => model.segment));
  const labels =
    descriptions ||
    state.segments
      .filter((item) => selected.has(item.index))
      .map((item) => `Segment ${item.index + 1} · ${item.cells.join(' × ')} cells`);
  byId('segment-list').replaceChildren(
    ...labels.map((label) => {
      const item = document.createElement('li');
      item.textContent = label;
      return item;
    }),
  );
  byId('segment-layout').hidden = false;
}

function showState(state) {
  const segmentLabel = state.selected === 1 ? 'segment' : 'segments';
  const plateLabel = state.plates === 1 ? 'plate' : 'plates';
  status.textContent = state.project ? '3MF project ready' : 'Preview ready';
  byId('summary').textContent = state.plates
    ? `${state.selected} ${segmentLabel} · ${state.plates} build ${plateLabel}`
    : `${state.selected} ${segmentLabel}`;
  const borders = byId('border-summary');
  if (Array.isArray(state.drawer_border)) {
    const [back, right, front, left] = state.drawer_border.map((value) => Number(value.toFixed(3)));
    borders.textContent = `Printed borders · Left ${left} mm · Right ${right} mm · Front ${front} mm · Back ${back} mm`;
    borders.hidden = false;
  }
  showNotice('warnings', state.warnings.join('\n'));
  if (state.project) {
    const blob = state.project;
    const s = readOptions();
    const [width, depth] = s.printer === 'custom'
      ? s.bed_size.map((n, i) => Math.max(n + 10, s.printer_bed[i]))
      : s.printer === 'x2d' ? [256, 256] : printers[s.printer].volume;
    queueBase.disabled = false;
    queueBase.onclick = () => parent.enqueuePrint({name:'Baseplates · '+state.plates,kind:'base',blob,width,depth});
    byId('slicer').disabled = false;
    byId('slicer').onclick = () => openSlicer([{ title: 'GridClick', name: 'gridclick-project', get: () => blob }]);
    projectUrl ??= URL.createObjectURL(state.project);
    byId('project').href = projectUrl;
    byId('project').removeAttribute('aria-disabled');
    byId('export-hint').hidden = true;
    byId('orca-help').hidden = false;
  }
}

async function run(action) {
  clearTimeout(previewTimer);
  if (!form.reportValidity()) return;
  if (working) {
    pendingAction = action;
    return;
  }
  const settings = readOptions();
  history.replaceState(null, '', designURL(settings));window.recordDesign?.();
  if (settings.printer === 'custom') settings.device = selectedBed() ?? window.currentPrinter?.();
  const current = revision;
  working = true;
  previewButton.disabled = exportButton.disabled = true;
  disableExports();
  byId('performance').hidden = true;
  byId('summary').textContent = '—';
  showNotice('error');
  showNotice('warnings');
  generation.removeAttribute('value');
  generation.hidden = false;
  const start = performance.now();
  status.textContent = 'Starting geometry engine…';
  try {
    cancel.hidden = false;
    const state = await render(action, settings);
    if (current !== revision) return;
    cancel.hidden = true;
    const arrived = performance.now();
    setSegments(state.segments, settings.original_segment);
    showState(state);
    showSegmentDimensions(state);
    if (viewer) {
      generation.value = generation.max - 1;
      status.textContent = 'Loading rendered meshes…';
      displayRequest = new AbortController();
      try {
        const descriptions = await viewer.show(state.models, state.segments, displayRequest.signal);
        if (current !== revision) return;
        showSegmentDimensions(state, descriptions);
        hasPreview = true;
        byId('model').classList.remove('stale');
        showNotice('model-error');
      } catch (error) {
        if (error.name === 'AbortError' || current !== revision) return;
        showNotice('model-error', error.message);
      }
      showState(state);
    }
    const end = performance.now(),
      stats = state.stats;
    stats.steps.push(
      { stage: 'Worker startup and transfer', ms: Math.max(0, arrived - start - stats.workerMs) },
      { stage: 'Display preview', ms: end - arrived },
    );
    stats.totalMs = end - start;
    stats.endTime = end;
    showStats(stats);window.printModel={models:state.models,stats};
  } catch (error) {
    if (current !== revision) return;
    status.textContent = 'GridClick couldn’t finish this job';
    showNotice('error', error.message);
  } finally {
    cancel.hidden = true;
    generation.hidden = true;
    working = false;
    previewButton.disabled = exportButton.disabled = false;
    if (pendingAction) {
      const action = pendingAction;
      pendingAction = null;
      run(action);
    }
  }
}

async function initialize() {
  try {
    viewer = new CustomizerViewer(byId('model'));
  } catch {
    showNotice(
      'model-error',
      'WebGL isn’t available in this browser. You can still build and download a 3MF project.',
    );
  }
  try {
    const settings = await (await fetch('./settings.json')).json();
    ({ defaults, printers } = settings);
    byId('joint-sample-actions').hidden = false;
    if (new URLSearchParams(location.search).get('engine') === 'scad')
      byId('engine').value = 'scad';
    bedModels = window.addPrinterModels?.(field('printer'), true) ?? new Map();
    const initial = readLocation();
    const savedBed = bedModels.get(new URLSearchParams(location.search).get('bed_model'));
    if (savedBed && initial.printer === 'custom' &&
        initial.printer_bed[0] === savedBed.width && initial.printer_bed[1] === savedBed.depth)
      initial.printer = savedBed.name;
    applyOptions(initial);
    form.inert = false;
    previewButton.disabled = exportButton.disabled = false;
    await run('preview');
  } catch (error) {
    status.textContent = 'Customizer settings unavailable';
    showNotice('error', error.message);
  }
}

form.addEventListener('input', ({ target }) => {
  if (!defaults) return;
  const copies = field('original_copies');
  const part = field('original_part');
  if (target === copies && copies.validity.valid)
    part.value = copies.valueAsNumber > 1 ? 'stack' : 'body';
  if (target === part)
    copies.value = part.value === 'stack' ? Math.max(2, copies.valueAsNumber || 2) : 1;
  const name = target.name;
  if (name === 'printer' && (printers[target.value] || selectedBed())) {
    const shared = window.currentPrinter?.();
    const mine = shared && sharedSettings(shared);
    const next = selectedBed() ? sharedSettings(selectedBed()) : mine?.printer === target.value ? mine
      : { bed_size: printers[target.value].bed_size, printer_bed: defaults.printer_bed };
    for (const key of ['bed_size', 'printer_bed'])
      next[key].forEach((value, index) => writeField(`${key}_${index}`, value));
  }
  if (PLAN_FIELDS.test(name) && name !== 'original_segment') setSegments([], -1);
  syncControls();
  invalidate();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run(event.submitter?.value || 'preview');
});

byId('shared-printer').addEventListener('click', () => window.openPrinters());
window.addEventListener('printerchange', () => {
  if (!defaults) return;
  usePrinter();
  setSegments([], -1);
  syncControls();
  invalidate();
});
initialize();
