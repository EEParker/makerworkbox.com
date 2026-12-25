import { mountCompass } from '../generators/src/compass.js';
import { quickTurn } from '../generators/src/view-menu.js';

// The editor owns its scene, picking and transform handles. Only map camera and display actions here.
export function cadViewport(host, viewport, Vector3, store, changeSettings) {
  const orbit = viewport.orbit;
  const rad = Math.PI / 180;
  const motion = quickTurn(
    host,
    () => [
      orbit.rotation.z * rad,
      orbit.rotation.x * rad,
      orbit.rotation.y,
      ...orbit.target.toArray(),
      orbit.distance,
    ],
    ([z, x, y, a, b, c, d]) => {
      orbit.rotation.set(x / rad, y, z / rad);
      orbit.target.set(a, b, c);
      orbit.distance = d;
      viewport.redraw();
    },
  );
  const settings = () => store.getState().settings;
  const ui = mountCompass(host, Vector3, {
    home: () => motion.run(() => viewport.home()),
    flip: () => motion.run(() => viewport.turnAround()),
    snap: (i, sign) =>
      motion.run(() =>
        viewport.look((sign > 0 ? ['right', 'back', 'top'] : ['left', 'front', 'bottom'])[i]),
      ),
    rotate: (dx, dy) => viewport.turn((dx * 0.018) / (0.4 * rad), (dy * 0.018) / (0.4 * rad)),
    grid: () => changeSettings({ grid: !settings().grid }),
    choices() {
      const { orthographic, edges, wireframe } = settings();
      const iso =
        Math.abs(orbit.rotation.x - 54.735610317) < 0.00001 && Math.abs(orbit.rotation.z - 45) < 0.00001;
      return [
        orthographic ? (iso ? 'Isometric' : 'Orthographic') : 'Perspective',
        wireframe ? 'Wireframe' : edges ? 'Shaded with outlines' : 'Shaded',
      ];
    },
    choose(name) {
      if (name === 'Isometric') {
        changeSettings({ orthographic: true });
        motion.run(() => {
          orbit.rotation.set(54.735610317, 0, 45);
          viewport.redraw();
        });
      } else if (name === 'Perspective' || name === 'Orthographic')
        changeSettings({ orthographic: name === 'Orthographic' });
      else changeSettings({ wireframe: name === 'Wireframe', edges: name === 'Shaded with outlines' });
    },
  });
  const update = () => ui.update(orbit.quaternion, settings().grid);
  viewport.onFrame.add(update);
  update();
  return () => {
    viewport.onFrame.delete(update);
    ui.dispose();
    motion.dispose();
  };
}
