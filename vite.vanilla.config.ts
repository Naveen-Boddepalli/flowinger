import { resolve } from 'path';
import { defineConfig } from 'vite';

/**
 * `flowinger/vanilla`, built alone: one file with the engine in it, sharing no chunk with the React entries. A shared
 * chunk is whatever the bundler groups, and it once grouped a React hook with the store; on its own the entry can
 * only carry what it imports. `react` stays external, so a React import that crept in would show, not be bundled —
 * `src/__tests__/vanillaBundle.test.ts` fails on one.
 */
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: { 'vanilla/index': resolve(import.meta.dirname, 'src/vanilla/index.ts') },
      fileName: (_format, entryName) => `${entryName}.js`,
      formats: ['es'],
    },
    rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime'] },
  },
});
