import { colors, colorFields, showColors } from './colors.js';
import { openSlicer } from './slicer.js';
const $ = (s) => document.querySelector(s);
const form = $('#options'),
  fields = form.elements;
export function designer({ steps, configure, describe, file, source, model = 'bins' }) {
  for (const [container, key, title, value, max, min = 1] of steps) {
    $('#' + container).insertAdjacentHTML(
      'beforeend',
      `<div>
    <label for="${key}">${title}</label><div class="step">
    <button type="button" aria-label="Decrease ${title}" data-step="-1">−</button>
    <input id="${key}" name="${key}" type="number" required min="${min}" max="${max}" value="${value}">
    <button type="button" aria-label="Increase ${title}" data-step="1">+</button></div></div>`,
    );
  }
  const palette = document.createElement('section');
  palette.className = 'palette';
  palette.innerHTML = '<h2>Filament colors</h2>' + colorFields(model==='storehouse') +
    '<p>3MF keeps filament assignments. STL contains only the shape.</p>';
  form.firstElementChild.after(palette);
  const args = new URLSearchParams(location.search);
  for (const field of form.querySelectorAll('input,select')) {
    if (!args.has(field.name)) continue;
    const value = args.get(field.name);
    if (field.type === 'radio') field.checked = field.value === value;
    else if (field.type === 'checkbox') field.checked = value === 'on';
    else if (field.type === 'color') field.value = value;
    else if (field.type === 'number' || [...field.options].some((o) => o.value === value))
      field.value = value;
  }
  configure(form, fields, args);
  const grid = $('#presets');
  const across = Number(grid.dataset.columns);
  grid.style.setProperty('--across', across);
  const cells = Array.from({ length: across * Number(grid.dataset.rows) }, (_, index) => {
    const width = index % across + 1;
    const depth = Math.floor(index / across) + 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = width + ' × ' + depth;
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      fields.width.value = width;
      fields.depth.value = depth;
      form.dispatchEvent(new Event('input'));
    };
    grid.append(button);
    return { button, width, depth };
  });
  const state = () =>
    Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [
        k,
        fields[k].type === 'number'
          ? fields[k].valueAsNumber
          : fields[k].type === 'checkbox'
            ? true
            : v,
      ]),
    );
  const edit = window.frameElement && parent.layoutEdit;
  const back = document.createElement('button');
  // Capture the original inputs before automatic width/compartment corrections.
  const initial=state();
  if (model==='storehouse') {
    initial.columns=initial.across+1;
    initial.rows=initial.along+1;
    initial.ledge=initial.ledge==='custom'?initial.customTape:Number(initial.ledge);
    initial.units=Number(initial.units);
    initial.slope=Number(initial.slope);
    initial.scoop=Number(initial.scoop);
    if (!fields.tapeLength.value) delete initial.tapeLength;
  }
  let latest;
  if (edit && edit.token === args.get('layoutEdit')) {
    back.type = 'button';
    back.textContent = '← Return to layout';
    back.style.width = '100%';
    form.prepend(back);
    back.onclick = () => {
      try {
        if (parent.layoutEdit !== edit) throw Error('Reopen this bin from the planner.');
        edit.apply(latest, initial);
        back.remove();
      } catch (e) { notice(e.message); }
    };
  }
  const enqueue = document.createElement('button');
  enqueue.textContent = '+ Queue';
  enqueue.title = 'Add bin to print queue';
  enqueue.disabled = true;
  const cad = document.createElement('button');
  cad.dataset.scad='';
  cad.textContent = 'Edit in SCAD';
  cad.title = 'Change this bin in the SCAD editor';
  cad.disabled = true;
  if (window.frameElement && parent.document.querySelector('#workbox')) $('#slicer').before(cad, enqueue);
  cad.onclick = async () => {
    try {
      parent.editModel({ name: file(latest), template: {origin: window.frameElement, hash:model==='storehouse'?'#storehouse':'#bins',query:location.search}, ...(await source(latest)) });
    } catch (e) {
      notice(e.message);
    }
  };
  enqueue.onclick = () => parent.enqueuePrint({ name: filename, blob: new Blob([project]), kind: 'bin' });
  const heightWarning = document.createElement('aside');
  heightWarning.setAttribute('role', 'status');
  heightWarning.id = 'height-warning';
  heightWarning.hidden = true;
  $('#bed-warning').after(heightWarning);
  let heightCheck;
  window.addEventListener('printerchange', () => fields.paint.value === 'plain' ? heightCheck?.() : update());
  let worker, timer, timeout, mesh, project, filename, scene, available;
  const viewer = import('./viewer.js')
    .then((m) => m.viewer($('#scene'), model === 'storehouse' ? 2.2 : undefined))
    .catch((err) => {
      console.warn(err);
      return null;
    });
  function stop() {
    clearTimeout(timer);
    clearTimeout(timeout);
    worker?.terminate();
    worker = null;
  }
  function status(text, busy = false) {
    $('#status').textContent = text;
    $('#generation').hidden = !busy;
    $('#viewport').classList.toggle('busy', busy);
  }
  function notice(message) {
    $('#notice').textContent = message;
    $('#notice').hidden = !message;
  }
  function fail(message) {
    stop();
    status('No export available');
    notice(message);
    $('#retry').hidden = false;
  }
  function update() {
    stop();
    mesh = project = heightCheck = null;
    heightWarning.hidden = true;
    cad.disabled = enqueue.disabled = $('#stl').disabled = $('#slicer').disabled = $('#mf').disabled = true;
    $('#retry').hidden = true;
    notice('');
    const w = fields.width.valueAsNumber, d = fields.depth.valueAsNumber;
    for (const { button, width, depth } of cells) {
      button.classList.toggle('covered', width <= w && depth <= d);
      button.setAttribute('aria-pressed', String(width === w && depth === d));
    }
    back.disabled = true;
    let s;
    try {
      showColors(palette);
      s = describe(fields, state);
      colors(s,model==='storehouse');
      latest = s;
      back.disabled = false;
    } catch (e) {
      status('Check settings');
      notice(e.message);
      return;
    } finally {
      $('#measure').textContent = '';
      $('#scene').style.visibility = 'hidden';
      for (const b of form.querySelectorAll('[data-step]')) {
        const f = b.parentNode.querySelector('input');
        b.disabled =
          Number(b.dataset.step) > 0 ? f.valueAsNumber >= +f.max : f.valueAsNumber <= +f.min;
      }
    }
    history.replaceState(null, '', '?' + new URLSearchParams(new FormData(form)));
    status('Updating preview…', true);
    timer = setTimeout(() => start(s), 300);
  }
  function start(s) {
    const begin = performance.now();
    status('Loading OpenSCAD…', true);
    const current =
      available || new Worker('./worker.js?v=lite2&model=' + model, { type: 'module' });
    available = null;
    worker = current;
    timeout = setTimeout(
      () => fail('Rendering took over 90 seconds. Try fewer compartments.'),
      90000,
    );
    current.onerror = () => fail('Unable to load the renderer. Check your connection and retry.');
    current.onmessage = async ({ data }) => {
      if (current !== worker) return;
      if (data.stage) return status(data.stage, true);
      if (data.error) return fail(data.error);
      const display = await viewer;
      if (current !== worker) return;
      clearTimeout(timeout);
      available = current;
      worker = null;
      mesh = data.mesh;
      project = data.project;
      if (data.packagingError) notice('3MF packaging failed. You can still download STL.');
      else {
        performance.clearMarks(model + ':complete');
        performance.mark(model + ':complete', {
          detail: { ...data.stats, totalMs: performance.now() - begin },
        });
      }
      filename = file(s);
      const view = new DataView(mesh.buffer);
      const lo = [Infinity, Infinity, Infinity],
        hi = lo.map((v) => -v);
      for (let p = 96; p < mesh.length; p += 50) {
        for (let j = 0; j < 9; j++) {
          const n = view.getFloat32(p + 4 * j, true),
            axis = j % 3;
          lo[axis] = Math.min(lo[axis], n);
          hi[axis] = Math.max(hi[axis], n);
        }
      }
      const buildHeight = hi[2] - lo[2];
      const checkHeight = () => {
        const printer = window.currentPrinter?.();
        const warning = heightWarning;
        warning.hidden = !printer || buildHeight <= printer.height + 0.01;
        warning.textContent = warning.hidden ? '' : 'Bin exceeds the ' + printer.height + ' mm build height.';
      };
      checkHeight();
      heightCheck = checkHeight;
      $('#measure').textContent = hi.map((v, i) => +(v - lo[i]).toFixed(2)).join(' × ') + ' mm';
      cad.disabled = $('#stl').disabled = false;
      enqueue.disabled = $('#slicer').disabled = $('#mf').disabled = !project;
      scene = display;
      try {
        if (!scene) throw Error('No WebGL');
        scene.update(mesh, colors(s,model==='storehouse'));
        $('#scene').style.visibility = 'visible';
      } catch (e) {
        notice('3D preview unavailable. You can still download the bin.');
        console.warn(e);
      }
      status(
        'Ready · ' +
          view.getUint32(80, true).toLocaleString() +
          ' triangles · ' +
          ((performance.now() - begin) / 1000).toFixed(1) +
          ' s',
      );
    };
    current.postMessage({...s,printer:window.currentPrinter?.()});
  }
  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#restore').onclick = () => {
    form.reset();
    $('[data-view=iso]').click();
    update();
  };
  form.addEventListener('click', (e) => {
    if (!e.target.dataset.step) return;
    e.target.parentNode.querySelector('input').stepUp(+e.target.dataset.step);
    update();
  });
  $('#retry').onclick = update;
  for (const btn of document.querySelectorAll('[data-view]'))
    btn.onclick = () => {
      scene?.view(btn.dataset.view);
      document
        .querySelectorAll('[data-view]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    };
  function download(ext) {
    if (!mesh) return;
    const data = ext === 'stl' ? mesh : project;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'model/' + ext }));
    a.download = filename + '.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  $('#stl').onclick = () => download('stl');
  $('#slicer').onclick = () => {
    const blob = new Blob([project], { type: 'model/3mf' });
    openSlicer([{ title: model === 'storehouse' ? 'HF bin' : 'Gridfinity bin', name: filename, get: () => blob }]);
  };
  $('#mf').onclick = () => download('3mf');
  update();
}
