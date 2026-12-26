// Unit tests for the template's layout renderer (pos-template/src/layout-renderer).
// The template has no test runner, so these run on the frontend's vitest + jsdom
// (no new dependency):
//
//   cd frontend && npx vitest run --config ../tests/layout-renderer/vitest.config.mjs
//
// React and react-dom are pinned to the TEMPLATE's copy, the one the vendored widgets
// resolve, so the tests and the renderer share a single React.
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
      { find: /^react-dom\/test-utils$/, replacement: path.join(TEMPLATE_MODULES, 'react-dom', 'test-utils.js') },
      { find: /^react-router-dom$/, replacement: path.join(TEMPLATE_MODULES, 'react-router-dom') },
    ],
  },
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/layout-renderer/**/*.test.jsx'],
    environment: 'jsdom',
    css: false,
    testTimeout: 20000,
  },
};
