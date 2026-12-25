import { mountCompass } from './compass.js';
import { quickTurn } from './view-menu.js';
import { viewStyle } from './view-style.js';
// Shared by the standalone viewers and the label app. Use the viewer's own Three instance.
const key = 'makerworkbox.ground.v1';
function enabled() {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

export function navigation(T, host, scene, camera, controls, redraw, home, initial = 'Shaded', refit) {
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
    ready = false;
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
  function choose(name) {
    if (name === 'Perspective' || name === 'Orthographic') parallel = name === 'Orthographic';
    else if (name === 'Isometric') {
      parallel = true;
      motion.run(() => turn(new T.Vector3(1, -1, 1)));
    } else style.set(name);
    update();
  }
  function update() {
    ui.update(camera.quaternion, visible);
    const height = heightAtTarget();
    const step = Math.max(0.01, (height * 16) / Math.max(host.clientHeight, 1));
    const unit = 10 ** Math.floor(Math.log10(step));
    grid.material.uniforms.stepMM.value = unit * (step <= 2 * unit ? 2 : step <= 5 * unit ? 5 : 10);
    grid.visible = ready && visible && camera.position.z > target.z;
    redraw(activeCamera());
  }
  function showGrid(on) {
    visible = on;
    update();
  }
  const stored = (e) => {
    if (e.key === key || e.key === null) showGrid(enabled());
  };
  window.addEventListener('storage', stored);
  const sync = (e) => showGrid(e.detail);
  window.addEventListener('workboxgrid', sync);
  function toggleGrid() {
    try {
      localStorage.setItem(key, visible ? 'off' : 'on');
    } catch {}
    window.dispatchEvent(new CustomEvent('workboxgrid', { detail: !visible }));
  }
  const ui = mountCompass(host, T.Vector3, {
    choices,
    choose,
    grid: toggleGrid,
    home: () => {
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      motion.run(home);
      controls.enableDamping = damping;
    },
    flip: () =>
      motion.run(() => {
        const offset = camera.position.clone().sub(target);
        // At the poles preserve screen up. Else orbit to the far side at the same elevation.
        if (Math.hypot(offset.x, offset.y) < offset.length() * 0.08) offset.z *= -1;
        else {
          offset.x *= -1;
          offset.y *= -1;
        }
        turn(offset);
      }),
    snap(i, sign, axis) {
      motion.run(() => {
        turn(i === 2 ? new T.Vector3(0, -0.00001, sign) : axis);
        refit?.();
      });
    },
    rotate(dx, dy) {
      const offset = camera.position.clone().sub(target);
      const azimuth = Math.atan2(offset.y, offset.x) - dx * 0.018;
      const polar = Math.max(
        0.00001,
        Math.min(Math.PI - 0.00001, controls.getPolarAngle() - dy * 0.018),
      );
      turn(
        new T.Vector3(
          Math.cos(azimuth) * Math.sin(polar),
          Math.sin(azimuth) * Math.sin(polar),
          Math.cos(polar),
        ),
      );
    },
  });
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
      ui.dispose();
      style.dispose();
      resize.disconnect();
      controls.removeEventListener('change', update);
      window.removeEventListener('storage', stored);
      window.removeEventListener('workboxgrid', sync);
      scene.remove(grid);
      grid.geometry.dispose();
      grid.material.dispose();
    },
  };
}
