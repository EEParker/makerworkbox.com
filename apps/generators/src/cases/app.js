import { colors } from '../colors.js';
import { pocket } from './pocket.js';
import { footprint } from '../footprint.js';
import { panel } from './panel.js';
import {
  prepareCaseFiles,
  caseSource,
  sources,
  stacking,
  parameters,
  names,
  previewOnly,
  attribution,
} from './case-model.js';
import { zipSync, strToU8 } from '../lib/fflate.js';
import { openSlicer } from '../slicer.js';
import { bedWarning } from '../printer.js';

const $ = (id) => document.getElementById(id),
  form = $('options'),
  f = form.elements;
const syncFootprint = footprint($('presets'), form);
const args = new URLSearchParams(location.search);
const controls = [...form.querySelectorAll('input[name],select[name]')];
for (const el of controls) {
  if (!args.has(el.name)) continue;
  const value = args.get(el.name);
  if (el.type === 'checkbox') el.checked = value === 'true';
  else if (
    el.type === 'select-one' ? [...el.options].some((o) => o.value === value) : value.length <= 60
  )
    el.value = value;
}
let followLayer = args.get('followLayer') === 'true' || !args.has('layer');
function printerLayer() {
  const layer = window.currentPrinter?.()?.layer;
  if (followLayer) f.layer.value = layer >= 0.1 && layer <= 0.32 ? layer : f.layer.defaultValue;
}
printerLayer();
window.addEventListener('printerchange', () => {
  const old = f.layer.value;
  printerLayer();
  cache.delete('top');
  if (old !== f.layer.value || (part === 'top' && s?.window)) refresh();
});
let insert,
  savedInsert = args.get('nameplate');
const savePocket = pocket(
  $('case-insert'),
  args,
  () => s,
  () => {
    history.replaceState(null, '', '?' + designQuery());
    window.recordDesign?.();
  },
);
function designQuery() {
  const params = new URLSearchParams({ ...s, part, followLayer });
  if (insert) {
    const { target, nameplate, text1, text2, fastener, hardware, surface, text_color, name } =
      insert.label;
    params.set(
      'nameplate',
      JSON.stringify({ target, nameplate, text1, text2, fastener, hardware, surface, text_color, name }),
    );
  } else if (savedInsert) params.set('nameplate', savedInsert);
  savePocket(params);
  return params;
}
window.applyNameplate = (label, mesh, project, plate) => {
  const { width, height } = label.nameplate;
  if (!active?.nameplate || active.nameplate.width !== width || active.nameplate.height !== height)
    throw Error('The holder size changed. Open Design in Labels from the matching case.');
  insert = {
    label,
    mesh,
    project,
    plate,
    printer: JSON.stringify(window.currentPrinter?.()),
    nameplate: label.nameplate,
    dims: [width, height, label.surface === 'emboss' ? 2.2 : 2],
  };
  cache.clear();
  part = 'assembled_closed';
  refresh(0);
};
$('clear-label').onclick = () => {
  insert = null;
  savedInsert = null;
  cache.clear();
  refresh(0);
};
const designLabel = $('design-label');
designLabel.onclick = () => {
  if (active?.nameplate)
    parent.makeLabels({
      system: 'case',
      units: 1,
      nameplate: active.nameplate,
      title: s.text.trim(),
      size: s.size,
    });
};
const embedded = window.frameElement && parent.enqueuePrint;
$('queue').hidden = !embedded;
$('cad').hidden = !embedded || !parent.editModel;
const checkBed = bedWarning($('bed-warning'));
const scene = import('../viewer.js').then((m) => m.viewer($('scene'), 0.74)).catch(() => null);
const views = [...document.querySelectorAll('[data-view]')];
for (const v of views)
  v.onclick = async () => {
    (await scene)?.view(v.dataset.view);
    for (const b of views) b.setAttribute('aria-pressed', String(b === v));
  };
let part = args.get('part') || 'assembled_open',
  worker,
  timer,
  revision = 0,
  s,
  kit,
  active;
const cache = new Map();
const interior = () => (embedded && parent.caseContents ? parent.caseContents(s) : []);
let lastInterior;
function interiorKey() {
  try {
    return JSON.stringify(interior());
  } catch (error) {
    return error.message;
  }
}
let stopBins,
  returning = false;
