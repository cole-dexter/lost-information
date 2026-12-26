import { defineConfig } from 'cf/config'

// Assets only. The directory argument to cf deploy is the finished Vite output.
export default defineConfig({
  worker: {
    name: 'museum-of-lost-information',
    compatibilityDate: '2026-12-26',
    assets: { notFoundHandling: 'none' },
  },
})
