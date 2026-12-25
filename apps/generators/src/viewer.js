import * as T from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { STLLoader } from './lib/STLLoader.js';

export function viewer(host, elevation = 0.93) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  host.append(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minZoom = 0.35;
  controls.maxZoom = 12;
  const light = new T.DirectionalLight(0xfff8ea, 2.3);
  light.position.set(-2, -3, 6);
  const fill = new T.DirectionalLight(0xc4ebff, 1.45);
  fill.position.set(4, 2, 3);
  scene.add(light, fill, new T.HemisphereLight(0xf3ffff, 0xa7c2c7, 1.5));
  const material = new T.MeshStandardMaterial({
    color: 0x338a91,
    roughness: 0.66,
    side: T.DoubleSide,
  });
  let insert,
    mesh,
    edges,
    mode = 'iso';
  const contents = new T.Group();
  scene.add(contents);
  function clearContents() {
    for (const child of contents.children) {
      child.geometry.dispose();
      child.material.dispose();
    }
    contents.clear();
  }
  const draw = () => renderer.render(scene, camera);
  function fit() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || !mesh) return;
    renderer.setSize(w, h);
    camera.updateMatrixWorld();
    const box = mesh.geometry.boundingBox.clone().applyMatrix4(camera.matrixWorldInverse);
    const size = box.getSize(new T.Vector3());
    const scale = Math.max(size.x / (w * 0.82), size.y / (h - Math.min(140, h * 0.42)));
    Object.assign(camera, {
      left: (-w * scale) / 2,
      right: (w * scale) / 2,
      top: (h * scale) / 2,
      bottom: (-h * scale) / 2,
    });
    camera.updateProjectionMatrix();
    draw();
  }
  function view(next) {
    mode = next;
    camera.position
      .set(...{ iso: [0.65, -1, elevation], top: [0, -0.0001, 1], front: [0, -1, 0] }[mode])
      .normalize()
      .multiplyScalar(1100);
    controls.target.set(0, 0, 0);
    camera.zoom = 1;
    controls.update();
    fit();
  }
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => {
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  });
  new ResizeObserver(fit).observe(host);
  const stroke = new T.LineBasicMaterial({ color: 0x114b52, transparent: true, opacity: 0.34 });
  return {
    view,
    interiors(items) {
      clearContents();
      for (const { bytes, x, y, z, color } of items) {
        const geometry = new STLLoader().parse(bytes.buffer);
        geometry.computeBoundingBox();
        const c = geometry.boundingBox.getCenter(new T.Vector3());
        geometry.translate(x - c.x, y - c.y, z - geometry.boundingBox.min.z);
        contents.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: 0.7 })));
      }
      draw();
    },
    update(bytes, palette, sheet) {
      clearContents();
      const geometry = new STLLoader().parse(bytes.buffer);
      geometry.computeBoundingBox();
      const centerZ = geometry.boundingBox.getCenter(new T.Vector3()).z;
      material.color.set(palette?.body ?? 0x338a91);
      material.onBeforeCompile = (shader) => {
        if (!palette?.accent) return;
        shader.uniforms.topColor = { value: new T.Color(palette.accent) };
        shader.uniforms.cut = { value: palette.cut - centerZ };
        shader.vertexShader =
          'varying float heightZ;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nheightZ = position.z;',
          );
        shader.fragmentShader =
          'varying float heightZ; uniform float cut; uniform vec3 topColor;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\nif(heightZ > cut) diffuseColor.rgb = topColor;',
          );
      };
      material.customProgramCacheKey = () => JSON.stringify(palette);
      material.needsUpdate = true;
      if (insert) {
        scene.remove(insert);
        insert.geometry.dispose();
        insert.material.dispose();
        insert = undefined;
      }
      if (sheet) {
        insert = new T.Mesh(
          new T.BoxGeometry(sheet.x, sheet.y, sheet.thickness),
          new T.MeshStandardMaterial({
            color: 0xb4e8fa,
            transparent: true,
            opacity: 0.28,
            roughness: 0.15,
            depthWrite: false,
          }),
        );
        insert.position.set(...sheet.position).sub(geometry.boundingBox.getCenter(new T.Vector3()));
        insert.rotation.x = sheet.angle;
        scene.add(insert);
      }
      contents.position.copy(geometry.boundingBox.getCenter(new T.Vector3())).negate();
      geometry.center();
      if (mesh) {
        scene.remove(mesh, edges);
        mesh.geometry.dispose();
        edges.geometry.dispose();
      }
      mesh = new T.Mesh(geometry, material);
      edges = new T.LineSegments(new T.EdgesGeometry(geometry, 28), stroke);
      scene.add(mesh, edges);
      view(mode);
    },
  };
}
