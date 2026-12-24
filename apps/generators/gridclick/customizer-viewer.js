import * as THREE from 'three';
import { OrbitControls } from '../bins/lib/OrbitControls.js';
import { STLLoader } from '../bins/lib/STLLoader.js';

export class CustomizerViewer {
  constructor(element) {
    this.element = element;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 8000);
    this.camera.up.set(0, 0, 1);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Drag to rotate. Scroll to zoom. Right-drag to pan.',
    );
    this.renderer.domElement.setAttribute('role', 'img');
    this.element.append(this.renderer.domElement);
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'model-tooltip';
    this.tooltip.hidden = true;
    this.element.append(this.tooltip);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.segmentBounds = new Map();
    this.renderer.domElement.addEventListener('pointermove', (event) =>
      this.describeSegment(event),
    );
    this.renderer.domElement.addEventListener('pointerleave', () => {
      this.tooltip.hidden = true;
    });
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.draw());
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.scene.add(new THREE.HemisphereLight(0xf2f8ff, 0x506677, 2.3));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    keyLight.position.set(-200, -330, 600);
    this.scene.add(keyLight);

    this.materials = {
      body: new THREE.MeshStandardMaterial({ color: '#338a91', roughness: 0.85 }),
      peel: new THREE.MeshStandardMaterial({ color: '#e69030', roughness: 0.85 }),
    };
    this.loader = new STLLoader();
    new MutationObserver(() => {
      if (this.grid) {
        this.setGrid();
        this.draw();
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.geometries = [];
    this.bounds = new THREE.Box3(new THREE.Vector3(-210, -126, 0), new THREE.Vector3(210, 126, 8));
    this.setGrid();
    this.resize();
    this.setView('angle');
    new ResizeObserver(() => this.resize()).observe(element);
  }

  draw() {
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = this.element.clientWidth;
    const height = this.element.clientHeight;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  setGrid() {
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.dispose();
    }
    const size = this.bounds.getSize(new THREE.Vector3());
    const steps = Math.max(8, Math.ceil(Math.max(size.x, size.y) / 42) + 4);
    const center = this.bounds.getCenter(new THREE.Vector3());
    const dark = document.documentElement.dataset.theme === 'dark';
    this.grid = new THREE.GridHelper(steps * 42, steps, dark ? 0x54736e : 0x9fb8b4, dark ? 0x354447 : 0xcddfdb);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.set(center.x, center.y, this.bounds.min.z - 0.3);
    this.scene.add(this.grid);
  }

  setView(view) {
    this.view = view;
    const size = this.bounds.getSize(new THREE.Vector3());
    const center = this.bounds.getCenter(new THREE.Vector3());
    const distance = Math.max(size.x / Math.max(this.camera.aspect, 0.3), size.y, size.z, 42) * 1.8;
    this.controls.target.copy(center);
    const offset =
      view === 'top'
        ? new THREE.Vector3(0, -0.01, distance)
        : new THREE.Vector3(distance * 0.25, -distance * 0.62, distance * 0.77);
    this.camera.position.copy(center).add(offset);
    this.controls.update();
    this.draw();
  }

  describeSegment(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    let nearest = Infinity;
    let description;
    for (const [index, bounds] of this.segmentBounds) {
      const hit = this.raycaster.ray.intersectBox(bounds, new THREE.Vector3());
      if (!hit) continue;
      const distance = this.raycaster.ray.origin.distanceToSquared(hit);
      if (distance < nearest) {
        nearest = distance;
        description = this.segmentDescriptions.get(index);
      }
    }
    this.tooltip.hidden = !description;
    if (description) this.tooltip.textContent = description;
  }

  async show(models, segments, signal) {
    const results = await Promise.allSettled(
      models.map(async (model) => {
        const geometry = this.loader.parse(model.bytes.buffer);
        geometry.computeVertexNormals();
        return { model, geometry };
      }),
    );
    const loaded = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const failed = results.find((result) => result.status === 'rejected');
    if (failed || signal.aborted) {
      for (const { geometry } of loaded) geometry.dispose();
      throw signal.reason || failed.reason;
    }
    this.group.clear();
    this.tooltip.hidden = true;
    this.segmentBounds.clear();
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries = loaded.map((item) => item.geometry);
    for (const { model, geometry } of loaded) {
      const bounds = this.segmentBounds.get(model.segment) || new THREE.Box3();
      this.segmentBounds.set(model.segment, bounds);
      for (const z of model.zOffsets) {
        const mesh = new THREE.Mesh(geometry, this.materials[model.material]);
        mesh.position.z = z;
        this.group.add(mesh);
        bounds.union(new THREE.Box3().setFromObject(mesh));
      }
    }
    this.segmentDescriptions = new Map(
      segments.flatMap(({ index, cells }) => {
        const bounds = this.segmentBounds.get(index);
        if (!bounds) return [];
        const dimensions = bounds
          .getSize(new THREE.Vector3())
          .toArray()
          .map((value) => Number(value.toFixed(2)));
        return [
          [
            index,
            `Segment ${index + 1} · ${cells.join(' × ')} cells · ${dimensions.join(' × ')} mm`,
          ],
        ];
      }),
    );
    this.bounds.setFromObject(this.group);
    this.setGrid();
    this.setView(this.view);
    this.element.dataset.modelCount = String(this.group.children.length);
    return [...this.segmentDescriptions.values()];
  }
}
