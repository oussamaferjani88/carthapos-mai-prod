/**
 * The build-once cache's building blocks (GENERATION_SPEED.md, Parts 2-4): the cache key
 * changes when anything compiled into the shared build changes; the cross-process lock
 * lets exactly one of several PROCESSES build while the others wait; the full-build
 * limiter runs at most N at once, in arrival order.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const { computeCacheKey, keyedFiles } = require('../../backend/utils/generators/buildCache/cacheKey');
const { acquire, isStale } = require('../../backend/utils/generators/buildCache/fileLock');
const { createLimiter } = require('../../backend/utils/generators/buildCache/limiter');

let dir;
beforeEach(() => { dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'build-cache-'))); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A miniature pos-template. */
function template() {
  const t = path.join(dir, 'tpl');
  const write = (rel, body) => { fs.mkdirSync(path.dirname(path.join(t, rel)), { recursive: true }); fs.writeFileSync(path.join(t, rel), body); };
  write('src/App.jsx', 'export default 1;');
  write('src/vendor/pos-ui/widgets/Kpi.tsx', 'export const Kpi = 1;');
  write('package.json', '{"name":"pos"}');
  write('package-lock.json', '{"lockfileVersion":3}');
  write('public/app-config.json', '{"client":"a"}');
  write('public/favicon.svg', '<svg/>');
  write('src/electron/license/embeddedPublicKey.cjs', 'module.exports = null;');
  write('node_modules/electron/package.json', '{"version":"37.2.0"}');
  write('node_modules/electron-builder/package.json', '{"version":"26.0.12"}');
  write('dist/index.html', 'built');
  write('.shell-cache/x/y.bin', 'old');
  return t;
}

describe('computeCacheKey', () => {
  it('is stable for the same template', () => {
    const t = template();
    expect(computeCacheKey(t).key).toBe(computeCacheKey(t).key);
  });

  it.each([
    ['a source file', 'src/App.jsx', 'export default 2;'],
    ['the vendored pos-ui', 'src/vendor/pos-ui/widgets/Kpi.tsx', 'export const Kpi = 2;'],
    ['package-lock.json', 'package-lock.json', '{"lockfileVersion":3,"x":1}'],
    ['package.json', 'package.json', '{"name":"pos2"}'],
    ['the Electron version', 'node_modules/electron/package.json', '{"version":"37.3.0"}'],
    ['the electron-builder version', 'node_modules/electron-builder/package.json', '{"version":"26.1.0"}'],
  ])('changes when %s changes', (_label, rel, body) => {
    const t = template();
    const before = computeCacheKey(t).key;
    fs.writeFileSync(path.join(t, rel), body);
    expect(computeCacheKey(t).key).not.toBe(before);
  });

  it('changes when a source file is added or renamed', () => {
    const t = template();
    const before = computeCacheKey(t).key;
    fs.writeFileSync(path.join(t, 'src', 'New.jsx'), 'x');
    const added = computeCacheKey(t).key;
    expect(added).not.toBe(before);
    fs.renameSync(path.join(t, 'src', 'New.jsx'), path.join(t, 'src', 'Renamed.jsx'));
    expect(computeCacheKey(t).key).not.toBe(added);
  });

  it('changes with the platform public key baked into the build', () => {
    const t = template();
    expect(computeCacheKey(t, { publicKeyPem: 'A' }).key).not.toBe(computeCacheKey(t, { publicKeyPem: 'B' }).key);
  });

  it('ignores per-client files, build output and node_modules contents', () => {
    const t = template();
    const before = computeCacheKey(t).key;
    fs.writeFileSync(path.join(t, 'public', 'app-config.json'), '{"client":"b"}');
    fs.writeFileSync(path.join(t, 'public', 'favicon.svg'), '<svg id="b"/>');
    fs.writeFileSync(path.join(t, 'src', 'electron', 'license', 'embeddedPublicKey.cjs'), 'module.exports = "k";');
    fs.writeFileSync(path.join(t, 'dist', 'index.html'), 'rebuilt');
    fs.writeFileSync(path.join(t, '.shell-cache', 'x', 'y.bin'), 'new');
    fs.mkdirSync(path.join(t, 'node_modules', 'lodash'), { recursive: true });
    fs.writeFileSync(path.join(t, 'node_modules', 'lodash', 'index.js'), 'x');
    expect(computeCacheKey(t).key).toBe(before);
    expect(keyedFiles(t)).toEqual(['package-lock.json', 'package.json', 'src/App.jsx', 'src/vendor/pos-ui/widgets/Kpi.tsx']);
  });
});

