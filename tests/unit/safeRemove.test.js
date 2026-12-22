/**
 * safeRemove never deletes through a junction or a symlink (GENERATION_SPEED.md, "Cleanup
 * and links"). Real junctions on Windows (directory symlinks elsewhere), in a temp folder.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { safeRemove, firstLinkInPath, UnsafeRemoveError } = require('../../backend/utils/safeRemove');

const LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';
let base;

/** base/target/keep.txt (the real files) and base/work/node_modules -> base/target. */
function layout() {
  fs.mkdirSync(path.join(base, 'target', 'deep'), { recursive: true });
  fs.writeFileSync(path.join(base, 'target', 'keep.txt'), 'keep');
  fs.writeFileSync(path.join(base, 'target', 'deep', 'keep2.txt'), 'keep');
  fs.mkdirSync(path.join(base, 'work', 'src'), { recursive: true });
  fs.writeFileSync(path.join(base, 'work', 'src', 'a.js'), 'x');
  fs.symlinkSync(path.join(base, 'target'), path.join(base, 'work', 'node_modules'), LINK_TYPE);
}
const targetIntact = () =>
  fs.existsSync(path.join(base, 'target', 'keep.txt')) && fs.existsSync(path.join(base, 'target', 'deep', 'keep2.txt'));

beforeEach(() => {
  base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'safe-remove-')));
  layout();
});
afterEach(() => {
  try { fs.unlinkSync(path.join(base, 'work', 'node_modules')); } catch { /* gone */ }
  fs.rmSync(base, { recursive: true, force: true });
});

describe('safeRemove', () => {
  it('removes a folder that CONTAINS a junction: the junction goes, its target stays', () => {
    expect(safeRemove(path.join(base, 'work'))).toBe(true);
    expect(fs.existsSync(path.join(base, 'work'))).toBe(false);
    expect(targetIntact()).toBe(true);
  });

  it('removes the junction itself as a link, never its target', () => {
    safeRemove(path.join(base, 'work', 'node_modules'));
    expect(fs.existsSync(path.join(base, 'work', 'node_modules'))).toBe(false);
    expect(targetIntact()).toBe(true);
  });

  it('refuses a path that goes THROUGH a junction, and deletes nothing', () => {
    expect(() => safeRemove(path.join(base, 'work', 'node_modules', 'deep'))).toThrow(UnsafeRemoveError);
    expect(() => safeRemove(path.join(base, 'work', 'node_modules', 'keep.txt'))).toThrow(/through a link/);
    expect(targetIntact()).toBe(true);
  });

  it('firstLinkInPath names the link component', () => {
    expect(firstLinkInPath(path.join(base, 'work', 'node_modules', 'deep'))).toBe(path.join(base, 'work', 'node_modules'));
    expect(firstLinkInPath(path.join(base, 'work', 'src'))).toBeNull();
  });

  it('with a root: refuses anything outside it, and the root itself', () => {
    expect(() => safeRemove(path.join(base, 'target'), { root: path.join(base, 'work') })).toThrow(/not inside/);
    expect(() => safeRemove(path.join(base, 'work'), { root: path.join(base, 'work') })).toThrow(/not inside/);
    expect(safeRemove(path.join(base, 'work', 'src'), { root: path.join(base, 'work') })).toBe(true);
    expect(targetIntact()).toBe(true);
  });

  it('refuses a drive root and an empty path; a missing path is a no-op', () => {
    expect(() => safeRemove(path.parse(base).root)).toThrow(/drive root/);
    expect(() => safeRemove('')).toThrow(/empty path/);
    expect(safeRemove(path.join(base, 'nope'))).toBe(false);
  });

  it('removes read-only files', () => {
    const file = path.join(base, 'work', 'src', 'ro.txt');
    fs.writeFileSync(file, 'x');
    fs.chmodSync(file, 0o444);
    safeRemove(path.join(base, 'work', 'src'));
    expect(fs.existsSync(path.join(base, 'work', 'src'))).toBe(false);
  });
});

describe('every generation cleanup goes through safeRemove', () => {
  const ROOT = path.resolve(__dirname, '..', '..');
  const FILES = [
    'backend/utils/generators/BuildSystemManager.js',
    'backend/utils/generators/ProjectBuilder.js',
    'backend/routes/pos.js',
    'scripts/lib/electron-real-run.cjs',
    'scripts/build-pos.js',
    'backend/services/etl-pipeline.js',
    'scripts/sync-pos-ui.mjs',
  ];
  it.each(FILES)('%s has no raw recursive delete (rmSync recursive, rmdir /s, rm -rf)', (rel) => {
    const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    expect({ rel, raw: source.match(/rmSync\([^)]*recursive|rmdir \/s|rm -rf/g) || [] }).toEqual({ rel, raw: [] });
  });
});
