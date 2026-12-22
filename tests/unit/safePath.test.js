/**
 * backend/utils/safePath.js: a path taken from the database is used only when its REAL
 * location (links followed) is strictly inside the fixed base folder. Real folders and a
 * real junction/symlink in a temp directory; nothing outside the temp directory is touched.
 */
const { describe, it, beforeAll, afterAll, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { resolveInside, posBaseDir } = require('../../backend/utils/safePath');

let tmp;
let base;
let outside;
let secret;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'safepath-'));
  base = path.join(tmp, 'generated-pos');
  outside = path.join(tmp, 'outside');
  fs.mkdirSync(path.join(base, 'client-a', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(base, 'client-a', 'dist', 'Setup.exe'), 'exe');
  fs.mkdirSync(outside);
  secret = path.join(outside, '.env');
  fs.writeFileSync(secret, 'LICENSE_PRIVATE_KEY=not-a-real-key');
  // A link INSIDE the base that points OUTSIDE it (junction on Windows, symlink elsewhere).
  fs.symlinkSync(outside, path.join(base, 'evil-link'), process.platform === 'win32' ? 'junction' : 'dir');
});
afterAll(() => {
  try { fs.unlinkSync(path.join(base, 'evil-link')); } catch { /* gone */ }
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('resolveInside: only real paths strictly inside the base', () => {
  it('a project folder inside the base resolves (own POS still downloadable)', () => {
    expect(resolveInside(base, path.join(base, 'client-a'))).toBe(fs.realpathSync.native(path.join(base, 'client-a')));
    expect(resolveInside(base, 'client-a/dist/Setup.exe')).toBe(fs.realpathSync.native(path.join(base, 'client-a', 'dist', 'Setup.exe')));
  });

  it('../ traversal is refused', () => {
    expect(resolveInside(base, '../outside/.env')).toBeNull();
    expect(resolveInside(base, path.join(base, 'client-a', '..', '..', 'outside', '.env'))).toBeNull();
    expect(resolveInside(base, '..')).toBeNull();
  });

  it('an absolute path elsewhere is refused (backend/.env, the secret)', () => {
    expect(resolveInside(base, secret)).toBeNull();
    expect(resolveInside(base, path.resolve(__dirname, '..', '..', 'backend', '.env'))).toBeNull();
    expect(resolveInside(base, path.resolve(__dirname, '..', '..', 'backend', 'server.js'))).toBeNull();
  });

  it('encoded dots are literal names, never a way out', () => {
    expect(resolveInside(base, '%2e%2e/outside/.env')).toBeNull();
    expect(resolveInside(base, '..%2f..%2foutside%2f.env')).toBeNull();
    expect(resolveInside(base, '%2e%2e%5c%2e%2e%5c.env')).toBeNull();
  });

  it('Windows drive paths and UNC/device paths are refused', () => {
    expect(resolveInside(base, 'C:\\Windows\\win.ini')).toBeNull();
    expect(resolveInside(base, 'C:/Windows/win.ini')).toBeNull();
    expect(resolveInside(base, '\\\\server\\share\\.env')).toBeNull();
    expect(resolveInside(base, '//server/share/.env')).toBeNull();
    expect(resolveInside(base, '\\\\?\\C:\\Windows')).toBeNull();
    expect(resolveInside(base, '\\\\.\\PhysicalDrive0')).toBeNull();
    expect(resolveInside(base, 'client-a\0/../../outside/.env')).toBeNull();
  });

  it('a link inside the base that points outside is refused (real path checked)', () => {
    expect(fs.existsSync(path.join(base, 'evil-link', '.env'))).toBe(true); // the link works
    expect(resolveInside(base, 'evil-link')).toBeNull();
    expect(resolveInside(base, path.join(base, 'evil-link', '.env'))).toBeNull();
  });

  it('the base itself is never returned (cannot be served or deleted whole)', () => {
    expect(resolveInside(base, base)).toBeNull();
    expect(resolveInside(base, '.')).toBeNull();
  });

  it('missing paths: null, unless mustExist is false and the parent is inside', () => {
    expect(resolveInside(base, 'client-b')).toBeNull();
    expect(resolveInside(base, 'client-b', { mustExist: false })).toBe(path.join(fs.realpathSync.native(base), 'client-b'));
    expect(resolveInside(base, '../elsewhere', { mustExist: false })).toBeNull();
    expect(resolveInside(base, 'evil-link/new-folder', { mustExist: false })).toBeNull();
  });

  it('empty or missing inputs give null', () => {
    expect(resolveInside(base, '')).toBeNull();
    expect(resolveInside(base, null)).toBeNull();
    expect(resolveInside('', 'x')).toBeNull();
    expect(resolveInside(path.join(tmp, 'no-such-base'), 'x')).toBeNull();
  });

  it('the POS base comes from GENERATED_POS_PATH', () => {
    const before = process.env.GENERATED_POS_PATH;
    process.env.GENERATED_POS_PATH = base;
    expect(posBaseDir()).toBe(path.resolve(base));
    if (before === undefined) delete process.env.GENERATED_POS_PATH; else process.env.GENERATED_POS_PATH = before;
  });

  it('the secret is still there after all of the above', () => {
    expect(fs.readFileSync(secret, 'utf8')).toContain('not-a-real-key');
  });
});
