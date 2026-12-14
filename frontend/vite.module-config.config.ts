import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The configuration windows of the modules are a plain page, not a federated
// module: the builder loads dist/module-config/index.html in a sandboxed
// iframe through /api/addon-module-config/:id/:version/index.html. `base: './'`
// keeps its assets relative to that path.
export default defineConfig({
  root: 'module-config',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../dist/module-config',
    emptyOutDir: true,
  },
})
