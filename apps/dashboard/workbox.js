import { layout, snapshot, loadLayout } from './layout.js';
import { projects, readShared } from './projects.js';
import { queue, enqueue, initializeQueue } from './queue.js';

const dialog = document.createElement('dialog');
dialog.id = 'wb';
dialog.setAttribute('aria-label', 'Maker Workbox projects');
dialog.innerHTML = `<div class="wb-head"><nav aria-label="Project tools">
<button data-panel="projects">Projects</button><button data-panel="layout">Layout</button>
<button data-panel="queue">Print queue</button><button id="profiles">Printers</button>
</nav><button aria-label="Close" id="dismiss">×</button></div>
<div id="wb-body"></div><p id="wb-note" role="status"></p>`;
document.body.append(dialog);
const body = dialog.querySelector('#wb-body');
function note(message = '') {
  dialog.querySelector('#wb-note').textContent = message;
}
function close() {
  dialog.close();
}
function open(tab) {
  if (!dialog.open) dialog.showModal();
  note();
  for (const b of dialog.querySelectorAll('[data-panel]'))
    b.setAttribute('aria-pressed', String(b.dataset.panel === tab));
  body.replaceChildren();
  const ui = { body, open, close, note, snapshot, loadLayout };
  ({ layout, queue, projects })[tab](ui);
  dialog.scrollTop = 0;
}
const initialized = initializeQueue();
window.enqueuePrint = async (job) => {
  await initialized;
  enqueue(job);
  open('queue');
};
await initialized;
document.querySelectorAll('[data-panel]').forEach((b) => {
  b.onclick = () => open(b.dataset.panel);
  b.disabled = false;
});
dialog.querySelector('#dismiss').onclick = close;
dialog.querySelector('#profiles').onclick = () => {
  close();
  document.querySelector('#workbox').focus();
  window.openPrinters();
};
const shared = () => readShared({ open, loadLayout, note });
window.addEventListener('hashchange', shared);
shared();
