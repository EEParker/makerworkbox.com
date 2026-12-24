import { validatePlan } from './layout.js';
const projectsKey = 'makerworkbox.projects.v1';
const layoutKey = 'makerworkbox.layout.v1';
const keys = [
  projectsKey,
  layoutKey,
  'makerworkbox.theme',
  'makerworkbox.printers.v1',
  'makerworkbox.labels.v1',
  'makerworkbox.labels.v1.plate',
  'cutcraft.projects.v1',
  'cutcraft.blades.v1',
];
const tools = ['#bins', '#storehouse', '#gridclick'];
const read = () => JSON.parse(localStorage.getItem(projectsKey) || '[]');
const backup = () => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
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
      (f) => f.contentWindow.location.pathname === path,
    );
    if (frame) {
      const app = frame.contentWindow;
      states[hash] = app.captureBaseplate?.() ?? app.location.search;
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
    keys.some((k) => data[k] !== null && typeof data[k] !== 'string') ||
    Object.keys(data).some((k) => !keys.includes(k))
  )
    throw Error('Invalid Maker Workbox backup.');
  const { validateData } = await import('./validate.js');
  for (const k of keys) {
    if (data[k] === null) continue;
    if (k === 'makerworkbox.theme') {
      if (!['dark', 'system', 'light'].includes(data[k])) throw Error('Invalid theme.');
    } else {
      const value = JSON.parse(data[k]);
      if (k === projectsKey) value.forEach(checkProject);
      else if (k === layoutKey) validatePlan(value);
      else validateData(k, value);
    }
  }
  if (
    !confirm(
      'Replace all local projects, settings, layout and labels with this backup? The page will reload and clear the print queue.',
    )
  )
    return;
  const prior = backup();
  function apply(values) {
    for (const k of keys) localStorage.removeItem(k);
    for (const k of keys) if (values[k] !== null) localStorage.setItem(k, values[k]);
  }
  try {
    apply(data);
  } catch (e) {
    apply(prior);
    throw e;
  }
  location.reload();
}
export function projects(ui) {
  const { body, note, open, snapshot } = ui;
  const revision = localStorage.getItem(projectsKey);
  const rows = read().sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.date - a.date);
  body.innerHTML = `<h2>Saved projects</h2><p>Save the current layout and the last valid settings in each open bin and baseplate tool. Open a project to replace those designs.</p>
    <form class="row"><input class="grow" aria-label="Project name" required maxlength="80" placeholder="Electronics drawer">
    <button class="primary">Save project</button></form><div id="recent"></div>
    <div class="card"><strong>Back up this browser</strong><p>Includes saved projects, the current layout, labels, cut projects, saw and printer profiles, and preferences. Save open designs first. The temporary print queue stays in this tab.</p>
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
    } catch {
      note('Cannot save. Check your browser storage.');
    }
  }
  $('form').onsubmit = (e) => {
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
    save([p, ...rows.filter((r) => r !== existing)]);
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
      ' tool presets';
    const [star, load, share, remove] = el.querySelectorAll('button');
    star.textContent = p.favorite ? '★' : '☆';
    star.setAttribute('aria-pressed', String(p.favorite));
    star.onclick = () => {
      p.favorite = !p.favorite;
      save(rows);
    };
    load.onclick = () => {
      if (confirm('Replace your current layout and the included tool settings?')) restoreProject(p, ui);
    };
    share.onclick = async () => {
      const url = location.origin + '/#design=' + encodeURIComponent(JSON.stringify(p));
      try {
        await navigator.clipboard.writeText(url);
        note('Copied a design link with layout text and tool settings. Your libraries stay private.');
      } catch {
        prompt('Copy this link, including layout text and settings.', url);
      }
    };
    remove.onclick = () => {
      if (confirm('Delete “' + p.name + '”?')) save(rows.filter((r) => r !== p));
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
