import { buildInteriors } from '../bins/interiors.js';
import { profiles } from '../bins/storehouse.js';

export function positions(plan, settings) {
  const gf = plan.profile === 'gf';
  const { pitchX: px, pitchY: py } = gf ? { pitchX: 42, pitchY: 42 } : profiles[plan.profile];
  const front = !gf && plan.width === 10 && plan.depth === 4;
  const width = gf ? plan.width : plan.width * px;
  const rows = gf ? plan.depth : plan.depth * py;
  const depth = rows + (front ? 2 * px : 0);
  const bins = plan.bins.map((bin) => ({ bin, settings: settings(bin) }));
  const height = Math.max(
    ...bins.map(({ settings: s }) => (gf ? s.height * 7 + (s.lip === 'none' ? 0 : 3.74) : s.height)),
  );
  const placements = bins.map(({ bin: b, settings: s }) => {
    let x = (b.x + b.w / 2) * px,
      y = (b.y + b.d / 2) * py,
      angle = 0;
    if (b.section) {
      x = (b.section === 'left' ? 0 : width - 2 * py) + (b.x + b.d / 2) * py;
      y = rows + (b.y + b.w / 2) * px;
      angle = -Math.PI / 2;
    }
    return { settings: s, x: x - width / 2, y: depth / 2 - y, z: -height / 2, angle };
  });
  return { placements, width, depth, height, model: gf ? 'bins' : 'storehouse' };
}
export async function previewLayout(body, plan, settings) {
  const dialog = document.createElement('dialog');
  dialog.className = 'planner-dialog layout-preview';
  dialog.setAttribute('aria-labelledby', 'preview-title');
  dialog.innerHTML = `
    <div class="dialog-title"><h2 id="preview-title">Layout preview</h2><button aria-label="Close preview">×</button></div>
    <div class="row"><button data-view="iso" aria-pressed="true">3D</button><button data-view="top">Top</button><button data-view="front">Front</button></div>
    <div class="plan-scene"></div>
    <progress aria-label="Rendering bins"></progress>
    <p role="status"></p>
    <small>Drag to orbit. Scroll or pinch to zoom. The outline shows the layout bounds. Labels print separately.</small>`;
  const $ = (s) => dialog.querySelector(s);
  const controller = new AbortController(),
    status = $('[role=status]'),
    progress = $('progress');
  let display;
  $('button[aria-label]').onclick = () => dialog.close();
  const dispose = () => {
    observer.disconnect();
    controller.abort();
    display?.dispose();
    display = null;
    dialog.remove();
  };
  // A shared design link or browser Back can replace the planner while this dialog is open.
  const observer = new MutationObserver(() => {
    if (!dialog.isConnected) dispose();
  });
  observer.observe(body, { childList: true });
  dialog.onclose = dispose;
  body.append(dialog);
  dialog.showModal();
  const buttons = dialog.querySelectorAll('[data-view]');
  for (const b of buttons) b.disabled = true;
  try {
    const { placements, width, depth, height, model } = positions(plan, settings);
    const [{ viewer }, { items, stats }] = await Promise.all([
      import('../bins/viewer.js'),
      buildInteriors(placements, model, controller.signal, (n, total) => {
        progress.max = total;
        progress.value = n;
        status.textContent = 'Rendering ' + n + ' of ' + total + ' unique shapes…';
      }),
    ]);
    if (!dialog.open || controller.signal.aborted) return;
    display = viewer($('.plan-scene'), 1.4);
    display.layout(items, width, depth, height);
    for (const b of buttons) {
      b.disabled = false;
      b.onclick = () => {
        display.view(b.dataset.view);
        for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn === b));
      };
    }
    status.textContent =
      stats.count +
      (stats.count === 1 ? ' bin' : ' bins') +
      ' · ' +
      [width, depth, height].map((v) => +v.toFixed(2)).join(' × ') +
      ' mm · ' +
      stats.built +
      ' rendered · ' +
      (stats.unique - stats.built) +
      ' cached';
  } catch (err) {
    controller.abort();
    status.textContent = err.message;
  } finally {
    progress.hidden = true;
  }
}
