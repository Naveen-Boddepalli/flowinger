import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The browser suite's own pages (e2e/app): the entry points the demo does not use — flowinger/ui, /layout, /devtools
// and /vanilla — each on a canvas of its own. Built for the tests only, and never published.
export default defineConfig({
  root: 'e2e/app',
  publicDir: false,
  plugins: [react()],
  build: { outDir: '../../e2e-dist', emptyOutDir: true, rolldownOptions: { input: ['e2e/app/ui.html', 'e2e/app/vanilla.html'] } },
});
