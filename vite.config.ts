import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const headers = Object.fromEntries(
  readFileSync('public/_headers', 'utf8')
    .split('\n\n')[0]
    .split('\n')
    .slice(1)
    .map((line) => {
      const colon = line.indexOf(':')
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
    }),
)

export default defineConfig({
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    // Leave Three.js off the two-dimensional path. Its large renderer and math
    // core can be fetched in parallel, then cached independently of the artwork.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three[\\/]build[\\/]three\.core\.js$/ },
            { name: 'three-renderer', test: /three[\\/]build[\\/]three\.module\.js$/ },
          ],
        },
      },
    },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/jpeg'] },
  preview: { headers },
})
