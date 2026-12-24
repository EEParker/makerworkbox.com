import { profiles } from './bins/storehouse.js';
import { enqueue } from './queue.js';

const fresh = () => ({ profile: 'gf', width: 420, depth: 294, height: 4, bins: [] });
const key = 'makerworkbox.layout.v1';
let plan = fresh(),
  selected = -1;
function grid(p) {
  return p.profile === 'gf' ? [Math.floor(p.width / 42), Math.floor(p.depth / 42)] : [p.width, p.depth];
}
function fits(p, b, skip = -1) {
  const [cols, rows] = grid(p);
  const max = p.profile === 'gf' ? 7 : 10;
  return (
    [b.x, b.y, b.w, b.d].every(Number.isInteger) &&
    b.w > 0 &&
    b.d > 0 &&
    b.w <= max &&
    b.d <= max &&
    b.x >= 0 &&
    b.y >= 0 &&
    b.x + b.w <= cols &&
    b.y + b.d <= rows &&
    !p.bins.some(
      (a, i) => i !== skip && b.x < a.x + a.w && b.x + b.w > a.x && b.y < a.y + a.d && b.y + b.d > a.y,
    )
  );
}
export function validatePlan(p) {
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
    !p.bins.every((b, i) => typeof b.text === 'string' && b.text.length <= 60 && fits(p, b, i))
  )
    throw Error('Check the grid size and make sure all bins fit without overlapping.');
  return p;
}
export const snapshot = () => structuredClone(plan);
export function loadLayout(p) {
  validatePlan(p);
  localStorage.setItem(key, JSON.stringify(p));
  plan = structuredClone(p);
  selected = -1;
}
try {
  plan = validatePlan(JSON.parse(localStorage.getItem(key)));
} catch {}
function settings(b) {
  const { profile, height } = plan;
  const common = { width: b.w, depth: b.d, columns: 1, rows: 1, units: 1 };
  return profile === 'gf'
    ? {
        ...common,
        height,
        style: b.text ? 'cullenect' : 'disabled',
        wall: 'back',
        position: 'center',
        lip: 'normal',
      }
    : {
        ...common,
        profile,
        ...profiles[profile],
        wall: 1.2,
        reinforcement: 0.8,
        slope: 45,
        scoop: 0,
        label: b.text ? 'v2' : 'none',
        distribution: 'one',
        ledge: 0,
      };
}
export function layout({ body, close, note, open }) {
  const $ = (s) => body.querySelector(s);
  const gf = plan.profile === 'gf',
    [cols, rows] = grid(plan);
  body.innerHTML = `<h2>Plan a drawer or case</h2>
  <div class="row"><label>System<select id="system"><option value="gf">Gridfinity drawer</option><option value="high">HF medium · New</option><option value="short">HF medium · ⚠️ Old</option><option value="tall">HF large</option></select></label>
  <label>${gf ? 'Width (mm)' : 'Columns'}<input type="number" id="wide" value="${plan.width}"></label>
  <label>${gf ? 'Depth (mm)' : 'Rows'}<input type="number" id="deep" value="${plan.depth}"></label>
  ${gf ? '<label>Height (U)<input type="number" id="high" value="' + plan.height + '"></label>' : ''}
  <button id="apply">Apply size</button></div>
  <p>${gf ? '42 mm grid · ' + +(plan.width - cols * 42).toFixed(2) + ' × ' + +(plan.depth - rows * 42).toFixed(2) + ' mm remaining along the edges.' : 'Adjust the usable grid to your case. Leave cells clear around the handle and lid obstructions.'}</p>
  <div class="wb-layout"><div><div id="wb-board" aria-label="Bin layout"></div>
  <p id="summary"></p></div><div class="wb-options">
  <div class="row"><button id="add" class="primary">+ Add bin</button>
  <label>Width (cells)<input type="number" min="1" id="bw"></label>
  <label>Depth (cells)<input type="number" min="1" id="bd"></label>
  <label class="grow">Snap label text (optional)<input maxlength="60" id="caption" placeholder="M3 screws"></label></div>
  <div class="row"><button id="rotate">Rotate</button><button id="copy">Duplicate</button><button id="remove">Remove</button><button id="edit">Open in designer</button>
  ${gf ? '<button id="base">Create baseplate</button>' : ''}</div>
  <p>Tap an empty cell to add a bin. Drag a bin or use its arrow keys to move it. Named bins get a 1 U snap socket.</p>
  </div></div><div class="row card"><div class="grow"><strong>Parts list</strong><small id="list"></small></div>
  <button id="save">Save project</button><button id="labels">Make labels</button><button class="primary" id="batch">Queue bins</button></div>
  <button id="csv">Download parts CSV</button>`;
  $('#system').value = plan.profile;
  $('#system').onchange = (e) => {
    const profile = e.target.value;
    if (profile === 'gf' || gf) {
      if (plan.bins.length && !confirm('Start a new layout and clear the current bins?')) {
        e.target.value = plan.profile;
        return;
      }
      loadLayout(profile === 'gf' ? fresh() : { ...fresh(), profile, width: 10, depth: 4 });
      open('layout');
    } else {
      loadLayout({ ...plan, profile });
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
      loadLayout(p);
      open('layout');
    } catch (e) {
      note('Use 1–24 cells per side and 3–20 U height. ' + e.message);
    }
  };
  const board = $('#wb-board');
  board.style.gridTemplateColumns = 'repeat(' + cols + ',1fr)';
  board.style.gridTemplateRows = 'repeat(' + rows + ',1fr)';
  const ratio = (cols / rows) * (gf ? 1 : profiles[plan.profile].pitchX / profiles[plan.profile].pitchY);
  board.style.aspectRatio = ratio;
  board.style.width = 'min(100%,' + ratio * 44 + 'dvh)';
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
  function add(b) {
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++)
        if (fits(plan, { ...b, x, y })) return place({ ...b, x, y }, plan.bins.length);
    note('No available space for this bin.');
  }
  const current = () => plan.bins[selected];
  $('#add').onclick = () => add({ w: 1, d: 1, text: '' });
  $('#copy').onclick = () => add(current());
  $('#remove').onclick = () => {
    plan.bins.splice(selected, 1);
    selected = -1;
    paint();
  };
  $('#rotate').onclick = () => place({ ...current(), w: current().d, d: current().w }, selected);
  for (const [id, k] of [
    ['#bw', 'w'],
    ['#bd', 'd'],
  ])
    $(id).onchange = (e) => {
      if (!place({ ...current(), [k]: e.target.valueAsNumber }, selected)) e.target.value = current()[k];
    };
  $('#caption').oninput = (e) => {
    current().text = e.target.value;
    paint();
  };
  $('#edit').onclick = () => {
    const s = settings(current());
    if (!gf) {
      delete s.columns;
      delete s.rows;
    }
    close();
    window.openTool(gf ? '#bins' : '#storehouse', s);
  };
  if (gf)
    $('#base').onclick = () => {
      if (plan.width > 900 || plan.depth > 900)
        return note('Baseplates support up to 900 mm on each side.');
      close();
      window.openTool('#gridclick', { plate_size: [plan.width, plan.depth] });
    };
  $('#labels').onclick = () => {
    const texts = plan.bins.map((b) => b.text.trim()).filter(Boolean);
    try {
      window.makeLabels({ system: gf ? 'gf' : 'hf', units: 1, texts });
      close();
    } catch (e) {
      note(e.message);
    }
  };
  $('#save').onclick = () => open('projects');
  $('#csv').onclick = () => {
    const data = plan.bins.map((b) =>
      [
        plan.profile,
        b.x + 1,
        b.y + 1,
        b.w,
        b.d,
        gf ? plan.height * 7 : profiles[plan.profile].height,
        '"' + b.text.replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"',
      ].join(','),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([['system,column,row,width_cells,depth_cells,body_mm,label', ...data].join('\r\n')], {
        type: 'text/csv',
      }),
    );
    a.download = 'bin-layout.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  function groups() {
    const map = new Map();
    for (const b of plan.bins) {
      const name =
        (gf ? 'Gridfinity' : 'HF ' + plan.profile) + ' ' + b.w + ' × ' + b.d + (b.text ? ' · snap' : '');
      if (!map.has(name))
        map.set(name, {
          name,
          kind: 'bin',
          model: gf ? 'bins' : 'storehouse',
          settings: settings(b),
          qty: 0,
        });
      map.get(name).qty++;
    }
    return [...map.values()];
  }
  $('#batch').onclick = () => {
    for (const job of groups()) enqueue(job);
    open('queue');
  };
  function paint() {
    note();
    try {
      localStorage.setItem(key, JSON.stringify(plan));
    } catch {
      note('Storage full. This layout is only available in this tab.');
    }
    board.replaceChildren();
    const chosen = current();
    for (const id of ['#bw', '#bd', '#caption', '#remove', '#copy', '#rotate', '#edit'])
      $(id).disabled = !chosen;
    $('#bw').value = chosen?.w ?? '';
    $('#bd').value = chosen?.d ?? '';
    if (document.activeElement !== $('#caption')) $('#caption').value = chosen?.text ?? '';
    const free = cols * rows - plan.bins.reduce((n, b) => n + b.w * b.d, 0);
    $('#summary').textContent =
      cols + ' × ' + rows + ' grid · ' + plan.bins.length + ' bins · ' + free + ' empty cells';
    $('#list').textContent =
      groups()
        .map((g) => g.qty + ' × ' + g.name)
        .join(' / ') || 'Add your first bin to begin.';
    $('#labels').disabled = !plan.bins.some((b) => b.text.trim());
    $('#batch').disabled = $('#csv').disabled = !plan.bins.length;
    function tile(b) {
      const el = document.createElement('button');
      el.style.gridArea = [b.y + 1, b.x + 1, 'span ' + b.d, 'span ' + b.w].join('/');
      board.append(el);
      return el;
    }
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const b = { x, y, w: 1, d: 1, text: '' };
        if (!fits(plan, b)) continue;
        const el = tile(b);
        el.setAttribute('aria-label', 'Add at column ' + (x + 1) + ' row ' + (y + 1));
        el.onclick = () => place(b, plan.bins.length);
      }
    plan.bins.forEach((b, i) => {
      const el = tile(b);
      el.className = 'tile' + (i === selected ? ' chosen' : '');
      if (b.d > b.w) el.classList.add('vertical');
      el.textContent = b.text || b.w + ' × ' + b.d;
      el.title = el.textContent + ' · ' + b.w + ' × ' + b.d;
      el.onclick = () => {
        selected = i;
        paint();
        board.querySelector('.chosen').focus();
      };
      el.onkeydown = (e) => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
          e.key
        ];
        if (!delta) return;
        e.preventDefault();
        if (place({ ...b, x: b.x + delta[0], y: b.y + delta[1] }, i))
          board.querySelector('.chosen').focus();
      };
      el.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        const rect = board.getBoundingClientRect();
        let next;
        el.onpointermove = (ev) => {
          const dx = Math.round(((ev.clientX - e.clientX) * cols) / rect.width),
            dy = Math.round(((ev.clientY - e.clientY) * rows) / rect.height);
          next = { ...b, x: b.x + dx, y: b.y + dy };
          el.style.transform = 'translate(' + (dx * 100) / b.w + '%,' + (dy * 100) / b.d + '%)';
          el.classList.toggle('blocked', !fits(plan, next, i));
        };
        el.onpointercancel = paint;
        el.onpointerup = () => {
          el.onpointermove = null;
          if (next) {
            el.style.transform = '';
            el.classList.remove('blocked');
            if (!place(next, i)) {
              el.addEventListener('click', (ev) => ev.stopImmediatePropagation(), {
                once: true,
                capture: true,
              });
            }
          }
        };
      };
    });
  }
  paint();
}
