import * as THREE from 'three'

export function lightLabel(scene: THREE.Scene) {
  // Z is up. A low key across the lettering separates the face from the cut edges.
  scene.add(new THREE.AmbientLight(0xffffff, 0.54))
  const key = new THREE.DirectionalLight(0xfffaf1, 3.2)
  key.position.set(-70, 45, 42)
  const fill = new THREE.DirectionalLight(0xe0efff, 0.64)
  fill.position.set(60, -40, 35)
  scene.add(key, fill)
  return key
}

export function shadeLabel(mesh: THREE.Mesh, override?: string) {
  // ThreeMFLoader omits vertex normals. Derive normals per face to keep small steps sharp.
  const original = mesh.material as THREE.Material & { color?: THREE.Color }
  mesh.material = new THREE.MeshStandardMaterial({
    color: override ?? original.color ?? '#c0c0c0',
    vertexColors: !override && !!mesh.geometry.getAttribute('color'),
    flatShading: true,
    roughness: 0.78,
    metalness: 0,
  })
  original.dispose()
}