$('interior').hidden = !embedded || window.frameElement?.id === 'scad-draft';
$('plan-case').onclick = () => {
  returning = true;
  parent.designInterior(s);
};
$('queue-case').onclick = () => buildSet(true, true);
if (embedded) {
  const resume = () => {
    if (s && parent.location.hash === '#cases' && (returning || lastInterior !== interiorKey())) {
      if (returning) part = 'assembled_open';
      returning = false;
      refresh(0);
    }
  };
  parent.addEventListener('hashchange', resume);
  addEventListener('pagehide', () => parent.removeEventListener('hashchange', resume));
}
function interiorState() {
  lastInterior = interiorKey();
  $('queue-case').hidden = true;
  try {
    const bins = interior();
    $('queue-case').hidden = !bins.length;
    $('interior-note').textContent = bins.length
      ? bins.length +
        (bins.length === 1 ? ' planned bin' : ' planned bins') +
        ' · named snap labels included'
      : '';
    return bins;
  } catch (e) {
    $('interior-note').textContent = e.message;
    return [];
  }
}
// Keep the rendered STLs when the lid angle or bin positions change.
// A second, per-frame map also deduplicates oversized layouts within one draw.
const meshCache = new Map();
const cacheLimit = 24 * 1024 * 1024;
let meshBytes = 0;
function rememberMesh(key, mesh) {
  const bytes = mesh.bytes.byteLength + (mesh.preview ?? []).reduce((n, a) => n + a.byteLength, 0);
  if (bytes > cacheLimit) return;
  while (meshBytes + bytes > cacheLimit) {
    const oldest = meshCache.keys().next().value;
    meshBytes -= meshCache.get(oldest).size;
    meshCache.delete(oldest);
  }
  meshBytes += bytes;
  meshCache.set(key, { mesh, size: bytes });
}
async function paintBins(display, id) {
  const bins = interiorState();
  if (!bins.length) return;
  const meshes = new Map(),
    items = [],
    started = performance.now();
  let w,
    built = 0;
  try {
    // Pin all hits before the first miss can evict another bin in this view.
    const placements = bins.map((bin) => ({ bin, key: JSON.stringify(bin.settings) }));
    for (const { key } of placements) {
      const hit = meshCache.get(key);
      if (!meshes.has(key) && hit) {
        meshCache.delete(key);
        meshCache.set(key, hit);
        meshes.set(key, hit.mesh);
      }
    }
    for (const { bin, key } of placements) {
      const c = bin.settings;
      if (!meshes.has(key)) {
        w ??= new Worker('../worker.js?model=bins', { type: 'module' });
        const mesh = await new Promise((resolve, reject) => {
          const alarm = setTimeout(
            () => reject(Error('Bin preview timed out. Try a simpler layout.')),
            60000,
          );
          stopBins = () => {
            clearTimeout(alarm);
            w.terminate();
            resolve(null);
          };
          w.onmessage = ({ data }) => {
            if (!data.stage) clearTimeout(alarm);
            if (!data.stage)
              data.error
                ? reject(Error(data.error))
                : resolve({ bytes: data.mesh, preview: data.preview });
          };
          w.onerror = () => {
            clearTimeout(alarm);
            reject(Error('Could not render the interior.'));
          };
          w.postMessage({ ...c, interior: true });
        });
        if (id !== revision) return;
        rememberMesh(key, mesh);
        built++;
        meshes.set(key, mesh);
      }
      items.push({
        ...meshes.get(key),
        palette: colors(c, false),
        x: (bin.x + (c.width - s.width) / 2) * 42,
        y: ((s.depth - c.depth) / 2 - bin.y) * 42,
        z:
          3 -
          (s.stack ? 3.4 : 0) +
          (s.base === 'minimal' ? 0 : 2.4) +
          ($('explode').checked ? s.bottom * 3.5 : 0),
        color: c.bodyColor || '#409085',
      });
    }
    display.interiors(items);
    window.printModel.interior = {
      count: bins.length,
      unique: meshes.size,
      built,
      cacheBytes: meshBytes,
      elapsedMs: performance.now() - started,
    };
  } finally {
    w?.terminate();
    if (id === revision) stopBins = null;
  }
}
function status(text, busy = false) {
  $('status').textContent = text;
  $('viewport').classList.toggle('busy', busy);
  $('generation').hidden = $('stop').hidden = !busy;
}
function block(value) {
  $('queue-case').disabled = value;
  $('plan-case').disabled = !s;
  for (const id of ['kit', 'queue', 'cad', 'stl', 'mf', 'slicer'])
    $(id).disabled = value || (previewOnly(part) && !['kit', 'queue'].includes(id));
  if (insert && part === 'label') {
    $('cad').disabled = true;
    $('stl').disabled = value || insert.label.surface === 'flush';
  }
}
function stop() {
  revision++;
  stopBins?.();
  stopBins = null;
  clearTimeout(timer);
  if (!$('generation').hidden) {
    worker?.terminate();
    worker = null;
  }
}
function fail(message) {
  stop();
  block(true);
  $('notice').textContent = message;
  $('notice').hidden = false;
  $('retry').hidden = false;
  status('Check the case');
}
function settings() {
  const o = Object.fromEntries(
    controls.map((el) => [
      el.name,
      el.type === 'checkbox'
        ? el.checked
        : el.type === 'number' || el.name === 'screw'
          ? Number(el.value)
          : el.value,
    ]),
  );
  $('bin-hold').hidden = !o.stack;
  $('bin-fit').textContent = o.holdBins
    ? 'Hollow rims fit inside ' +
      o.bottom +
      ' U bins with stacking lips. Shorter bins can move.' +
      (o.window ? ' Each socket has a clear center.' : '')
    : 'Leave space above the bins. The outside still accepts Gridfinity bins.';
  $('panel').hidden = !o.window;
  $('svg').disabled = true;
  $('sheet-note').textContent = '';
  $('lid-style').value = o.stack ? (o.window ? 'both' : 'stack') : o.window ? 'window' : 'smooth';
  f.bars.closest('label').hidden = o.stack;
  f.handle.disabled = o.width < 4 || o.bottom < 6;
  $('fit-handle').hidden = !f.handle.disabled;
  f.clips.disabled = o.depth < 2;
  $('clips-help').textContent =
    o.depth < 2
      ? 'Requires at least two cells deep.'
      : 'Top clip centers ' +
        (o.stack ? '8.4' : '10') +
        ' mm from the lid face · 10 mm on the base. Match the stacking profiles.';
  f.grip.disabled = f.label.disabled = o.width < 3;
  f.third.disabled = o.width < 5;
  designLabel.hidden = !window.frameElement || !parent.makeLabels || !o.label || f.label.disabled;
  $('applied').hidden = $('clear-label').hidden = !insert;
  if (insert)
    $('applied').textContent =
      (insert.label.name || insert.label.text1.text || 'Nameplate') +
      (insert.label.surface === 'flush'
        ? ' · Flush lettering appears raised in the assembly preview.'
        : '');
  $('lettering').hidden = !!insert || !o.label || f.label.disabled;
  $('stack-help').hidden = !o.stack;
  $('inside').textContent =
    o.width * 42 + ' × ' + o.depth * 42 + ' mm grid · ' + (o.bottom + o.lid) * 7 + ' mm nominal height';
  for (const field of controls) {
    if (field.closest('[hidden]') || field.disabled) continue;
    if (!field.validity.valid)
      throw Error(field.labels[0].textContent.trim() + ': ' + field.validationMessage);
  }
  if (o.window) {
    $('sheet-note').textContent = panel(o).note;
    $('svg').disabled = false;
  }
  if (!o.label || f.label.disabled) {
    o.size = 8;
    o.text = '';
  }
  return o;
}
function setup() {
  interiorState();
  $('assembly').hidden = !previewOnly(part);
  if (part === 'assembled_closed') $('opening').value = 0;
  else if (+$('opening').value === 0) {
    $('opening').value = 120;
    cache.delete('assembled_open');
  }
  $('degrees').textContent = $('opening').value + '°';
  const defs = parameters(s, 'bottom');
  kit = { bottom: 1, top: 1, latch: s.width <= 2 ? 1 : 2 };
  const clips = stacking(s);
  if (clips.count) kit.stacking_latch = clips.count;
  if (defs.Handle) kit.handle = 1;
  if (defs.Label) kit.label = 1;
  const parts = [...Object.keys(kit), 'assembled_open', 'assembled_closed'];
  if (!parts.includes(part)) part = 'bottom';
  $('parts').replaceChildren(
    ...parts.map((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = names[p];
      btn.setAttribute('aria-pressed', String(part === p));
      btn.onclick = () => {
        part = p;
        refresh(0);
        $('parts').children[parts.indexOf(p)].focus({ preventScroll: true });
      };
      return btn;
    }),
  );
  $('part-help').textContent = previewOnly(part)
    ? 'Assembly preview only. Download the set for printable parts.'
    : 'Download this part or get the full set as a ZIP of 3MF files.';
  $('contents').textContent =
    'Set · ' +
    Object.entries(kit)
      .map(([p, n]) => n + ' × ' + names[p])
      .join(' · ');
  $('summary').textContent = names[part] + ' · ' + (s.width + ' × ' + s.depth);
  const screws = kit.latch * 3 + clips.screws + (defs.Third_Hinge ? 1 : 0);
  const length = s.screw;
  $('hardware').textContent =
    'Hardware · ' +
    (screws - (defs.Handle ? 2 : 0)) +
    ' M3×' +
    length +
    (defs.Handle ? ' + 2 M3×' + (length === 30 ? 44 : 56) + ' with handle' : '');
  history.replaceState(null, '', '?' + designQuery());
  window.recordDesign?.();
}
function build(p, index, total) {
  if (p === 'label' && insert) return Promise.resolve(insert);
  if (cache.has(p)) return Promise.resolve(cache.get(p));
  worker ??= new Worker('./worker.js', { type: 'module' });
  const stage = (message) => {
    status(message + ' · ' + names[p] + (total > 1 ? ' · ' + (index + 1) + ' of ' + total : ''), true);
    $('generation').max = total * 3;
    $('generation').value = index * 3 + ({ Rendering: 1, Packaging: 2 }[message] ?? 0);
  };
  stage('Loading');
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(Error('Rendering exceeded 90 seconds. Try a smaller case.')), 90000);
    worker.onerror = () => reject(Error('Case engine unavailable. Reload and try again.'));
    worker.onmessage = ({ data }) => {
      if (data.stage) return stage(data.stage);
      clearTimeout(timer);
      if (data.error) return reject(Error(data.error));
      cache.set(p, data);
      resolve(data);
    };
    worker.postMessage({
      s: {
        ...s,
        view: {
          angle: +$('opening').value,
          explode: $('explode').checked,
          hardware: $('hardware-view').checked,
        },
      },
      part: p,
      printer: window.currentPrinter?.(),
      insert: previewOnly(p) ? insert?.mesh : undefined,
    });
  });
}
async function show() {
  const id = revision;
  try {
    const cached = cache.has(part);
    const [result, display] = await Promise.all([build(part, 0, 1), scene]);
    if (id !== revision) return;
    active = result;
    window.printModel = {
      models: previewOnly(part) ? [] : [{ bytes: result.mesh }],
      stats: result.stats,
      cached,
    };
    if (savedInsert) {
      const raw = savedInsert;

      try {
        const label = JSON.parse(raw);
        if (
          !result.nameplate ||
          result.nameplate.width !== label.nameplate.width ||
          result.nameplate.height !== label.nameplate.height
        )
          throw Error('The saved nameplate does not fit this holder.');
        const { restoreNameplate } = await import('/labels/nameplate.js');
        const restored = await restoreNameplate(label);
        if (id !== revision) return;
        savedInsert = null;
        window.applyNameplate(restored.label, restored.mesh, restored.project, restored.plate);
        return;
      } catch (error) {
        if (id !== revision) return;
        $('clear-label').hidden = false;
        $('label-help').textContent = 'Nameplate unavailable. ' + error.message;
        throw error;
      }
    }
    designLabel.disabled = !active.nameplate;
    if (display) {
      display.update(active.mesh, undefined, active.sheet);
      $('scene').hidden = false;
      views.forEach((v) => v.setAttribute('aria-pressed', String(v.dataset.view === 'iso')));
      display.view('iso');
      if (previewOnly(part) && $('show-bins').checked)
        paintBins(display, id).catch((err) => {
          if (id === revision) $('interior-note').textContent = err.message;
        });
      if (id !== revision) return;
    } else {
      $('notice').hidden = false;
      $('notice').textContent = 'WebGL unavailable. Downloads are still available.';
    }
    $('measure').textContent = result.dims.join(' × ') + ' mm';
    if (!previewOnly(part)) checkBed(...result.dims);
    status(display ? 'Ready' : 'Ready to download');
    block(false);
  } catch (err) {
    if (id === revision) fail(err.message);
  }
}
function refresh(delay = 300) {
  syncFootprint();
  stop();
  designLabel.disabled = true;
  window.releaseMesh?.();
  active = null;
  $('scene').hidden = $('notice').hidden = $('retry').hidden = true;
  $('measure').textContent = '';
  checkBed(NaN, NaN);
  block(true);
  try {
    const next = settings();
    if (JSON.stringify(s) !== JSON.stringify(next)) cache.clear();
    if (
      insert &&
      [
        'base',
        'width',
        'bottom',
        'handle',
        'label',
        'latch',
        'screw',
        'depth',
        'lid',
        'grip',
        'stack',
        'corners',
      ].some((k) => s[k] !== next[k])
    ) {
      insert = null;
      $('lettering').hidden = !next.label || f.label.disabled;
      $('applied').hidden = $('clear-label').hidden = true;
      $('label-help').textContent = 'Case changed. Reapply the matching label from Labels.';
    }
    s = next;
    setup();
    status('Updating preview…', true);
    $('generation').removeAttribute('value');
    timer = setTimeout(show, delay);
  } catch (err) {
    fail(err.message);
  }
}
$('fit-handle').onclick = () => {
  f.width.value = Math.max(4, Number(f.width.value));
  f.bottom.value = Math.max(6, Number(f.bottom.value));
  f.handle.checked = true;
  part = 'assembled_closed';
  refresh(0);
};
form.oninput = (e) => {
  if (e.target.closest('#assembly')) {
    part = +$('opening').value ? 'assembled_open' : 'assembled_closed';
    cache.delete('assembled_open');
    cache.delete('assembled_closed');
  }
  if (e.target === $('lid-style')) {
    const style = e.target.value;
    f.window.checked = style === 'window' || style === 'both';
    f.stack.checked = style === 'stack' || style === 'both';
    if (style === 'both' && +f.lid.value < 2) f.lid.value = 2;
    if (!previewOnly(part)) part = 'top';
  }
  if (e.target === f.layer) followLayer = false;
  if (!previewOnly(part) && ['clips', 'handle', 'latch', 'label', 'stack'].includes(e.target.name))
    part = 'assembled_open';
  if (['text', 'size'].includes(e.target.name)) part = 'label';
  if (
    ['window', 'bars', 'layer', 'sheet', 'play', 'holdBins'].includes(e.target.name) &&
    !previewOnly(part)
  )
    part = 'top';
  refresh();
};
form.onsubmit = (e) => e.preventDefault();
form.onreset = () => {
  stop();
  block(true);
  status('Resetting…', true);
  part = 'assembled_open';
  timer = setTimeout(() => {
    followLayer = true;
    printerLayer();
    insert = null;
    cache.clear();
    refresh(0);
  }, 0);
};
$('retry').onclick = () => refresh(0);
$('stop').onclick = () => {
  stop();
  status('Canceled');
  $('retry').hidden = false;
  block(true);
};
const prefix = () =>
  (s.window ? 'rugged-window-' : 'rugged-') +
  s.width +
  'x' +
  s.depth +
  '-' +
  s.bottom +
  'u-' +
  s.lid +
  'u';
