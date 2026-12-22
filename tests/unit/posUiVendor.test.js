/**
 * Hygiene of the vendored pos-ui runtime (pos-template/src/vendor/pos-ui), written
 * by scripts/sync-pos-ui.mjs from frontend/src/features/pos-builder:
 *  - every import resolves inside the vendored tree or to an allowed package;
 *  - nothing reaches the editor store or other editor-only code;
 *  - the template's own renderer (src/layout-renderer) does not either;
 *  - the vendored copy matches the builder source (`sync-pos-ui.mjs --check`).
 */

const { describe, it, expect } = require('@jest/globals');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const VENDOR = path.join(ROOT, 'pos-template', 'src', 'vendor', 'pos-ui');
const RENDERER = path.join(ROOT, 'pos-template', 'src', 'layout-renderer');
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.json', '/index.ts', '/index.tsx', '/index.js'];

/** Packages the template provides. react-i18next / i18next must not appear: the sync rewrites them to vendored shims. */
const ALLOWED_PACKAGES = [
  '@radix-ui/react-alert-dialog', '@radix-ui/react-dialog', '@radix-ui/react-slot', 'class-variance-authority',
  'clsx', 'lucide-react', 'react', 'react-dom', 'sonner', 'tailwind-merge', 'zod'
];
/** Editor-only code: the store and everything that drives the editing UI. */
const EDITOR_ONLY = /(^|\/)(store|dnd|persistence|inspector|shell|rail|topbar|panels|integration|templates|hooks)(\/|$)|(PosBuilderApp|LazyPosBuilder|PreviewCanvas|BuilderDeviceFrame|EditableCanvas|BuilderCanvas)(\.tsx?)?$/;

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [full] : [];
  });
}

function specifiers(source) {
  const found = [];
  const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g;
  for (const match of source.matchAll(pattern)) found.push(match[2]);
  return found;
}

/** Problems with one file's imports, given the tree it must stay inside. */
function importProblems(file, treeRoot) {
  const problems = [];
  for (const spec of specifiers(fs.readFileSync(file, 'utf8'))) {
    const where = `${path.relative(ROOT, file)} -> ${spec}`;
    if (spec.startsWith('.')) {
      const target = path.resolve(path.dirname(file), spec);
      const resolved = EXTENSIONS.map((ext) => target + ext).find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (!resolved) problems.push(`unresolved ${where}`);
      else if (!resolved.startsWith(treeRoot)) problems.push(`leaves the tree ${where}`);
      else if (EDITOR_ONLY.test(path.relative(treeRoot, resolved).split(path.sep).join('/'))) problems.push(`editor-only ${where}`);
    } else if (spec.startsWith('@/')) {
      problems.push(`portal alias ${where}`);
    } else {
      const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (!ALLOWED_PACKAGES.includes(pkg)) problems.push(`package not allowed ${where}`);
    }
  }
  return problems;
}

describe('vendored pos-ui', () => {
  const files = sourceFiles(VENDOR);

  it('exists and holds the widget renderer', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(fs.existsSync(path.join(VENDOR, 'features', 'pos-builder', 'widgets', 'WidgetRenderer.tsx'))).toBe(true);
  });

  it('contains no editor-only file', () => {
    const offenders = files.map((file) => path.relative(VENDOR, file).split(path.sep).join('/')).filter((rel) => EDITOR_ONLY.test(rel));
    expect(offenders).toEqual([]);
  });

  it('only imports inside itself or allowed packages, never the store', () => {
    expect(files.flatMap((file) => importProblems(file, VENDOR))).toEqual([]);
  });

  it('the checker catches a store import (negative control)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-ui-hygiene-'));
    try {
      fs.mkdirSync(path.join(dir, 'store'));
      fs.writeFileSync(path.join(dir, 'store', 'reducer.ts'), 'export const x = 1;\n');
      fs.writeFileSync(path.join(dir, 'widget.tsx'), "import { x } from './store/reducer';\nimport { y } from '@/lib/utils';\n");
      expect(importProblems(path.join(dir, 'widget.tsx'), dir)).toEqual([
        `editor-only ${path.relative(ROOT, path.join(dir, 'widget.tsx'))} -> ./store/reducer`,
        `portal alias ${path.relative(ROOT, path.join(dir, 'widget.tsx'))} -> @/lib/utils`
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('the template renderer reaches the builder only through the vendored index', () => {
    const offenders = sourceFiles(RENDERER).flatMap((file) =>
      specifiers(fs.readFileSync(file, 'utf8'))
        .filter((spec) => /vendor\/pos-ui\/|frontend\/|features\/pos-builder|store/.test(spec))
        .map((spec) => `${path.relative(ROOT, file)} -> ${spec}`));
    expect(offenders).toEqual([]);
  });

  const esbuildAvailable = fs.existsSync(path.join(ROOT, 'frontend', 'node_modules', 'esbuild'));
  (esbuildAvailable ? it : it.skip)('matches the builder source (scripts/sync-pos-ui.mjs --check)', () => {
    const output = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'sync-pos-ui.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' });
    expect(output).toMatch(/pos-ui vendored copy is current/);
  }, 60000);
});
