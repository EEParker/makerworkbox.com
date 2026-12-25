import { navigation } from './navigation.js';

// All generator previews share the same canvas, Z-up controls, projection and teardown.
// Pass the viewer's Three modules so the label bundle never imports a second copy.
export function mountViewport(
  T,
  OrbitControls,
  host,
  scene,
  camera,
  renderer,
  home,
  initial = 'Shaded',
  refit,
) {
  camera.up.set(0, 0, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    '3D preview. Drag to orbit, scroll or pinch to zoom, right-drag to pan.',
  );
  host.append(canvas);
  const controls = new OrbitControls(camera, canvas);
  const compass = navigation(
    T,
    host,
    scene,
    camera,
    controls,
    (eye) => renderer.render(scene, eye),
    () => (home ? home() : controls.reset()),
    initial,
    refit,
  );
  return {
    controls,
    compass,
    render() {
      renderer.render(scene, compass.activeCamera());
    },
    dispose() {
      compass.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