function download(name, data) {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$('svg').onclick = () => download(prefix() + '-panel.svg', panel(s).svg);
$('cad').onclick = async () => {
  const id = revision;
  const settings = parameters(s, part);
  const library = 'rugged-box-gridfinity.scad';
  try {
    block(true);
    const files = Object.fromEntries(
      await Promise.all(
        [...sources, 'LICENSE', 'gridfinity-rebuilt-openscad/LICENSE'].map(async (name) => {
          const response = await fetch('./models/' + name);
          if (!response.ok) throw Error('Could not load the case model.');
          return [name, await response.text()];
        }),
      ),
    );
    if (part === 'label') {
      const font = await fetch('/labels/engine/roboto-condensed-latin-700-normal.ttf');
      if (!font.ok) throw Error('Could not load the label font.');
      const license = await fetch('/labels/licenses.txt');
      if (!license.ok) throw Error('Could not load the label font license.');
      files['font-licenses.txt'] = await license.text();
      files['condensed.ttf'] = new Uint8Array(await font.arrayBuffer());
    }
    if (id !== revision) return;
    prepareCaseFiles(files);
    files[library] = caseSource(files, s).replace(/^main\(\);/m, '');
    let call = 'main();';
    if (s.window) {
      // Keep derived dimensions out of the editor's independent controls.
      for (const key of ['Panel_X', 'Panel_Y', 'Seat_Z', 'Resume_Z']) delete settings[key];
      settings.Sheet_MM = s.sheet;
      call = `/* [Hidden] */
Panel_X = 42 * Width - 14;
Panel_Y = 42 * Length - 14;
Seat_Z = ceil((Gridfinity_Stackable ? 6.6 : 0.6) / Layer_MM - 1e-8) * Layer_MM;
Resume_Z = Seat_Z + ceil((Sheet_MM + 0.1) / Layer_MM - 1e-8) * Layer_MM;
assert(Layer_MM >= 0.1 && Layer_MM <= 0.32, "Layer height must be 0.1–0.32 mm.");
assert(Sheet_MM >= 1 && Sheet_MM <= 3, "Use a 1–3 mm sheet.");
echo("Panel (mm)", Panel_X, Panel_Y, "Pause after layer", round(Resume_Z / Layer_MM));
main();`;
    }
    parent.editModel({
      template: { origin: window.frameElement, hash: '#cases', query: location.search },
      name: prefix() + '-' + part,
      files,
      library,
      settings,
      call,
    });
  } catch (error) {
    if (id === revision) fail(error.message);
  } finally {
    if (id === revision) block(false);
  }
};
$('stl').onclick = () => download(prefix() + '-' + part + '.stl', active.mesh);
$('mf').onclick = () => download(prefix() + '-' + part + '.3mf', active.project);
$('slicer').onclick = () => {
  const blob = new Blob([active.project], { type: 'model/3mf' });
  openSlicer([{ title: names[part], name: prefix() + '-' + part, get: () => blob }]);
};
async function buildSet(queue, withBins = false) {
  const id = revision;
  const files = {},
    jobs = [],
    parts = Object.keys(kit);
  block(true);
  try {
    const planned = withBins ? interior() : [],
      printer = JSON.stringify(window.currentPrinter?.());
    if (withBins && !planned.length) throw Error('Design the case interior first.');
    const grouped = new Map(),
      labels = [],
      plates = [];
    for (const bin of planned) {
      const key = JSON.stringify(bin.settings);
      if (!grouped.has(key))
        grouped.set(key, {
          kind: 'bin',
          model: 'bins',
          name: 'Interior · ' + bin.settings.width + ' × ' + bin.settings.depth,
          settings: bin.settings,
          qty: 0,
        });
      grouped.get(key).qty++;
      if (bin.text?.trim() && bin.settings.style === 'cullenect')
        labels.push({ text: bin.text, units: bin.settings.units });
    }
    if (labels.length) {
      status('Preparing label plates…', true);
      const { caseLabels } = await import('/labels/nameplate.js');
      plates.push(...(await caseLabels(labels)));
      if (id !== revision) return;
    }
    const list = [attribution, '', $('hardware').textContent, ''];
    if (s.window) {
      list.push(panel(s).note, '');
      files['Panel.svg'] = strToU8(panel(s).svg);
    }
    for (const [i, p] of parts.entries()) {
      const result = await build(p, i, parts.length);
      if (id !== revision) return;
      const name = prefix() + '-' + p;
      list.push(kit[p] + ' × ' + name + ' · ' + result.dims.join(' × ') + ' mm');
      files[name + '-print-' + kit[p] + '.3mf'] = result.project;
      jobs.push({
        kind: p === 'label' && insert ? 'labels' : 'bin',
        ...(result.plate
          ? { width: result.plate.plate_x, depth: result.plate.plate_y, printer: insert.printer }
          : {}),
        name:
          'Case · ' +
          names[p] +
          (s.window && p === 'top'
            ? ' · Pause after layer ' + panel(s).pause + ' (' + s.layer + ' mm layers)'
            : ''),
        ...(s.window && p === 'top' ? { pauseLayer: s.layer, pauseAfter: panel(s).pause } : {}),
        qty: kit[p],
        blob: new Blob([result.queueProject ?? result.project], { type: 'model/3mf' }),
      });
    }
    if (withBins) {
      jobs.push(...grouped.values(), ...plates);
      if (JSON.stringify(planned) !== JSON.stringify(interior()))
        throw Error('Layout changed. Queue the case again.');
    }
    if (id !== revision) return;
    if (printer !== JSON.stringify(window.currentPrinter?.()))
      throw Error('Printer changed. Queue the case again.');
    if (queue) await parent.enqueuePrint(...jobs);
    else {
      files['Parts.txt'] = strToU8(list.join('\n'));
      files['Design.txt'] = strToU8('https://makerworkbox.com/bins/cases/' + location.search);
      download(prefix() + '.zip', zipSync(files, { level: 0 }));
    }
    if (id === revision) {
      status(queue ? 'Set queued' : 'Set ready');
      block(false);
    }
  } catch (err) {
    if (id === revision) fail(err.message);
  }
}
$('kit').onclick = () => buildSet(false);
$('queue').onclick = () => buildSet(true);
refresh(0);
