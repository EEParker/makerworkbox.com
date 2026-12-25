import { navigation } from './navigation.js';
import * as T from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { STLLoader } from './lib/STLLoader.js';

// Use the actual filament meshes for nonplanar color layouts. Keep the
// unsplit STL for measurements, outlines, and single-material downloads.
function previewGeometry(bytes, preview, palette) {
  if (!preview) return new STLLoader().parse(bytes.buffer);
  const geometry = new T.BufferGeometry();
  const [body, accent] = preview;
  const positions = new Float32Array(body.length + accent.length);
  positions.set(body);
  positions.set(accent, body.length);
  const colors = new Float32Array(positions.length);
  const fill = new T.Color(palette.body),
    rim = new T.Color(palette.accent);
  for (let i = 0; i < positions.length; i += 3) (i < body.length ? fill : rim).toArray(colors, i);
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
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
  let layoutBox;
  const contents = new T.Group();
  scene.add(contents);
  function clearContents() {
    for (const child of contents.children) {
      child.dispose?.();
      child.geometry.dispose();
      child.material.dispose();
    }
    contents.clear();
  }
  const draw = (eye) => renderer.render(scene, eye);
  function fit() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || (!mesh && !layoutBox)) return;
    renderer.setSize(w, h);
    camera.updateMatrixWorld();
    const box = (layoutBox ?? mesh.geometry.boundingBox).clone().applyMatrix4(camera.matrixWorldInverse);
    const size = box.getSize(new T.Vector3());
    const scale = layoutBox
      ? Math.max(size.x / (w * 0.9), size.y / (h * 0.88))
      : Math.max(size.x / (w * 0.82), size.y / (h - Math.min(140, h * 0.42)));
    Object.assign(camera, {
      left: (-w * scale) / 2,
      right: (w * scale) / 2,
      top: (h * scale) / 2,
      bottom: (-h * scale) / 2,
    });
    camera.updateProjectionMatrix();
    compass.update();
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
  const presets = (host.closest('dialog') ?? host.parentElement).querySelectorAll('[data-view]');
  const compass = navigation(T, host, scene, camera, controls, draw, () => {
    view('iso');
    presets.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === 'iso')));
  }, 'Shaded with outlines');
  controls.addEventListener('start', () => {
    presets.forEach((b) => b.setAttribute('aria-pressed', 'false'));
  });
  const observer = new ResizeObserver(fit);
  observer.observe(host);

  return {
    view,
    dispose() {
      observer.disconnect();
      compass.dispose();
      controls.dispose();
      clearContents();
      mesh?.geometry.dispose();
      edges?.dispose();
      insert?.geometry.dispose();
      insert?.material.dispose();
      material.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
    layout(items, width, depth, height) {
      renderer.toneMapping = T.NeutralToneMapping;
      const corner = new T.Vector3(width / 2, depth / 2, height / 2);
      layoutBox = new T.Box3(corner.clone().negate(), corner);
      compass.floor(-height / 2, Math.max(width, depth));
      this.interiors(items);
      const outline = new T.BufferGeometry().setFromPoints(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) => new T.Vector3((x * width) / 2, (y * depth) / 2, -height / 2)),
      );
      contents.add(new T.LineLoop(outline, new T.LineBasicMaterial({ color: 0x54968a })));
      view(mode);
    },
    interiors(items) {
      clearContents();
      const groups = new Map();
      for (const item of items) {
        if (!groups.has(item.bytes)) groups.set(item.bytes, []);
        groups.get(item.bytes).push(item);
      }
      for (const group of groups.values()) {
        const { bytes, preview, palette, color } = group[0];
        const geometry = previewGeometry(bytes, preview, palette);
        geometry.computeBoundingBox();
        const c = geometry.boundingBox.getCenter(new T.Vector3());
        const material = new T.MeshStandardMaterial({
          color: preview ? 0xffffff : color,
          vertexColors: !!preview,
          roughness: 0.7,
        });
        // Shade recesses in the top view, where parallel horizontal faces otherwise look identical.
        material.onBeforeCompile = (shader) => {
          shader.uniforms.surfaceZ = { value: geometry.boundingBox.max.z };
          shader.vertexShader =
            'uniform float surfaceZ; varying float depthShade;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\ndepthShade=1.0-0.52*smoothstep(0.0,18.0,surfaceZ-position.z);',
            );
          shader.fragmentShader =
            'varying float depthShade;\n' +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              '#include <color_fragment>\ndiffuseColor.rgb *= depthShade;',
            );
        };
        const batch = new T.InstancedMesh(geometry, material, group.length);
        const matrix = new T.Matrix4();
        const offset = new T.Matrix4().makeTranslation(-c.x, -c.y, -geometry.boundingBox.min.z);
        group.forEach(({ x, y, z, angle = 0 }, i) => {
          batch.setMatrixAt(i, matrix.makeRotationZ(angle).setPosition(x, y, z).multiply(offset));
        });
        contents.add(batch);
      }
      compass.refresh();
      compass.update();
    },
    update(bytes, palette, sheet, preview) {
      layoutBox = undefined;
      clearContents();
      const geometry = previewGeometry(bytes, preview, palette);
      geometry.computeBoundingBox();
      const centerZ = geometry.boundingBox.getCenter(new T.Vector3()).z;
      material.vertexColors = !!preview;
      material.color.set(preview ? 0xffffff : (palette?.body ?? 0x338a91));
      material.onBeforeCompile = (shader) => {
        if (!palette?.accent || preview) return;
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
        scene.remove(mesh);
        mesh.geometry.dispose();
        edges.dispose();
      }
      mesh = new T.Mesh(geometry, material);
      const original = preview ? new STLLoader().parse(bytes.buffer).center() : geometry;
      edges = new T.EdgesGeometry(original, 28);
      mesh.userData.outline = edges;
      if (preview) original.dispose();
      scene.add(mesh);
      compass.floor(geometry.boundingBox.min.z, geometry.boundingBox.getSize(new T.Vector3()).length());
      view(mode);
    },
  };
}
