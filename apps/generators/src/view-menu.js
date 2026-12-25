// A popover keeps the choices inside short phone viewports and above canvas overlays.
export function viewMenu(parent, read, choose) {
  const mount = document.createElement('div');
  mount.style.cssText = 'position:absolute;bottom:0;left:0;z-index:14';
  parent.append(mount);
  const root = mount.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    button{cursor:pointer;display:flex;align-items:center;gap:8px;color:inherit;font:500 13px system-ui;
      background:none;border:none;border-radius:7px;padding:6px 8px;width:100%}
    button:hover,button:focus-visible{background:light-dark(#ebf4f3,#344347)}
    button[aria-pressed=true]{color:light-dark(#00664d,#98e7c6);background:light-dark(#def5ec,#1b413a)}
    button[aria-pressed=true]:after{content:'✓';margin-left:auto}
    button:first-child{background:light-dark(#e3ebeeed,#132023db);color:light-dark(#32484c,#c7d7db);
      width:28px;height:28px;justify-content:center;border-radius:50%;padding:0}
    [popover]{margin:0;position:fixed;inset:auto;box-sizing:border-box;min-width:172px;padding:7px;
      border:1px solid #81969366;box-shadow:0 5px 25px #00152224;border-radius:12px;
      color:light-dark(#203637,#eaf6f5);background:light-dark(white,#20292e)}
    strong{display:block;font:600 11px system-ui;opacity:.72;padding:5px 8px}
  </style>
  <button type="button" title="View options" aria-label="View options" popovertarget="options">
    <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2 22 7.5V17L12 22 2 17V7.5ZM2 7.5 12 13 22 7.5M12 13V22"/></svg>
  </button>
  <div id="options" popover="auto"></div>`;
  const pop = root.querySelector('[popover]'),
    trigger = root.querySelector('button');
  for (const [group, names] of Object.entries({
    Projection: ['Perspective', 'Orthographic', 'Isometric'],
    Appearance: ['Shaded', 'Shaded with outlines', 'Wireframe'],
  })) {
    const title = document.createElement('strong');
    title.textContent = group;
    pop.append(title);
    for (const name of names) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.setAttribute('aria-label', name);
      button.onclick = () => {
        choose(name);
        pop.hidePopover();
        trigger.focus({ preventScroll: true });
      };
      pop.append(button);
    }
  }
  pop.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    const active = read();
    for (const b of pop.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(active.includes(b.textContent)));
    const r = trigger.getBoundingClientRect();
    pop.style.maxHeight = innerHeight - 16 + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - 192, r.left - 188)) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - 268, r.top - 84)) + 'px';
  });
  return () => mount.remove();
}