describe('fileLock (across processes)', () => {
  it('several processes: one holder at a time, and one build for one missing version', async () => {
    const lockDir = path.join(dir, 'locks', 'v1');
    const ready = path.join(dir, 'ready.txt');
    const builds = path.join(dir, 'builds.log');
    const holders = path.join(dir, 'holders');
    fs.mkdirSync(holders);
    const lockModule = path.resolve(__dirname, '../../backend/utils/generators/buildCache/fileLock.js');
    // Each worker: under the lock, if the version is not built yet, "build" it (append a
    // line, take a while) and mark it ready; while holding, check nobody else holds.
    const worker = `
      const fs = require('fs'); const path = require('path');
      const { withLock } = require(${JSON.stringify(lockModule)});
      const [lockDir, ready, builds, holders] = process.argv.slice(1);
      withLock(lockDir, async () => {
        const me = path.join(holders, String(process.pid));
        fs.writeFileSync(me, '');
        const others = fs.readdirSync(holders).filter((n) => n !== String(process.pid));
        if (others.length) fs.appendFileSync(builds, 'OVERLAP\\n');
        if (!fs.existsSync(ready)) {
          fs.appendFileSync(builds, 'build ' + process.pid + '\\n');
          await new Promise((r) => setTimeout(r, 400));
          fs.writeFileSync(ready, 'ok');
        }
        fs.unlinkSync(me);
      }, { pollMs: 20 }).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });`;
    const outcomes = await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve) => {
      const child = spawn(process.execPath, ['-e', worker, lockDir, ready, builds, holders], { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (c) => { stderr += c; });
      child.on('exit', (code) => resolve({ code, stderr: stderr.slice(0, 600) }));
    })));
    expect(outcomes.filter((o) => o.code !== 0)).toEqual([]);
    const lines = fs.readFileSync(builds, 'utf8').trim().split('\n');
    expect(lines.filter((l) => l === 'OVERLAP')).toEqual([]);
    expect(lines.filter((l) => l.startsWith('build '))).toHaveLength(1);
    expect(fs.existsSync(lockDir)).toBe(false);
  }, 120000); // six node processes; slow when the whole suite runs in parallel

  it('a lock whose owner process is gone is broken; a live one is not', async () => {
    const lockDir = path.join(dir, 'locks', 'dead');
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(path.join(lockDir, 'owner.json'), JSON.stringify({ pid: 999999, host: os.hostname(), since: Date.now(), token: 'x' }));
    expect(isStale(lockDir, 60000)).toBe(true);
    const lock = await acquire(lockDir, { pollMs: 10, timeoutMs: 2000 });
    expect(isStale(lockDir, 60000)).toBe(false); // this process is alive
    lock.release();
    expect(fs.existsSync(lockDir)).toBe(false);
  });

  it('an empty lock folder left by a failed rmdir (Windows) is broken after the grace, not waited on forever', async () => {
    const lockDir = path.join(dir, 'locks', 'leftover');
    fs.mkdirSync(lockDir, { recursive: true });
    const old = (Date.now() - 60000) / 1000;
    fs.utimesSync(lockDir, old, old);
    expect(isStale(lockDir, 45 * 60 * 1000)).toBe(true);
    const lock = await acquire(lockDir, { pollMs: 10, timeoutMs: 2000 });
    lock.release();
    expect(fs.existsSync(lockDir)).toBe(false);
  });

  it('a waiter times out with a clear message', async () => {
    const lockDir = path.join(dir, 'locks', 'held');
    const held = await acquire(lockDir);
    await expect(acquire(lockDir, { pollMs: 10, timeoutMs: 100 })).rejects.toThrow(/Timed out after 100 ms waiting for the lock/);
    held.release();
  });
});

describe('createLimiter', () => {
  it('runs at most N at once and the rest in arrival order', async () => {
    const limiter = createLimiter(2);
    let running = 0;
    let peak = 0;
    const order = [];
    const task = (id, ms) => limiter.run(async () => {
      running += 1; peak = Math.max(peak, running); order.push(`start ${id}`);
      await new Promise((r) => setTimeout(r, ms));
      running -= 1; order.push(`end ${id}`);
      return id;
    });
    const results = await Promise.all([task(1, 60), task(2, 20), task(3, 10), task(4, 10), task(5, 10)]);
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
    expect(order.filter((l) => l.startsWith('start')).map((l) => Number(l.split(' ')[1]))).toEqual([1, 2, 3, 4, 5]);
  });

  it('a failure frees its slot', async () => {
    const limiter = createLimiter(1);
    await expect(limiter.run(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    await expect(limiter.run(async () => 'next')).resolves.toBe('next');
  });
});
