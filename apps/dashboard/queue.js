import { openSlicer } from './bins/slicer.js';
import { loadActive, saveActive } from './queue-store.js';
let jobs = [];
let message = '';
let writes = 0;
function status(text) {
  message = text;
  const el = document.querySelector('#queue-status');
  if (el) el.textContent = text;
}
export function queueSnapshot() {
  return structuredClone({ jobs, bed });
}
function persist() {
  const version = ++writes;
  status('Saving queue…');
  saveActive(queueSnapshot()).then(
    () => {
      if (writes === version) status('Queue saved in this browser.');
    },
    (error) => {
      if (writes === version)
        status('Queue not saved. ' + error.message + ' Save a named project before reloading.');
    },
  );
}
export function replaceQueue(snapshot, save = true) {
  jobs = snapshot.jobs;
  bed = snapshot.bed;
  invalidate();
  if (save) persist();
}
export async function initializeQueue() {
  try {
    const saved = await loadActive();
    if (saved) replaceQueue(saved, false);
  } catch {
    status('Queue storage unavailable. Changes will only last in this tab.');
  }
}
let output, run, bed;
const printer = () => window.currentPrinter?.();
const signature = () => JSON.stringify(printer());
function invalidate() {
  if (run) run.abort();
  output = null;
  const badge = document.querySelector('#workbox b');
  const count = jobs.reduce((n, j) => n + j.qty, 0);
  badge.hidden = !count;
  badge.textContent = count;
}
window.addEventListener('printerchange', () => {
  bed = null;
  invalidate();
  if (document.querySelector('#wb[open] #build-batch'))
    document.querySelector('#wb [data-panel=queue]').click();
});
export function enqueue(...items) {
  for (const job of items) {
    jobs.push({ ...job, qty: job.qty ?? 1, printer: job.printer ?? signature() });
    if ((!bed || job.kind === 'base') && !printer() && job.width) bed = [job.width, job.depth];
  }
  invalidate();
  persist();
}
async function buildJobs(jobs, signal, progress, note) {
  // Only deduplicate jobs generated from planner settings. Finished uploads, label plates
  // and case parts are independent snapshots, even when their names match.
  const keyOf = (job) => JSON.stringify([job.model, job.settings, job.printer]);
  const cache = new Map(),
    workers = new Map();
  const stats = { built: 0, reused: 0, saved: 0, setupMs: 0, geometryMs: 0, packagingMs: 0 };
  for (const job of jobs) if (job.generated === 2 && job.blob) cache.set(keyOf(job), job.blob);
  try {
    for (const [i, job] of jobs.entries()) {
      signal.throwIfAborted();
      progress.value = i;
      if (job.blob) {
        stats.saved++;
        continue;
      }
      if (!['bins', 'storehouse'].includes(job.model) || !job.settings)
        throw Error('Missing design for ' + job.name);
      const key = keyOf(job);
      if (cache.has(key)) {
        job.blob = cache.get(key);
        stats.reused++;
      } else {
        if (!workers.has(job.model))
          workers.set(job.model, new Worker('/bins/worker.js?model=' + job.model, { type: 'module' }));
        note('Generating ' + job.name + '…');
        const settings = { ...job.settings, printer: job.printer ? JSON.parse(job.printer) : null };
        const result = await request(workers.get(job.model), settings, signal, (d) =>
          note(job.name + ' · ' + d.stage),
        );
        signal.throwIfAborted();
        if (!result.project) throw Error('Could not package ' + job.name);
        job.blob = new Blob([result.project], { type: 'model/3mf' });
        cache.set(key, job.blob);
        stats.built++;
        for (const field of ['setupMs', 'geometryMs', 'packagingMs'])
          stats[field] += result.stats?.[field] ?? 0;
      }
      job.generated = 2; // Includes the queued printer in colored 3MF files.
    }
    return stats;
  } finally {
    for (const w of workers.values()) w.terminate();
  }
}
async function worker(url, data, signal, update) {
  signal.throwIfAborted();
  const w = new Worker(url, { type: 'module' });
  try {
    return await request(w, data, signal, update);
  } finally {
    w.terminate();
  }
}
function request(w, data, signal, update) {
  return new Promise((resolve, reject) => {
    const stop = () => finish(null, Error('Canceled.'));
    const timer = setTimeout(
      () => finish(null, Error('Generation timed out. Try a smaller batch.')),
      120000,
    );
    function finish(result, error) {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      w.onmessage = w.onerror = null;
      if (error) reject(error);
      else resolve(result);
    }
    signal.addEventListener('abort', stop);
    w.onerror = () => finish(null, Error('Unable to process this batch. Try fewer models.'));
    w.onmessage = ({ data }) => {
      if (data.error) finish(null, Error(data.error));
      else if (data.stage || data.text) update(data);
      else finish(data);
    };
    w.postMessage(data);
  });
}
export function queue({ body, open, note }) {
  const $ = (s) => body.querySelector(s);
  const p = printer();
  if (p) bed = [p.width, p.depth];
  bed ??= [256, 256];
  body.innerHTML = `<h2>Print queue</h2>
    <p>Add bins from Layout or a designer. Add finished baseplates and labels from their tools. Changes save in this browser. Save a project to keep a separate copy.</p>
    <p id="queue-status" role="status"></p>
    <div id="jobs"></div><div class="row">
    <label>Bed width (mm)<input id="bedW" type="number" min="56" max="510" step="any"></label>
    <label>Bed depth (mm)<input id="bedD" type="number" min="56" max="510" step="any"></label>
    <button id="build-batch" class="primary">Build multi-plate 3MF</button>
    <button id="separate-files" title="One 3MF per queue entry and a copy list">Download separate 3MFs (ZIP)</button>
    <button id="cancel-batch">Cancel</button></div>
    <progress aria-label="Batch generation" hidden></progress><div id="result"></div>
    <p>Bins use a 5 mm edge margin and 4 mm gaps. Labels and baseplate segments keep their own plates. Custom projects default to a 180 mm build height without a shared printer. Check the printer, filament slots, purge towers and exclusion zones in your slicer.</p>`;
  status(message);
  if (jobs.some((j) => j.pauseLayer)) {
    const warning = document.createElement('p');
    warning.textContent =
      'Open the 3MF as a project in Bambu Studio or OrcaSlicer. Verify the pause on each lid plate before printing. Other slicers may need a manual pause.' +
      (jobs.some((j) => j.pauseLayer && j.pauseLayer !== 0.2) && jobs.some((j) => j.kind === 'labels')
        ? ' Check label detail at this layer height or print labels separately at 0.2 mm.'
        : '');
    $('#jobs').before(warning);
  }
  if (!jobs.length) $('#jobs').innerHTML = '<p class="card">Your queue is empty.</p>';
  function clear() {
    invalidate();
    $('#result').replaceChildren();
    note();
  }
  jobs.forEach((job, i) => {
    const el = document.createElement('div');
    el.className = 'row card';
    el.innerHTML =
      '<div class="grow"><strong></strong><small></small></div><label>Copies<input type="number" min="1" max="576"></label><button>Remove</button>';
    el.querySelector('strong').textContent = job.name;
    el.querySelector('small').textContent =
      job.printer !== signature()
        ? 'Printer changed. Verify this item before slicing.'
        : job.kind === 'bin'
          ? 'PLA · Automatic placement'
          : 'Keep plate layout';
    const input = el.querySelector('input');
    input.value = job.qty;
    input.oninput = () => {
      job.qty = input.valueAsNumber || 0;
      clear();
      persist();
    };
    el.querySelector('button').onclick = () => {
      jobs.splice(i, 1);
      persist();
      clear();
      open('queue');
    };
    $('#jobs').append(el);
  });
  for (const [i, id] of ['#bedW', '#bedD'].entries()) {
    $(id).value = bed[i];
    $(id).disabled = !!p;
    $(id).oninput = (e) => {
      bed[i] = e.target.valueAsNumber;
      persist();
      clear();
    };
  }
  function show() {
    const { blob, plates, slots } = output;
    $('#result').innerHTML =
      '<div class="row card"><strong class="grow"></strong><button>Open in slicer</button><button class="primary">Download 3MF</button></div>';
    $('#result strong').textContent =
      plates +
      ' plate' +
      (plates === 1 ? '' : 's') +
      ' · ' +
      slots +
      ' filament slot' +
      (slots === 1 ? '' : 's');
    if (output.stats) {
      const s = output.stats;
      const details = document.createElement('details'),
        summary = document.createElement('summary'),
        info = document.createElement('p');
      summary.textContent = 'Build time · ' + (s.elapsedMs / 1000).toFixed(2) + ' s';
      info.textContent =
        s.built +
        ' generated · ' +
        s.reused +
        ' reused · ' +
        s.saved +
        ' ready in queue. ' +
        'Engine setup ' +
        Math.round(s.setupMs) +
        ' ms · Geometry ' +
        Math.round(s.geometryMs) +
        ' ms · 3MF encoding ' +
        Math.round(s.packagingMs) +
        ' ms · Plate layout and compression ' +
        Math.round(s.packMs) +
        ' ms.';
      details.append(summary, info);
      $('#result').append(details);
    }
    $('#result button').onclick = () =>
      openSlicer([{ title: 'Print queue', name: 'makerworkbox', get: () => blob }]);
    $('#result button.primary').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'makerworkbox.3mf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    };
  }
  const build = $('#build-batch'),
    cancel = $('#cancel-batch'),
    progress = $('progress');
  const separateFiles = $('#separate-files');
  build.disabled = separateFiles.disabled = !jobs.length;
  cancel.hidden = true;
  if (output) show();
  build.onclick = () => generate(false);
  separateFiles.onclick = () => generate(true);
  async function generate(separate) {
    if (
      ![...body.querySelectorAll(separate ? '#jobs input' : 'input')].every(
        (el) => el.value && el.reportValidity(),
      )
    )
      return note(separate ? 'Check the copy counts.' : 'Check the bed and copy counts.');
    if (jobs.reduce((n, j) => n + j.qty, 0) > 576) return note('Use at most 576 copies per batch.');
    if (!separate) clear();
    const controller = (run = new AbortController());
    const { signal } = controller;
    const controls = [
      ...body.querySelectorAll('#jobs button,#jobs input,#bedW,#bedD,#build-batch,#separate-files'),
    ].filter((el) => !el.disabled);
    controls.forEach((el) => (el.disabled = true));
    cancel.hidden = progress.hidden = false;
    cancel.onclick = () => controller.abort();
    const dialog = body.closest('dialog');
    const abort = () => controller.abort();
    dialog.addEventListener('close', abort);
    dialog.querySelector('nav').addEventListener('click', abort);
    try {
      const start = performance.now();
      progress.max = jobs.length * 2 + 1;
      const stats = await buildJobs(jobs, signal, progress, note);
      signal.throwIfAborted();
      if (stats.built || stats.reused) persist();
      progress.value = jobs.length;
      const packing = performance.now();
      const result = await worker(
        '/pack-worker.js',
        {
          separate,
          jobs,
          width: bed[0],
          depth: bed[1],
          margin: p?.preset === 'x2d' ? 25.5 : 5,
          layer: p?.layer ?? 0.2,
          printer: p,
        },
        signal,
        (d) => {
          progress.value = jobs.length + d.step;
          note(d.text);
        },
      );
      signal.throwIfAborted();
      if (separate) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(result.blob);
        link.download = 'makerworkbox-parts.zip';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        note('ZIP ready. See Parts.txt for copy counts.');
        return;
      }
      output = result;
      output.stats = {
        ...stats,
        elapsedMs: performance.now() - start,
        packMs: performance.now() - packing,
      };
      show();
      note();
    } catch (e) {
      if (cancel.isConnected) note(e.message);
    } finally {
      dialog.removeEventListener('close', abort);
      dialog.querySelector('nav').removeEventListener('click', abort);
      controls.forEach((el) => (el.disabled = false));
      progress.hidden = cancel.hidden = true;
      if (run === controller) run = null;
    }
  }
}
