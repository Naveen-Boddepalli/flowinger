// @vitest-environment node
// `flowinger/vanilla` is the canvas for pages with no React. Built the way the package builds it, it must import
// nothing — not React, and no chunk shared with the React entries (a bundler once grouped a React hook with the
// store there). And bundled into an app, it must carry no React either: one engine module reaching a React feature
// through another got a hook in once.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { build } from 'vite';

const workDir = mkdtempSync(join(tmpdir(), 'flowinger-vanilla-'));
const external = ['react', 'react-dom', 'react/jsx-runtime'];
let built = '';
let app = '';
let withPanels = '';

beforeAll(async () => {
  await build({
    configFile: resolve(import.meta.dirname, '../../vite.vanilla.config.ts'),
    logLevel: 'silent',
    build: { outDir: join(workDir, 'lib') },
  });
  built = readFileSync(join(workDir, 'lib/vanilla/index.js'), 'utf8');

  // An app that uses it, bundled as an app would be: minified, production.
  app = await bundle('createFlow, createHandle, defineFlowingerElement');
  withPanels = await bundle('createFlow, createHandle, defineFlowingerElement, createControls, createMiniMap');
}, 60_000);

async function bundle(names: string): Promise<string> {
  const entry = join(workDir, 'app.js');
  writeFileSync(entry, `export { ${names} } from ${JSON.stringify(join(workDir, 'lib/vanilla/index.js'))};\n`);
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root: workDir,
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, minify: true, lib: { entry, formats: ['es'], fileName: 'x' }, rollupOptions: { external } },
  });
  const out = (Array.isArray(result) ? result[0] : result) as { output: { code: string }[] } | undefined;
  return out?.output[0]?.code ?? '';
}

describe('flowinger/vanilla', () => {
  it('imports nothing at all: no React, no shared chunk', () => {
    expect(built.length).toBeGreaterThan(0);
    expect(built).not.toMatch(/^\s*(import|export)\s[^;]*\bfrom\s*["']/m);
    expect(built).not.toMatch(/\bimport\s*\(/);
    expect(built).not.toContain('useEffect');
  });

  it('carries no React into an app', () => {
    expect(app).not.toMatch(/from\s*["']react/);
  });

  it('type-checks in an app with no React types, and still checks', () => {
    // Out of the repository, so `react` does not resolve; `skipLibCheck` off, so the package's own declarations count.
    const tsc = resolve(import.meta.dirname, '../../node_modules/.bin/tsc');
    const root = resolve(import.meta.dirname, '../..');
    execFileSync(tsc, ['-p', 'tsconfig.build.json', '--outDir', join(workDir, 'types')], { cwd: root });
    const consumer = join(workDir, 'consumer.ts');
    writeFileSync(
      consumer,
      `import { createFlow, type Edge, type Flow, type Node } from './types/vanilla/index';
type IsAny<T> = 0 extends 1 & T ? true : false;
const typed = <T extends false>(): T | void => {};
typed<IsAny<Node>>(); typed<IsAny<Edge>>(); typed<IsAny<Flow>>(); typed<IsAny<Node['position']>>();
// @ts-expect-error a node needs a position
const bad: Node = { id: 'a', data: {} };
createFlow(document.body, { nodes: [bad], onNodeClick: (event, node) => { event.preventDefault(); node.id.trim(); } });
`,
    );
    const args = '--noEmit --strict --skipLibCheck false --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022,DOM,DOM.Iterable --types'.split(' ');
    let errors = '';
    try {
      execFileSync(tsc, [...args, '', consumer], { cwd: workDir, stdio: 'pipe' });
    } catch (error) {
      errors = String((error as { stdout?: Buffer }).stdout);
    }
    expect(errors).toBe('');
  }, 60_000);

  it('stays small', () => {
    // 25.1 kB minified and gzipped when the element landed: the store, selecting, dragging, connecting, deleting, the
    // drawing (24.1 kB of it) and `<flowinger-canvas>` (1.0 kB). The selection box and reconnecting made it 26.7 kB,
    // the keyboard, what a screen reader is told and drawing only what is in view 30.9 kB.
    expect(gzipSync(app, { level: 9 }).length).toBeLessThan(31_500);
  });

  it('leaves the controls and the minimap out of an app that does not use them', () => {
    expect(app).not.toContain('flowinger-minimap');
    expect(app).not.toContain('flowinger-controls');
    expect(withPanels).toContain('flowinger-minimap');
    expect(gzipSync(withPanels, { level: 9 }).length - gzipSync(app, { level: 9 }).length).toBeLessThan(2_500);
  });
});
