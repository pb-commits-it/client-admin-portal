import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: rootDir,
  base: process.env.VITE_BASE ?? './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: resolve(rootDir, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    reportCompressedSize: true,
    rollupOptions: {
      input: {
        index: resolve(rootDir, 'index.html'),
        overview: resolve(rootDir, 'overview.html'),
        queue: resolve(rootDir, 'queue.html'),
        replayReadiness: resolve(rootDir, 'replay-readiness.html'),
        tracesConfig: resolve(rootDir, 'traces-config.html'),
      },
    },
  },
  test: {
    root: rootDir,
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
  },
});
