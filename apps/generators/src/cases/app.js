import { panel } from './panel.js';
import { stacking, parameters, names, previewOnly, attribution } from './case-model.js';
import { zipSync, strToU8 } from '../lib/fflate.js';
import { openSlicer } from '../slicer.js';
import { bedWarning } from '../printer.js';

const $ = (id) => document.getElementById(id),
  form = $('options'),
  f = form.elements;
const args = new URLSearchParams(location.search);
const controls = [...form.querySelectorAll('input,select')];
for (const el of controls) {
  if (!args.has(el.name)) continue;
  const value = args.get(el.name);
  if (el.type === 'checkbox') el.checked = value === 'true';
  else if (
    el.type === 'select-one' ? [...el.options].some((o) => o.value === value) : value.length <= 60
  )
    el.value = value;
}
const embedded = window.frameElement && parent.enqueuePrint;
$('queue').hidden = !embedded;
const checkBed = bedWarning($('bed-warning'));
const scene = import('../viewer.js').then((m) => m.viewer($('scene'), 0.74)).catch(() => null);
const views = [...document.querySelectorAll('[data-view]')];
for (const v of views)
  v.onclick = async () => {
    (await scene)?.view(v.dataset.view);
    for (const b of views) b.setAttribute('aria-pressed', String(b === v));
  };
let part = args.get('part') || 'assembled_closed',
  worker,
  timer,
  revision = 0,
  s,
  kit,
  active;
const cache = new Map();
function status(text, busy = false) {
  $('status').textContent = text;
  $('viewport').classList.toggle('busy', busy);
  $('generation').hidden = $('stop').hidden = !busy;
}
function block(value) {
  for (const id of ['kit', 'queue', 'stl', 'mf', 'slicer'])
    $(id).disabled = value || (previewOnly(part) && !['kit', 'queue'].includes(id));
}
function stop() {
  revision++;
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
  $('panel').hidden = !o.window;
  $('svg').disabled = true;
  $('sheet-note').textContent = '';
  f.stack.disabled = o.window;
  f.window.disabled = o.stack && !o.window;
  f.handle.disabled = o.width < 4 || o.bottom < 6;
  $('fit-handle').hidden = !f.handle.disabled;
  f.clips.disabled = o.depth < 2;
  $('clips-help').textContent =
    o.depth < 2
      ? 'Requires at least two cells deep.'
      : 'Join matching cases with side clips. Use the same clip settings on both cases.';
  f.grip.disabled = f.label.disabled = o.width < 3;
  f.third.disabled = o.width < 5;
  $('lettering').hidden = !o.label || f.label.disabled;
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
  if ($('lettering').hidden) {
    o.size = 8;
    o.text = '';
  }
  return o;
}
function setup() {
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
  history.replaceState(null, '', '?' + new URLSearchParams({ ...s, part }));
}
function build(p, index, total) {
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
    worker.postMessage({ s, part: p });
  });
}
async function show() {
  const id = revision;
  try {
    const [result, display] = await Promise.all([build(part, 0, 1), scene]);
    if (id !== revision) return;
    active = result;
    if (display) {
      display.update(active.mesh, undefined, active.sheet);
      $('scene').hidden = false;
      views.forEach((v) => v.setAttribute('aria-pressed', String(v.dataset.view === 'iso')));
      display.view('iso');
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
  stop();
  active = null;
  $('scene').hidden = $('notice').hidden = $('retry').hidden = true;
  $('measure').textContent = '';
  checkBed(NaN, NaN);
  block(true);
  try {
    const next = settings();
    if (JSON.stringify(s) !== JSON.stringify(next)) cache.clear();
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
  if (['clips', 'handle', 'latch', 'label', 'stack'].includes(e.target.name)) part = 'assembled_closed';
  if (['text', 'size'].includes(e.target.name)) part = 'label';
  if (['window', 'bars', 'layer', 'sheet', 'play'].includes(e.target.name) && !previewOnly(part))
    part = 'top';
  refresh();
};
form.onsubmit = (e) => e.preventDefault();
form.onreset = () => {
  stop();
  block(true);
  status('Resetting…', true);
  part = 'bottom';
  timer = setTimeout(() => refresh(0), 0);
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
$('stl').onclick = () => download(prefix() + '-' + part + '.stl', active.mesh);
$('mf').onclick = () => download(prefix() + '-' + part + '.3mf', active.project);
$('slicer').onclick = () => {
  const blob = new Blob([active.project], { type: 'model/3mf' });
  openSlicer([{ title: names[part], name: prefix() + '-' + part, get: () => blob }]);
};
async function buildSet(queue) {
  const id = revision;
  const files = {},
    jobs = [],
    parts = Object.keys(kit);
  block(true);
  try {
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
        kind: 'bin',
        name:
          'Case · ' +
          names[p] +
          (s.window && p === 'top'
            ? ' · Pause after layer ' + panel(s).pause + ' (' + s.layer + ' mm layers)'
            : ''),
        qty: kit[p],
        blob: new Blob([result.project], { type: 'model/3mf' }),
      });
    }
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
