// Presentation only. Keep the original geometry and material colors for exports.
export function viewStyle(T, scene, initial) {
  let style = initial;
  const outlines = new Map();
  const ink = new T.LineBasicMaterial({ color: 0x114b52, transparent: true, opacity: 0.54 });
  function clear(mesh) {
    const entry = outlines.get(mesh);
    mesh.remove(entry.group);
    if (entry.owned) entry.geometry.dispose();
    outlines.delete(mesh);
  }
  function refresh() {
    for (const mesh of outlines.keys()) {
      let root = mesh;
      while (root.parent) root = root.parent;
      if (root !== scene || style !== 'Shaded with outlines') clear(mesh);
    }
    scene.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.ground) return;
      for (const mat of [mesh.material].flat()) mat.wireframe = style === 'Wireframe';
      if (style !== 'Shaded with outlines' || outlines.has(mesh)) return;
      const geometry = mesh.userData.outline ?? new T.EdgesGeometry(mesh.geometry, 28);
      const group = new T.Group();
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
        const lines = new T.LineSegments(geometry, ink);
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(i, lines.matrix);
          lines.matrixAutoUpdate = false;
        }
        group.add(lines);
      }
      outlines.set(mesh, { geometry, group, owned: !mesh.userData.outline });
      mesh.add(group);
    });
  }
  return {
    get value() {
      return style;
    },
    set(value) {
      style = value;
      refresh();
    },
    refresh,
    dispose() {
      for (const mesh of outlines.keys()) clear(mesh);
      ink.dispose();
    },
  };
}
