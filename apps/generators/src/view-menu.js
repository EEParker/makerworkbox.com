// Symmetric glyphs around the projected axis endpoint. Font baselines vary by platform.
export const axisPaths = {
  X: 'M-3.2 -4.1 3.2 4.1 M3.2 -4.1 -3.2 4.1',
  Y: 'M-3.4 -4.1 0 0 3.4 -4.1 M0 0V4.1',
  Z: 'M-3.2 -4.1H3.2L-3.2 4.1H3.2',
};

// Spend 10% of each end accelerating and braking. The area under the
// normalized speed curve is 0.9, so peak angular speed is at most pi rad/s.
export function turnProgress(radians, elapsedMs) {
  const ramp = 0.1;
  const duration = Math.max(165, (1000 * radians) / (Math.PI * (1 - ramp)));
  const t = Math.max(0, elapsedMs / duration);
  if (t >= 1) return 1;
  if (t < ramp) return (t * t) / (2 * ramp * (1 - ramp));
  if (t > 1 - ramp) return 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp));
  return (t - ramp / 2) / (1 - ramp);
}

// Orbit in angle space so a 180 degree turn never passes through the model.
// Snapshot values start with azimuth and tilt (radians), then target and framing.
export function quickTurn(host, get, set) {
  let frame;
  function cancel() {
    cancelAnimationFrame(frame);
    delete host.dataset.turning;
  }
  host.addEventListener('pointerdown', cancel, true);
  host.addEventListener('wheel', cancel, { passive: true, capture: true });
  function run(action) {
    cancel();
    const from = get();
    action();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = get();
    if (from.every((n, i) => Math.abs(n - to[i]) < 1e-7)) return;
    const angle = to[0] - from[0];
    const delta = to.map((n, i) => (i ? n - from[i] : Math.atan2(Math.sin(angle), Math.cos(angle))));
    const radians = Math.hypot(delta[0], delta[1]);
    const start = performance.now();
    host.dataset.turning = 'true';
    function tick(now) {
      const mix = turnProgress(radians, now - start);
      set(mix === 1 ? to : from.map((v, i) => v + mix * delta[i]));
      if (mix < 1) frame = requestAnimationFrame(tick);
      else delete host.dataset.turning;
    }
    tick(start);
  }
  return {
    run,
    cancel,
    dispose() {
      cancel();
      host.removeEventListener('pointerdown', cancel, true);
      host.removeEventListener('wheel', cancel, true);
    },
  };
}

// A popover keeps the choices inside short phone viewports and above canvas overlays.
export function viewMenu(parent, read, choose) {
  // Inherited by both the viewer and SCAD compass, including the nested menu button.
  parent.style.setProperty('--compass-button', 'light-dark(#ffffffed, #35404ee0)');
  parent.style.setProperty('--compass-disc', 'light-dark(#c6d5d966, #0c141f66)');
  parent.style.setProperty('--compass-line', 'light-dark(#526d764d, #bacbe13d)');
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
    button[popovertarget]{box-sizing:border-box;border:1px solid var(--compass-line);background:var(--compass-button);color:light-dark(#32484c,#c7d7db);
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
