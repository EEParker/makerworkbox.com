import { generate } from '../api'
import { useEffect, useRef, useState } from 'react'
import { lightLabel, shadeLabel } from './lighting'
import * as THREE from 'three'
import { navigation } from '../../../../generators/src/navigation.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js'

export function ModelViewer({ kind, width, className = '' }: { kind: string; width: number; className?: string }) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    const mount = mountRef.current!
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 3000)
    camera.up.set(0, 0, 1)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch (err) {
      setStatus('error')
      setError('3D preview unavailable: no WebGL context. Downloads still work.')
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'
    mount.appendChild(renderer.domElement)

    lightLabel(scene)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08

    const compass = navigation(THREE, mount, scene, camera, controls, () => {}, () => controls.reset())
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(mount)
    resize()

    let raf = 0
    const tick = () => { raf = requestAnimationFrame(tick); controls.update(); renderer.render(scene, compass.activeCamera()) }
    tick()

    let cancelled = false
    ;(async () => {
      setStatus('loading')
      try {
        const res = await generate({ type: 'accessory', kind, width, fmt: '3mf' })
        const group = new ThreeMFLoader().parse(await res.arrayBuffer())
        if (cancelled) return
        group.traverse((child) => {
          const mesh = child as THREE.Mesh
          if (!mesh.isMesh) return
          shadeLabel(mesh, '#c7c9cc')
        })
        const box = new THREE.Box3().setFromObject(group)
        const centre = box.getCenter(new THREE.Vector3())
        group.position.sub(centre)
        scene.add(group)

        const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 8)
        const vFov = (camera.fov * Math.PI) / 180
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
        const distance = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.15
        camera.position.copy(new THREE.Vector3(0.4, -0.8, 0.45).normalize()
          .multiplyScalar(distance))
        controls.target.set(0, 0, 0)
        controls.update()
        controls.saveState()
        compass.floor(box.min.z - centre.z, radius * 2)
        setStatus('ready')
      } catch (err) {
        if (!cancelled) { setStatus('error'); setError((err as Error).message) }
      }
    })()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      compass.dispose()
      controls.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [kind, width])

  return (
    <div className={`relative min-w-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 ${className}`}>
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      {status === 'loading' && (
        <div className="pointer-events-none absolute left-3 bottom-3 rounded-md bg-emerald-500/20 px-2 py-1 text-xs text-emerald-300">
          rendering…
        </div>
      )}
      {status === 'error' && (
        <div className="absolute inset-x-3 bottom-3 rounded-md bg-red-950/90 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      {status === 'ready' && (
        <div className="pointer-events-none absolute bottom-3 left-3 text-xs text-slate-500">
          drag to orbit · scroll to zoom
        </div>
      )}
    </div>
  )
}
