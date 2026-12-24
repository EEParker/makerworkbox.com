import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'makerworkbox',
    compatibilityDate: '2026-10-01',
    entrypoint: 'worker/index.js',
    workersDev: false,
    previewUrls: false,
    // Slicer download paths contain short-lived bearer tokens.
    logpush: false,
    observability: {
      logs: { enabled: false, invocationLogs: false, persist: false },
      traces: { enabled: false },
    },
    assets: { htmlHandling: 'none', runWorkerFirst: true },
    env: {
      ASSETS: bindings.assets(),
      WORKSHOP_PASSWORD: bindings.secret(),
    },
    exports: { Transfer: exports.durableObject({ storage: 'sqlite' }) },
  },
})
