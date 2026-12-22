/**
 * AssetManager's skip list (backend/utils/generators/AssetManager.js): which template
 * files copyTemplate leaves out of a generated POS.
 *
 * The old matcher turned '*.log' into the unanchored, unescaped /.*.log/ and dropped
 * every file whose name contains "<char>log" (dialog.tsx, catalog.ts...). Two hard-coded
 * recovery lists (FilePatcher.ensureUIComponents, AssetManager.ensureEssentialFiles)
 * copied a few of them back. The last test copies the real template with NO recovery
 * step and checks nothing is missing.
 */

const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AssetManager = require('../../backend/utils/generators/AssetManager');
const { SKIP_FILE_PATTERNS, globToRegExp } = AssetManager;

const TEMPLATE = path.join(__dirname, '..', '..', 'pos-template');
const manager = new AssetManager(fs.mkdtempSync(path.join(os.tmpdir(), 'asset-skip-')));

describe('shouldSkipFile', () => {
  it('covers every pattern of the skip list', () => {
    expect(SKIP_FILE_PATTERNS).toEqual([
      '.DS_Store', 'Thumbs.db', '.env', '.env.local', '.env.development', '.env.production',
      '*.log', 'npm-debug.log*', 'yarn-debug.log*', 'yarn-error.log*'
    ]);
  });

  it.each([
    '.DS_Store', 'Thumbs.db', '.env', '.env.local', '.env.development', '.env.production',
    'app.log', 'electron.log', '.log', 'generation-performance.log',
    'npm-debug.log', 'npm-debug.log.1', 'npm-debug.log.12345',
    'yarn-debug.log', 'yarn-debug.log.2', 'yarn-error.log', 'yarn-error.log.old'
  ])('skips %s', (name) => {
    expect(manager.shouldSkipFile(name)).toBe(true);
  });

  it.each([
    'dialog.tsx', 'alert-dialog.tsx', 'alert-dialog.jsx', 'dialog.jsx', 'ProductFormDialog.jsx',
    'catalog.ts', 'catalog.json', 'UserDialog.tsx', 'ServiceDialogs.tsx', 'blog.js', 'login.jsx',
    'analog-clock.tsx', 'changelog.md', 'logo.png', 'log.js', 'app.log.js', 'applog', 'logs',
    '.env.example', '.environment', 'x.env', 'DS_Store', 'thumbs.db', 'npm-debug.txt', 'yarn-error.json'
  ])('keeps %s', (name) => {
    expect(manager.shouldSkipFile(name)).toBe(false);
  });

  it('globToRegExp escapes metacharacters and anchors', () => {
    expect(globToRegExp('*.log').source).toBe('^[^/]*\\.log$');
    expect(globToRegExp('a+b(c).?').test('a+b(c).x')).toBe(true);
    expect(globToRegExp('a+b(c).?').test('aab(c).x')).toBe(false);
    expect(globToRegExp('logs/*.txt').test('logs/a.txt')).toBe(true);
    expect(globToRegExp('logs/*.txt').test('logs/sub/a.txt')).toBe(false);
  });
});

describe('copyTemplate without the recovery lists', () => {
  function listFiles(dir, base = dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!manager.shouldSkipDirectory(entry.name)) listFiles(full, base, out);
      } else if (!manager.shouldSkipFile(entry.name)) {
        out.push(path.relative(base, full).split(path.sep).join('/'));
      }
    }
    return out.sort();
  }

  it('copies every template file, including the ones the recovery lists used to restore', async () => {
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-copy-'));
    try {
      // copyDirectoryRecursive is copyTemplate minus ensureEssentialFiles (the recovery step).
      await new AssetManager(target).copyDirectoryRecursive(TEMPLATE, target);
      const expected = listFiles(TEMPLATE);
      const copied = listFiles(target);
      expect(copied).toEqual(expected);
      for (const file of [
        'src/components/ProductFormDialog.jsx', 'src/components/POSNavbar.jsx', 'src/components/POSContent.jsx',
        'src/components/POSHeader.jsx', 'src/components/Layout.jsx', 'src/components/SetupWizard.jsx',
        'src/components/ui/dialog.jsx', 'src/components/ui/alert-dialog.jsx', 'src/components/ui/button.jsx',
        'src/components/ui/input.jsx', 'src/components/ui/select.jsx',
        'src/vendor/pos-ui/components/ui/dialog.tsx', 'src/vendor/pos-ui/features/pos-builder/widgets/variants/catalog.ts'
      ]) {
        expect(fs.existsSync(path.join(target, file))).toBe(true);
      }
    } finally {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }, 60000);
});
