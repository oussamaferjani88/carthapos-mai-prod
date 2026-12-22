// The POS walkthrough: the real generated POS (main process + preload + React app) per
// sector, every menu entry opened and checked. Runs on the frontend's vitest + jsdom:
//
//   cd frontend && npx vitest run --config ../tests/walkthrough/vitest.config.mjs
//
// React is pinned to the TEMPLATE's copy (as in tests/layout-renderer).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEMPLATE_MODULES = path.join(ROOT, 'pos-template', 'node_modules');

export default {
  root: ROOT,
  // Files outside frontend/ (the template) may be loaded.
  server: { fs: { allow: [ROOT] } },
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${path.join(ROOT, 'pos-template', 'src').replace(/\\/g, '/')}/` },
      { find: /^react$/, replacement: path.join(TEMPLATE_MODULES, 'react', 'index.js') },
      { find: /^react\/jsx-runtime$/, replacement: path.join(TEMPLATE_MODULES, 'react', 'jsx-runtime.js') },
      { find: /^react\/jsx-dev-runtime$/, replacement: path.join(TEMPLATE_MODULES, 'react', 'jsx-dev-runtime.js') },
      { find: /^react-dom$/, replacement: path.join(TEMPLATE_MODULES, 'react-dom', 'index.js') },
      { find: /^react-dom\/client$/, replacement: path.join(TEMPLATE_MODULES, 'react-dom', 'client.js') },
    ],
  },
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/walkthrough/**/*.test.jsx'],
    environment: 'jsdom',
    css: false,
    testTimeout: 120000,
    hookTimeout: 120000,
    // One SQLite POS per sector, booted in turn: no parallel files sharing the fake Electron.
    fileParallelism: false,
  },
};
