import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Renderer bundle only. Main/preload are bundled by scripts/build-main.mjs.
export default defineConfig({
  root: r('./src/renderer'),
  base: './',
  plugins: [react()],
  build: {
    outDir: r('./dist/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    sourcemap: false,
    // Loaded from disk by Electron; one bundle is fine.
    chunkSizeWarningLimit: 1500,
  },
});
