import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'makerworkbox',
    compatibilityDate: '2026-10-01',
    entrypoint: 'worker/index.js',
    domains: [{ hostname: 'makerworkbox.com', production: true, previews: false }],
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
      UPLOAD_LIMIT: bindings.rateLimit({ namespace: '15001', simple: { limit: 10, period: 60 } }),
    },
    exports: { Transfer: exports.durableObject({ storage: 'sqlite' }) },
  },
})
