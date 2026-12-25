import { controls, mountGenerator } from '../generator.js';
const fields = {
  span: ['Profile width (mm, 0 uses file size)', 0, 500, 0],
  clearance: ['Clearance per side (mm)', 0, 4, 0.3],
  floor: ['Floor (mm)', 1, 20, 2],
  pocket: ['Pocket depth (mm)', 0.5, 200, 10],
};
function store(id, file) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('workbox.profiles', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction('files', file ? 'readwrite' : 'readonly'),
        files = tx.objectStore('files');
      const op = file ? files.put(file, id) : files.get(id);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
export function pocket(button, args, getBase, changed) {
  const dialog = document.createElement('dialog');
  dialog.className = 'bench-box';
  dialog.innerHTML =
    '<div class="bench-head"><strong>Case insert</strong><button>Close</button></div><p>Fit a flat tray over the case grid. The pocket follows the outline from above. Choose a closed binary STL in mm or a vector SVG.</p><input type="file" aria-label="Pocket profile" accept=".svg,.stl"><div id="dimensions"></div><div class="bench-head"><button id="render-pocket">Preview insert</button><button data-format="stl" disabled>STL</button><button data-format="3mf" disabled>3MF</button></div><p role="status"></p><div id="pocket-view" style="height:260px" hidden></div><p>Export this tray separately. The case set and queue exclude it. Saved projects reference the file in this browser only. Backups and shared links exclude the file.</p><button id="forget-pocket">Detach profile</button>';
  document.body.append(dialog);
  const $ = (s) => dialog.querySelector(s),
    notify = (text) => ($('[role=status]').textContent = text);
  let id = args.get('profileId') || '',
    rev = 0;
  const read = controls($('#dimensions'), fields, Object.fromEntries(args));
  const tool = mountGenerator(
    new URL('./pocket-worker.js', import.meta.url),
    $('#pocket-view'),
    dialog.querySelectorAll('[data-format]'),
    notify,
  );
  function sync() {
    button.textContent = id ? 'Edit case insert' : 'Design case insert';
  }
  sync();
  async function preview() {
    const r = ++rev;
    tool.reset();
    notify('Reading profile…');
    try {
      const file = await store(id);
      if (r !== rev) return;
      if (!file) throw Error('Profile missing. Choose the original file on this device.');
      let bytes = new Uint8Array(await file.arrayBuffer()),
        type = file.name.split('.').pop().toLowerCase();
      if (type === 'svg') {
        bytes = vectorProfile(bytes);
      }
      if (r !== rev) return;
      tool.build({ bytes, type, values: read(), base: getBase() }, (d, visible) =>
        notify(
          (visible ? '' : 'Preview unavailable. ') +
            'File ' +
            d.original +
            ' mm · Profile ' +
            d.dims +
            ' · Tray ' +
            [d.x, d.y, d.h].join(' × ') +
            ' mm · Render ' +
            Math.round(d.geometryMs) +
            ' ms · 3MF ' +
            Math.round(d.packagingMs) +
            ' ms',
        ),
      );
    } catch (e) {
      if (r === rev) notify(e.message);
    }
  }
  button.onclick = () => {
    dialog.showModal();
    if (id) preview();
    else notify('Choose a profile to start.');
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => {
    rev++;
    tool.reset();
  };
  $('#render-pocket').onclick = preview;
  $('#forget-pocket').onclick = () => {
    id = '';
    $('input').value = '';
    sync();
    changed();
    dialog.close();
  };
  $('input').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    tool.reset();
    const r = ++rev;
    if (!/\.(stl|svg)$/i.test(file.name) || file.size > 5 * 1024 * 1024)
      return notify('Choose a binary STL or SVG up to 5 MB.');
    try {
      const next = crypto.randomUUID();
      await store(next, file);
      if (rev !== r) return;
      id = next;
      sync();
      changed();
      preview();
    } catch {
      notify('Check your browser storage. The file could not be saved.');
    }
  };
  $('#dimensions').oninput = () => {
    rev++;
    tool.reset();
    notify('Preview to apply changes.');
    if (id && Object.values(read()).every(Number.isFinite)) changed();
  };
  return (params) => {
    if (id) {
      params.set('profileId', id);
      for (const [k, v] of Object.entries(read())) params.set(k, v);
    }
  };
}

function vectorProfile(bytes) {
  const text = new TextDecoder().decode(bytes);
  if (/<!ENTITY/i.test(text)) throw Error('Remove XML entities from the SVG.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.documentElement.localName !== 'svg') throw Error('Choose a valid SVG.');
  for (const el of doc.querySelectorAll('defs,metadata,namedview,title,desc')) el.remove();
  for (const style of doc.querySelectorAll('style')) {
    if (/transform|display|visibility|clip-path|mask|@import|url\s*\(/i.test(style.textContent))
      throw Error('Flatten styled geometry before importing.');
    style.remove();
  }
  for (const el of doc.querySelectorAll('*')) {
    const tag = el.localName;
    if (!['svg', 'g', 'rect', 'path', 'circle', 'ellipse', 'polygon'].includes(tag))
      throw Error('Convert <' + tag + '> to a closed path before importing.');
    if (
      tag === 'path' &&
      el
        .getAttribute('d')
        ?.split(/[Mm]/)
        .slice(1)
        .some((part) => !/[zZ]\s*$/.test(part))
    )
      throw Error('Close each path in the SVG.');
    for (const attr of Array.from(el.attributes)) {
      if (
        /^(href|clip-path|mask|display|visibility)$/i.test(attr.localName) ||
        /url\s*\(|display\s*:|visibility\s*:|transform\s*:/i.test(attr.value)
      )
        throw Error('Flatten hidden or referenced geometry before importing.');
      if (/^on/i.test(attr.name) || (attr.prefix && attr.prefix !== 'xmlns'))
        el.removeAttributeNode(attr);
    }
  }
  return new TextEncoder().encode(new XMLSerializer().serializeToString(doc.documentElement));
}
