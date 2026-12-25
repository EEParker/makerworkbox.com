import { validatePlan } from './layout.js';
import { queueSnapshot, replaceQueue } from './queue.js';
import { saveSnapshot, loadSnapshot, discardSnapshot } from './queue-store.js';
const projectsKey = 'makerworkbox.projects.v1';
const layoutKey = 'makerworkbox.layout.v1';
const keys = [
  'makerworkbox.presets.v1',
  projectsKey,
  layoutKey,
  'makerworkbox.theme',
  'makerworkbox.printers.v1',
  'makerworkbox.labels.v1',
  'makerworkbox.labels.v1.plate',
  'cutcraft.projects.v1',
  'cutcraft.blades.v1',
];
const tools = ['#bins', '#storehouse', '#gridclick', '#cases', '#enclosures'];
const read = () => JSON.parse(localStorage.getItem(projectsKey) || '[]');
// Browser-local queue keys never leave the device.
function portable({ queueId, queued, ...project }) {
  return project;
}
const localState = () => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
function backup() {
  const data = localState();
  if (data[projectsKey]) data[projectsKey] = JSON.stringify(read().map(portable));
  return data;
}
function checkProject(p) {
  validatePlan(p.layout);
  if (
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    p.name.length > 80 ||
    typeof p.favorite !== 'boolean' ||
    !Number.isFinite(p.date) ||
    !p.tools ||
    Array.isArray(p.tools) ||
    typeof p.tools !== 'object' ||
    Object.entries(p.tools).some(
      ([k, v]) => !tools.includes(k) || typeof v !== 'string' || v.length > 5000,
    )
  )
    throw Error('Invalid project.');
  return p;
}
function capture(name, snapshot) {
  const states = {};
  for (const hash of tools) {
    const path = document.querySelector('header a[href="' + hash + '"]').dataset.app;
    const frame = [...document.querySelectorAll('iframe')].find(
      (f) => f.id !== 'scad-draft' && f.contentWindow.location.pathname === path,
    );
    if (frame) {
      const app = frame.contentWindow;
      states[hash] = app.captureEnclosure?.() ?? app.captureBaseplate?.() ?? app.location.search;
    }
  }
  return checkProject({ name, layout: snapshot(), tools: states, date: Date.now(), favorite: false });
}
function restoreProject(p, ui) {
  ui.loadLayout(p.layout);
  for (const [hash, query] of Object.entries(p.tools)) window.openTool(hash, query);
  ui.open('layout');
  ui.note('Opened ' + p.name + '. Switch tools to edit the saved designs.');
}
export function readShared(ui) {
  if (!location.hash.startsWith('#design=')) return;
  try {
    const p = checkProject(JSON.parse(decodeURIComponent(location.hash.slice(8))));
    history.replaceState(null, '', location.pathname);
    if (confirm('Open “' + p.name + '” and replace the current layout?')) restoreProject(p, ui);
  } catch {
    ui.open('projects');
    ui.note('This design link is incomplete or invalid.');
  }
}
async function restore(file) {
  if (file.size > 16 * 1024 * 1024) throw Error('Choose a backup smaller than 16 MB.');
  const { format, data } = JSON.parse(await file.text());
  if (
    format !== 'makerworkbox/1' ||
    !data ||
    keys.some(
      (k) =>
        !(k === 'makerworkbox.presets.v1' && data[k] === undefined) &&
        data[k] !== null &&
        typeof data[k] !== 'string',
    ) ||
    Object.keys(data).some((k) => !keys.includes(k))
  )
    throw Error('Invalid Maker Workbox backup.');
  const { validateData } = await import('./validate.js');
  for (const k of keys) {
    if (k === 'makerworkbox.presets.v1' && data[k] === undefined) continue;
    if (data[k] === null) continue;
    if (k === 'makerworkbox.theme') {
      if (!['dark', 'system', 'light'].includes(data[k])) throw Error('Invalid theme.');
    } else {
      const value = JSON.parse(data[k]);
      if (k === projectsKey) {
        value.forEach(checkProject);
        data[k] = JSON.stringify(value.map(portable));
      } else if (k === layoutKey) validatePlan(value);
      else validateData(k, value);
    }
  }
  if (
    !confirm(
      'Replace local projects, settings, layout and labels with this backup? ' +
        (data['makerworkbox.presets.v1'] === undefined
          ? 'Your presets will stay on this device. '
          : 'This also replaces your presets. ') +
        'Only unchanged local projects will keep their saved queues. Your current queue stays in this browser.',
    )
  )
    return;
  // Keep local references for rollback. Never trust queue IDs in imported JSON.
  const prior = localState();
  const old = JSON.parse(prior[projectsKey] || '[]');
  const local = new Map(old.filter((p) => p.queueId).map((p) => [JSON.stringify(portable(p)), p]));
  const retained = new Set();
  if (data[projectsKey]) {
    data[projectsKey] = JSON.stringify(
      JSON.parse(data[projectsKey]).map((p) => {
        const match = local.get(JSON.stringify(p));
        if (!match) return p;
        retained.add(match.queueId);
        return match;
      }),
    );
  }
  function apply(values) {
    for (const k of keys) if (Object.hasOwn(values, k)) localStorage.removeItem(k);
    for (const k of keys) if (values[k] != null) localStorage.setItem(k, values[k]);
  }
  try {
    apply(data);
  } catch (e) {
    apply(prior);
    throw e;
  }
  for (const p of old) if (!retained.has(p.queueId)) discardSnapshot(p.queueId);
  location.reload();
}
export function projects(ui) {
  const { body, note, open, snapshot } = ui;
  const revision = localStorage.getItem(projectsKey);
  const rows = read().sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.date - a.date);
  body.innerHTML = `<h2>Saved projects</h2><p>Save the layout, print queue and settings in open bin, baseplate and case tools. Queue snapshots stay in this browser.</p>
    <form class="row"><input class="grow" aria-label="Project name" required maxlength="80" placeholder="Electronics drawer">
    <button class="primary">Save project</button></form><div id="recent"></div>
    <div class="card"><strong>Back up this browser</strong><p>Includes saved projects, the current layout, labels, cut projects, saw and printer profiles, and preferences. Save open designs first. Print queues are excluded from backups and shared links.</p>
    <div class="row"><button id="backup">Back up workbox</button><button id="restore">Restore backup</button><input hidden type="file" accept=".json"></div></div>`;
  const $ = (s) => body.querySelector(s);
  function save(list) {
    try {
      if (revision !== localStorage.getItem(projectsKey)) {
        open('projects');
        note('Projects changed in another tab. Review the updated list and try again.');
        return;
      }
      localStorage.setItem(projectsKey, JSON.stringify(list));
      open('projects');
      return true;
    } catch {
      note('Cannot save. Check your browser storage.');
    }
  }
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('form input').value.trim();
    if (!name) return;
    const existing = rows.find((r) => r.name === name);
    if (existing && !confirm('Replace the saved project “' + name + '”?')) return;
    let p;
    try {
      p = capture(name, snapshot);
    } catch (e) {
      note(e.message);
      return;
    }
    p.favorite = existing?.favorite ?? false;
    const form = e.currentTarget;
    const submit = form.querySelector('button');
    submit.disabled = true;
    try {
      const snapshot = queueSnapshot();
      p.queued = snapshot.jobs.reduce((total, job) => total + job.qty, 0);
      if (snapshot.jobs.length || snapshot.bed) p.queueId = await saveSnapshot(snapshot);
      if (save([p, ...rows.filter((r) => r !== existing)])) discardSnapshot(existing?.queueId);
      else discardSnapshot(p.queueId);
    } catch {
      note('Could not save the queue. Check browser storage. The project was not changed.');
    } finally {
      submit.disabled = false;
    }
  };
  if (!rows.length)
    $('#recent').innerHTML =
      '<p class="card">No saved projects yet. Start in Layout or open a generator.</p>';
  for (const p of rows) {
    const el = document.createElement('div');
    el.className = 'row card';
    el.innerHTML =
      '<button aria-label="Favorite"></button><div class="grow"><strong></strong><small></small></div><button>Open</button><button>Copy link</button><button>Delete</button>';
    el.querySelector('strong').textContent = p.name;
    el.querySelector('small').textContent =
      new Date(p.date).toLocaleDateString() +
      ' · ' +
      p.layout.bins.length +
      ' bins · ' +
      Object.keys(p.tools).length +
      ' tool presets' +
      (p.queued ? ' · ' + p.queued + ' queued' : '');
    const [star, load, share, remove] = el.querySelectorAll('button');
    star.textContent = p.favorite ? '★' : '☆';
    star.setAttribute('aria-pressed', String(p.favorite));
    star.onclick = () => {
      p.favorite = !p.favorite;
      save(rows);
    };
    load.onclick = async () => {
      if (!confirm('Replace the current layout, print queue and included tool settings?')) return;
      try {
        const saved = p.queueId ? await loadSnapshot(p.queueId) : { jobs: [] };
        if (!saved) return note('The saved queue is missing. Your current project has not changed.');
        if (!load.isConnected) return;
        restoreProject(p, ui);
        replaceQueue(saved);
      } catch (e) {
        note('Could not open the project. ' + e.message);
      }
    };
    share.onclick = async () => {
      const url = location.origin + '/#design=' + encodeURIComponent(JSON.stringify(portable(p)));
      try {
        await navigator.clipboard.writeText(url);
        note('Copied a design link with layout text and tool settings. Your libraries stay private.');
      } catch {
        prompt('Copy this link, including layout text and settings.', url);
      }
    };
    remove.onclick = () => {
      if (confirm('Delete “' + p.name + '” and its saved queue?') && save(rows.filter((r) => r !== p)))
        discardSnapshot(p.queueId);
    };
    $('#recent').append(el);
  }
  $('#backup').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ format: 'makerworkbox/1', data: backup() })], {
        type: 'application/json',
      }),
    );
    a.download = 'makerworkbox-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  const file = $('[type=file]');
  $('#restore').onclick = () => file.click();
  file.onchange = async () => {
    try {
      if (file.files[0]) await restore(file.files[0]);
    } catch (e) {
      note('Restore failed. ' + e.message);
    }
    file.value = '';
  };
}
