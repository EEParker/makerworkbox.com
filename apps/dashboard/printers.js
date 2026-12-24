// Shared printer profiles. Loaded in every tool, before the app modules.
(() => {
  const key = 'makerworkbox.printers.v1';
  const slicers = {
    '': 'Ask each time', orca: 'OrcaSlicer', bambu: 'Bambu Studio',
    creality: 'Creality Print', prusa: 'PrusaSlicer', cura: 'Cura',
  };
  // name, width, depth, preset, AMS
  const models = [
    ['Bambu Lab A1 mini', 180, 180, '', true], ['Bambu Lab A1', 256, 256, '', true],
    ['Bambu Lab P1S', 256, 256, '', true], ['Bambu Lab X1C', 256, 256, 'x1c', true],
    ['Bambu Lab X2D', 256, 256, 'x2d', true], ['Bambu Lab H3C', 330, 320, 'h3c', true],
    ['Prusa MK4S', 250, 210, '', false], ['Prusa CORE One', 250, 220, '', false],
    ['Creality Ender-3 V3', 220, 220, '', false], ['Creality K1', 220, 220, '', false],
  ];
  const limits = { width: [56, 510], depth: [56, 510], nozzle: [0.1, 1.2], layer: [0.04, 0.8] };

  function clean(p) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id) return null;
    const name = typeof p.name === 'string' ? p.name.trim().slice(0, 60) : '';
    if (!name) return null;
    for (const [k, [low, high]] of Object.entries(limits))
      if (!Number.isFinite(p[k]) || p[k] < low || p[k] > high) return null;
    return {
      id: p.id, name, width: p.width, depth: p.depth, height: Number.isFinite(p.height) && p.height >= 1 && p.height <= 2000 ? p.height : 180, nozzle: p.nozzle, layer: p.layer,
      ams: p.ams === true,
      slicer: Object.hasOwn(slicers, p.slicer) ? p.slicer : '',
      preset: ['x1c', 'x2d', 'h3c'].includes(p.preset) ? p.preset : '',
    };
  }
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      const profiles = Array.isArray(data?.profiles) ? data.profiles.map(clean).filter(Boolean) : [];
      return { active: profiles.some((p) => p.id === data.active) ? data.active : null, profiles };
    } catch {
      return { active: null, profiles: [] };
    }
  }
  function currentPrinter() {
    const { active, profiles } = load();
    const found = profiles.find((p) => p.id === active);
    if (!found) return null;
    const { id, ...printer } = found;
    return printer;
  }
  const notify = () =>
    window.dispatchEvent(new CustomEvent('printerchange', { detail: currentPrinter() }));
  function save(data) {
    localStorage.setItem(key, JSON.stringify({ version: 1, ...data }));
    notify();
  }
  window.addEventListener('storage', (e) => {
    if (e.key === key || e.key === null) notify();
  });

  function openPrinters() {
    if (document.querySelector('.workbox-printers[open]')) return;
    const opener = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'workbox-printers';
    dialog.setAttribute('aria-labelledby', 'workbox-printers-title');
    dialog.innerHTML = `
      <form>
        <h2 id="workbox-printers-title">Printer</h2>
        <p>Baseplates, bins, cases, labels and the print queue share these settings. It is saved in this browser.</p>
        <label>Saved printers<select name="saved"></select></label>
        <label data-new>Start from<select name="model"></select></label>
        <label>Name<input name="name" maxlength="60" required></label>
        <div class="row">
          <label>Bed width (mm)<input name="width" type="number" min="56" max="510" step="any" required></label>
          <label>Bed depth (mm)<input name="depth" type="number" min="56" max="510" step="any" required></label>
        </div>
        <div class="row">
          <label>Build height (mm)<input name="height" type="number" min="1" max="2000" step="any" required></label>
          <label>Nozzle (mm)<input name="nozzle" type="number" min="0.1" max="1.2" step="any" required></label>
          <label>Layer height (mm)<input name="layer" type="number" min="0.04" max="0.8" step="any" required></label>
        </div>
        <label class="check"><input name="ams" type="checkbox"> Multicolor printing</label>
        <label>Preferred slicer<select name="slicer"></select></label>
        <p class="warning" role="status"></p>
        <div class="buttons">
          <button type="button" data-delete>Delete</button>
          <button type="button" data-none>Use no shared printer</button>
          <span></span>
          <button type="button" data-close>Cancel</button>
          <button type="submit" class="primary">Save and use</button>
        </div>
      </form>`;
    const form = dialog.querySelector('form'), f = form.elements;
    const find = (s) => dialog.querySelector(s);
    const warning = find('.warning');
    let data = load(), preset = '';
    for (const [value, title] of Object.entries(slicers)) f.slicer.add(new Option(title, value));
    models.forEach(([name], i) => f.model.add(new Option(name, String(i))));
    f.model.add(new Option('Other printer', ''));

    function check() {
      const layer = f.layer.valueAsNumber, nozzle = f.nozzle.valueAsNumber;
      const notes = [];
      if (layer > nozzle * 0.8)
        notes.push(`Layers are usually at most 80% of the nozzle: ${+(nozzle * 0.8).toFixed(2)} mm here.`);
      if (!f.ams.checked) notes.push('Multicolor flush labels and peel stacks need a multicolor unit.');
      warning.textContent = notes.join(' ');
    }
    function fill(p) {
      for (const k of ['name', 'width', 'depth', 'height', 'nozzle', 'layer', 'slicer']) f[k].value = p[k];
      f.ams.checked = p.ams;
      preset = p.preset;
      check();
    }
    function start() {
      const m = models[f.model.value] ?? ['My printer', 220, 220, '', false];
      fill({ name: m[0], width: m[1], depth: m[2], height: ({x1c:256,x2d:256,h3c:325})[m[3]] ?? 180, nozzle: 0.4, layer: 0.2, slicer: '', preset: m[3], ams: m[4] });
    }
    function choose(id) {
      f.saved.replaceChildren(
        ...data.profiles.map((p) => new Option(p.name + (p.id === data.active ? ' · in use' : ''), p.id)),
        new Option('Add a printer…', ''),
      );
      f.saved.value = id ?? '';
      const found = data.profiles.find((p) => p.id === id);
      find('[data-new]').hidden = !!found;
      find('[data-delete]').hidden = !found;
      find('[data-none]').hidden = !data.active;
      if (found) fill(found);
      else start();
    }
    function attempt(next) {
      try {
        save(next);
        data = load();
        return true;
      } catch {
        warning.textContent = 'This browser could not save the printer. Check its storage settings.';
        return false;
      }
    }
    f.saved.onchange = () => choose(f.saved.value);
    f.model.onchange = start;
    form.addEventListener('input', check);
    find('[data-delete]').onclick = () => {
      const p = data.profiles.find((item) => item.id === f.saved.value);
      if (!p || !confirm(`Delete "${p.name}"?`)) return;
      const rest = data.profiles.filter((item) => item !== p);
      if (attempt({ active: data.active === p.id ? null : data.active, profiles: rest })) {
        choose(data.active ?? data.profiles[0]?.id);
        f.saved.focus();
      }
    };
    find('[data-none]').onclick = () => {
      if (attempt({ ...data, active: null })) dialog.close();
    };
    find('[data-close]').onclick = () => dialog.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      const id = f.saved.value || crypto.randomUUID();
      const p = clean({
        id, preset, name: f.name.value, width: f.width.valueAsNumber, depth: f.depth.valueAsNumber,
        height: f.height.valueAsNumber, nozzle: f.nozzle.valueAsNumber, layer: f.layer.valueAsNumber,
        ams: f.ams.checked, slicer: f.slicer.value,
      });
      if (!p) {
        warning.textContent = 'Enter a printer name.';
        f.name.focus();
        return;
      }
      // Another tab may have saved since this dialog opened.
      const latest = load().profiles;
      const profiles = latest.some((item) => item.id === id)
        ? latest.map((item) => (item.id === id ? p : item)) : [...latest, p];
      if (attempt({ active: id, profiles })) dialog.close();
    };
    dialog.onclose = () => {
      dialog.remove();
      if (opener?.isConnected) opener.focus?.();
    };
    choose(data.active ?? data.profiles[0]?.id);
    document.body.append(dialog);
    dialog.showModal();
  }
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('printer-profile');
    if (!button) return;
    function update() {
      const p = currentPrinter();
      const size = p ? p.width+' × '+p.depth+' mm' : 'Printer';
      button.querySelector('span').textContent = size;
      button.title = p ? p.name+' · '+size : 'Printer settings';
      button.setAttribute('aria-label', 'Printer settings · '+button.title);
    }
    button.onclick = openPrinters;
    window.addEventListener('printerchange', update);
    update();
  });
  // validatePrinter returns a clean stored profile, or null. Backup restore uses it.
  Object.assign(window, { currentPrinter, openPrinters, validatePrinter: clean });
})();
