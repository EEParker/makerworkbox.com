import { axisPaths, viewMenu } from './view-menu.js';
const axes = [
  ['X', '#d14b4b', 'Right', 'Left'],
  ['Y', '#359950', 'Back', 'Front'],
  ['Z', '#4976db', 'Top', 'Bottom'],
];

export function mountCompass(host, Vector3, actions) {
  let drag;
  const directions = [];
  const panel = document.createElement('div');
  panel.className = 'view-compass';
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  panel.style.cssText = 'position:absolute;top:7px;right:7px;z-index:2;cursor:default';
  host.append(panel);
  // Isolate the tiny view controls from tool-specific form styles.
  const root = panel.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{color:light-dark(#32484c,#eef3fb)}
    section{width:106px;height:108px;position:relative;touch-action:none;user-select:none}
    button{position:absolute;display:grid;place-items:center;background:var(--compass-button);border:none;box-sizing:border-box;
      border-radius:50%;width:27px;height:27px;padding:0;color:inherit;cursor:pointer;z-index:12}
    button:hover,button:focus-visible{outline:2px solid currentColor;outline-offset:1px}
    button svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
    section>button{border:1px solid var(--compass-line)}
    .flip{right:0}.grid{right:0;bottom:0}.grid[aria-pressed=true]{color:light-dark(#066851,#83e1bc)}
    .orbit{position:absolute;inset:12px 11px;z-index:0;background:var(--compass-disc);box-shadow:inset 0 0 0 1px var(--compass-line);border-radius:50%;cursor:grab}
    .orbit:active{cursor:grabbing}
    .orbit button{width:23px;height:23px;transform:translate(-50%,-50%);background:transparent}
    .orbit .hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;
      width:6px;height:6px;border-radius:50%;background:#9cabb6;box-shadow:0 0 0 1px #1a344966;z-index:1}
    .orbit svg{display:block;width:14px;height:14px;stroke:white;stroke-width:1.9;pointer-events:none}
    .orbit span{display:grid;place-items:center;width:21px;height:21px;border-radius:50%;
      background:var(--axis);color:white;font:bold 12px system-ui}
    .orbit .negative{width:11px;height:11px;background:light-dark(#f5fafa,#172327);border:2px solid var(--axis)}
    i{position:absolute;height:2px;background:var(--axis);left:50%;top:calc(50% - 1px);transform-origin:left;pointer-events:none}
    @media(max-width:540px),(max-height:440px){section{transform:scale(.84);transform-origin:top right}}
  </style><section aria-label="3D view controls">
    <button type="button" class="home" aria-label="Default view" title="Default view"><svg viewBox="0 0 24 24"><path d="M3 10 12 3 21 10V21H15V14H9V21H3Z" fill="currentColor"/></svg></button>
    <button type="button" class="flip" aria-label="Look from the other side" title="Look from the other side"><svg viewBox="0 0 24 24"><path d="M19 18V10a7 7 0 1 0-14 0v6M15 14l4 4 4-4"/></svg></button>
    <button type="button" class="grid" aria-label="Ground grid" title="Ground grid"><svg viewBox="0 0 24 24"><path d="M3 3h18v18H3ZM3 9h18M3 15h18M9 3v18M15 3v18"/></svg></button>
    <div class="orbit" title="Drag to orbit"><div class="hub"></div></div></section>`;
  const orbit = root.querySelector('.orbit');
  const gridButton = root.querySelector('.grid');

  axes.forEach(([letter, color, plus, minus], i) => {
    for (const sign of [1, -1]) {
      const line = document.createElement('i'),
        button = document.createElement('button');
      line.style.setProperty('--axis', color);
      if (sign < 0) line.style.opacity = '.58';
      button.type = 'button';
      button.title = (sign > 0 ? plus : minus) + ' view';
      button.setAttribute('aria-label', button.title);
      button.style.setProperty('--axis', color);
      button.innerHTML =
        sign > 0
          ? `<span><svg viewBox="-7 -7 14 14" aria-hidden="true"><path d="${axisPaths[letter]}"/></svg></span>`
          : '<span class="negative"></span>';
      const axis = new Vector3().setComponent(i, sign);
      button.onclick = (e) => {
        if (!e.detail || !drag?.moved) actions.snap(i, sign, axis);
      };
      orbit.append(line, button);
      directions.push({ line, button, axis });
    }
  });

  orbit.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    e.target.setPointerCapture(e.pointerId);
  };
  orbit.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    actions.rotate(dx, dy);
  };
  orbit.onlostpointercapture = () => {
    if (drag) drag.id = null;
  };

  root.querySelector('.home').onclick = actions.home;
  root.querySelector('.flip').onclick = actions.flip;
  gridButton.onclick = actions.grid;
  const removeMenu = viewMenu(root.querySelector('section'), actions.choices, actions.choose);
  return {
    update(quaternion, grid) {
      gridButton.setAttribute('aria-pressed', String(grid));
      const inverse = quaternion.clone().invert();
      for (const { line, button, axis } of directions) {
        const { x, y, z } = axis.clone().applyQuaternion(inverse);
        button.style.left = 42 + 30 * x + 'px';
        button.style.top = 42 - 30 * y + 'px';
        button.style.zIndex = String(7 + Math.round(z * 5));
        line.style.width = 30 * Math.hypot(x, y) + 'px';
        line.style.transform = 'rotate(' + Math.atan2(-y, x) + 'rad)';
      }
    },
    dispose() {
      removeMenu();
      panel.remove();
    },
  };
}
