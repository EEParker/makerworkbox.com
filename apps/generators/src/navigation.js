import { axisPaths, quickTurn, viewMenu } from './view-menu.js';
import { viewStyle } from './view-style.js';
// Shared by the standalone viewers and the label app. Use the viewer's own Three instance.
const key = 'makerworkbox.ground.v1';
const axes = [
  ['X', '#d14b4b', 'Right', 'Left'],
  ['Y', '#359950', 'Back', 'Front'],
  ['Z', '#4976db', 'Top', 'Bottom'],
];

function enabled() {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

export function navigation(T, host, scene, camera, controls, redraw, home, initial = 'Shaded') {
  const panel = document.createElement('div');
  panel.className = 'view-compass';
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  panel.style.cssText =
    'position:absolute;top:var(--compass-top,6px);right:6px;z-index:2;cursor:default';
  host.append(panel);
  // Isolate the tiny view controls from tool-specific form styles.
  const root = panel.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{color:light-dark(#32484c,#c7d7db);--disc:light-dark(#e3ebeecc,#132023c9)}
    section{width:106px;height:108px;position:relative;touch-action:none;user-select:none}
    button{position:absolute;display:grid;place-items:center;background:var(--disc);border:none;
      border-radius:50%;width:27px;height:27px;padding:0;color:inherit;cursor:pointer;z-index:12}
    button:hover,button:focus-visible{outline:2px solid currentColor;outline-offset:1px}
    button svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
    .flip{right:0}.grid{right:0;bottom:0}.grid[aria-pressed=true]{color:light-dark(#066851,#83e1bc)}
    .orbit{position:absolute;inset:12px 11px;background:var(--disc);border-radius:50%;cursor:grab}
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
    <button type="button" class="home" aria-label="Default view" title="Default view"><svg viewBox="0 0 24 24"><path d="M3 10 12 3 21 10V21H15V14H9V21H3Z"/></svg></button>
    <button type="button" class="flip" aria-label="Look from the other side" title="Look from the other side"><svg viewBox="0 0 24 24"><path d="M15 3 20 8 15 13M20 8H10a6 6 0 0 0 0 12h4"/></svg></button>
    <button type="button" class="grid" aria-label="Ground grid" title="Ground grid"><svg viewBox="0 0 24 24"><path d="M3 3h18v18H3ZM3 9h18M3 15h18M9 3v18M15 3v18"/></svg></button>
    <div class="orbit" title="Drag to orbit"><div class="hub"></div></div></section>`;
  const orbit = root.querySelector('.orbit');
  const gridButton = root.querySelector('.grid');
  const grid = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { stepMM: { value: 10 } },
      vertexShader: `varying vec2 xy; void main(){
      vec4 p=modelMatrix*vec4(position,1.); xy=p.xy;
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,
      fragmentShader: `varying vec2 xy; uniform float stepMM;
      float lines(vec2 p){
        vec2 w=max(fwidth(p),vec2(.00001));
        vec2 d=abs(fract(p+.5)-.5)/w;
        return (1.-smoothstep(.1,1.,min(d.x,d.y)))*(1.-smoothstep(.15,.5,max(w.x,w.y)));
      }
      void main(){
        vec2 p=xy/stepMM;
        gl_FragColor=vec4(.42,.55,.57,.14*lines(p)+.15*lines(p/5.));
      }`,
    }),
  );
  grid.userData.ground = true;
  grid.renderOrder = -10;
  grid.visible = false;
  scene.add(grid);
  let visible = enabled(),
    ready = false,
    drag;
  const directions = [];
  const target = controls.target;
  const motion = quickTurn(
    host,
    () => {
      const offset = camera.position.clone().sub(target);
      return [
        Math.atan2(offset.y, offset.x),
        controls.getPolarAngle(),
        offset.length(),
        ...target.toArray(),
        camera.zoom,
      ];
    },
    ([azimuth, polar, r, x, y, z, zoom]) => {
      target.set(x, y, z);
      camera.position
        .set(Math.cos(azimuth) * Math.sin(polar), Math.sin(azimuth) * Math.sin(polar), Math.cos(polar))
        .multiplyScalar(r)
        .add(target);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      controls.update();
    },
  );
  function turn(direction) {
    const distance = camera.position.distanceTo(target);
    if (!distance) return;
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    camera.position.copy(direction).normalize().multiplyScalar(distance).add(target);
    controls.update();
    controls.enableDamping = damping;
    controls.dispatchEvent({ type: 'start' });
  }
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
      button.innerHTML = sign > 0
        ? `<span><svg viewBox="-7 -7 14 14" aria-hidden="true"><path d="${axisPaths[letter]}"/></svg></span>`
        : '<span class="negative"></span>';
      const axis = new T.Vector3().setComponent(i, sign);
      button.onclick = (e) => {
        if (!e.detail || !drag?.moved)
          motion.run(() => turn(i === 2 ? new T.Vector3(0, -0.00001, sign) : axis));
      };
      orbit.append(line, button);
      directions.push({ line, button, axis });
    }
  });
  const style = viewStyle(T, scene, initial);
  let parallel = !!camera.isOrthographicCamera;
  const alternate = parallel
    ? new T.PerspectiveCamera(34, 1, 0.01, 100000)
    : new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100000);
  function heightAtTarget() {
    return camera.isOrthographicCamera
      ? (camera.top - camera.bottom) / camera.zoom
      : (2 * camera.position.distanceTo(target) * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
  }
  // OrbitControls keeps its native camera and zoom. Match the other projection at the orbit target.
  function activeCamera() {
    if (parallel === !!camera.isOrthographicCamera) return camera;
    const h = Math.max(0.01, heightAtTarget());
    const aspect = camera.isPerspectiveCamera
      ? camera.aspect
      : (camera.right - camera.left) / (camera.top - camera.bottom);
    if (parallel)
      Object.assign(alternate, {
        left: (-h * aspect) / 2,
        right: (h * aspect) / 2,
        top: h / 2,
        bottom: -h / 2,
      });
    else alternate.aspect = aspect;
    const distance = parallel ? 5000 : h / (2 * Math.tan((alternate.fov * Math.PI) / 360));
    alternate.quaternion.copy(camera.quaternion);
    alternate.position.set(0, 0, distance).applyQuaternion(camera.quaternion).add(target);
    alternate.updateProjectionMatrix();
    alternate.updateMatrixWorld();
    return alternate;
  }
  function choices() {
    const dir = camera.position.clone().sub(target).normalize();
    const iso = dir.distanceTo(new T.Vector3(1, -1, 1).normalize()) < 0.00001;
    return [parallel ? (iso ? 'Isometric' : 'Orthographic') : 'Perspective', style.value];
  }
  const removeMenu = viewMenu(root.querySelector('section'), choices, (name) => {
    if (name === 'Perspective' || name === 'Orthographic') parallel = name === 'Orthographic';
    else if (name === 'Isometric') {
      parallel = true;
      motion.run(() => turn(new T.Vector3(1, -1, 1)));
    } else style.set(name);
    update();
  });
  function update() {
    const inverse = camera.quaternion.clone().invert();
    for (const { line, button, axis } of directions) {
      const { x, y, z } = axis.clone().applyQuaternion(inverse);
      button.style.left = 42 + 30 * x + 'px';
      button.style.top = 42 - 30 * y + 'px';
      button.style.zIndex = String(7 + Math.round(z * 5));
      line.style.width = 30 * Math.hypot(x, y) + 'px';
      line.style.transform = 'rotate(' + Math.atan2(-y, x) + 'rad)';
    }
    const height = heightAtTarget();
    const step = Math.max(0.01, (height * 16) / Math.max(host.clientHeight, 1));
    const unit = 10 ** Math.floor(Math.log10(step));
    grid.material.uniforms.stepMM.value = unit * (step <= 2 * unit ? 2 : step <= 5 * unit ? 5 : 10);
    grid.visible = ready && visible && camera.position.z > target.z;
    redraw(activeCamera());
  }
  function showGrid(on) {
    visible = on;
    gridButton.setAttribute('aria-pressed', String(on));
    update();
  }
  const stored = (e) => {
    if (e.key === key || e.key === null) showGrid(enabled());
  };
  window.addEventListener('storage', stored);
  const sync = (e) => showGrid(e.detail);
  window.addEventListener('workboxgrid', sync);
  gridButton.onclick = () => {
    try {
      localStorage.setItem(key, visible ? 'off' : 'on');
    } catch {}
    window.dispatchEvent(new CustomEvent('workboxgrid', { detail: !visible }));
  };
  root.querySelector('.home').onclick = () => {
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    motion.run(home);
    controls.enableDamping = damping;
  };
  root.querySelector('.flip').onclick = () =>
    motion.run(() => {
      const offset = camera.position.clone().sub(target);
      // At the poles preserve screen up. Else orbit to the far side at the same elevation.
      if (Math.hypot(offset.x, offset.y) < offset.length() * 0.08) offset.z *= -1;
      else {
        offset.x *= -1;
        offset.y *= -1;
      }
      turn(offset);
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
    const offset = camera.position.clone().sub(target);
    const azimuth = Math.atan2(offset.y, offset.x) - dx * 0.018;
    const polar = Math.max(0.00001, Math.min(Math.PI - 0.00001, controls.getPolarAngle() - dy * 0.018));
    turn(
      new T.Vector3(
        Math.cos(azimuth) * Math.sin(polar),
        Math.sin(azimuth) * Math.sin(polar),
        Math.cos(polar),
      ),
    );
  };
  orbit.onlostpointercapture = () => {
    if (drag) drag.id = null;
  };
  controls.addEventListener('change', update);
  const resize = new ResizeObserver(update);
  resize.observe(host);
  showGrid(visible);
  return {
    update,
    activeCamera,
    refresh: style.refresh,
    floor(z, span, x = 0, y = 0) {
      motion.cancel();
      grid.position.set(x, y, z - 0.03);
      grid.scale.setScalar(Math.max(200, span * 6));
      style.refresh();
      ready = true;
      update();
    },
    dispose() {
      motion.dispose();
      removeMenu();
      style.dispose();
      resize.disconnect();
      controls.removeEventListener('change', update);
      window.removeEventListener('storage', stored);
      window.removeEventListener('workboxgrid', sync);
      scene.remove(grid);
      grid.geometry.dispose();
      grid.material.dispose();
      panel.remove();
    },
  };
}
