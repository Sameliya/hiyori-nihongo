import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { relative } from 'node:path'
import type { Plugin } from 'vite'

// Preserve Rollup's actual stylesheet order for the debug map build.
// Vite's production CSS minifier does not expose this map on its own.
function cssInputs(): Plugin {
  const files: string[] = []
  return {
    name: 'hiyori:css-map-inputs',
    apply: 'build',
    enforce: 'post',
    buildStart() {
      files.length = 0
    },
    renderChunk(_, chunk) {
      for (const id of Object.keys(chunk.modules)) {
        if (id.endsWith('.css')) files.push(relative(process.cwd(), id).replaceAll('\\', '/'))
      }
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '.css-inputs.json', source: JSON.stringify(files) })
    },
  }
}

export default defineConfig(({ command }) => ({
  base: './',
  publicDir: command === 'serve' ? '.scratch/provided' : false,
  plugins: [react(), cssInputs()],
  server: { watch: { ignored: ['**/.scratch/**', '**/docs/**', '**/content/**', '**/test-results/**'] } },
  build: {
    outDir: '.scratch/site',
    target: 'es2022',
    sourcemap: 'hidden',
    assetsInlineLimit: 2000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Persistence coordinates the activity engines. Keep it above both
          // the course and notebook layers so their schemas initialize first.
          if (
            /\/src\/(lib\/(storage|tutor)|knowledge\/(engine|mastery)|services\/replica|bonds\/engine)\.ts$/.test(
              id,
            )
          )
            return 'scenes'
          if (/\/src\/(regional|bonds|edition|knowledge|services|native)\/.*\.tsx$/.test(id))
            return 'chapters'
          if (/\/src\/story\/(south|middle|north)\.ts$/.test(id)) return 'letters'
          if (
            /\/src\/(encounter\/clues|finale\/(story|engine)|pilot\/(slips|journal|reply|metrics|transfer)|cast\/replies|today\/plan|duty\/record)\.ts$/.test(
              id,
            )
          )
            return 'scenes'
          if (/\/src\/(departure|study|press|typecase)\//.test(id) && id.endsWith('.ts'))
            return 'notebook'
          if (/\/src\/(lib|adventure|story|advanced|trial|postoffice)\//.test(id) && id.endsWith('.ts'))
            return 'journey'
          if (id.includes('/node_modules/'))
            return /react-dom|\/react\/|\/scheduler\//.test(id) ? 'react' : 'learning'
          if (id.endsWith('strokes.json')) return 'strokes'
        },
      },
    },
  },
}))
