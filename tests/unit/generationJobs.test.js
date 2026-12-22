/**
 * No shared state between concurrent generations (GENERATION_SPEED.md, Part 3):
 *   - PerfLogger: each job (runJob) records only its own steps, even interleaved;
 *     measureCommand does not block the event loop;
 *   - ProjectBuilder: two jobs for the same licence get two folders; a finished job's
 *     folder is reused or removed, a running one is never touched.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const perfLogger = require('../../backend/utils/generators/PerfLogger');
const ProjectBuilder = require('../../backend/utils/generators/ProjectBuilder');

let dir;
beforeEach(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'gen-jobs-')));
  perfLogger.logFilePath = path.join(dir, 'generation-performance.log');
  perfLogger.metricsFilePath = path.join(dir, 'generation-metrics.json');
});
// PerfLogger appends its log lines asynchronously (errors swallowed): let them land first.
afterEach(async () => {
  await new Promise((r) => setTimeout(r, 200));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

describe('PerfLogger per job', () => {
  it('interleaved jobs each record only their own steps', async () => {
    const job = (id, names) => perfLogger.runJob({ generationId: id }, async () => {
      perfLogger.initGeneration({ generationId: id, licenseId: id, clientId: id });
      for (const name of names) await perfLogger.measure(`${id} ${name}`, () => tick(5));
      const steps = perfLogger.steps.map((s) => s.name);
      perfLogger.finishGeneration();
      return steps;
    });
    const [a, b, c] = await Promise.all([job('A', ['copy', 'swap', 'pack']), job('B', ['copy', 'pack']), job('C', ['copy'])]);
    expect(a).toEqual(['A copy', 'A swap', 'A pack']);
    expect(b).toEqual(['B copy', 'B pack']);
    expect(c).toEqual(['C copy']);
  });

  it('measureCommand leaves the event loop free while the command runs', async () => {
    let ticks = 0;
    const timer = setInterval(() => { ticks += 1; }, 20);
    const cmd = `"${process.execPath}" -e "setTimeout(() => {}, 600)"`;
    await perfLogger.runJob({ generationId: 'cmd' }, () => perfLogger.measureCommand('sleep', cmd, { timeout: 10000 }));
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(10);
  });

  it('measureCommand rejects with the exit code, unless the code is allowed', async () => {
    const fail = `"${process.execPath}" -e "process.exit(3)"`;
    await expect(perfLogger.measureCommand('fail', fail)).rejects.toMatchObject({ status: 3 });
    await expect(perfLogger.measureCommand('robocopy-like', fail, { okExitCodes: [0, 1, 2, 3] })).resolves.toBe('');
  });
});

describe('ProjectBuilder: one folder per job', () => {
  const licence = { client: { name: 'Café Tuiles' }, licenseKey: 'CPOS-1' };

  it('two concurrent jobs for the same licence get two folders; the running one is never removed', async () => {
    const a = new ProjectBuilder(licence, dir);
    const pa = (await a.initialize()).projectPath;
    fs.writeFileSync(path.join(pa, 'marker.txt'), 'job A is building');
    const b = new ProjectBuilder(licence, dir);
    const pb = (await b.initialize()).projectPath;
    expect(pb).not.toBe(pa);
    expect(path.basename(pb)).toBe(`${path.basename(pa)}-2`);
    expect(fs.readFileSync(path.join(pa, 'marker.txt'), 'utf8')).toBe('job A is building');
    a.release();
    b.release();
  });

  it('a finished job\'s folder is reused, and finished suffixed folders are removed', async () => {
    const a = new ProjectBuilder(licence, dir);
    const pa = (await a.initialize()).projectPath;
    const b = new ProjectBuilder(licence, dir);
    const pb = (await b.initialize()).projectPath;
    a.release();
    b.release();
    const c = new ProjectBuilder(licence, dir);
    const pc = (await c.initialize()).projectPath;
    expect(pc).toBe(pa);
    expect(fs.existsSync(pb)).toBe(false);
    c.release();
  });
});

describe('buildPathOf: the build-once cache is the default for local builds', () => {
  const { buildPathOf } = require('../../backend/utils/generators');
  const saved = process.env.GENERATE_MODE;
  afterEach(() => { if (saved === undefined) delete process.env.GENERATE_MODE; else process.env.GENERATE_MODE = saved; });

  it('routes/pos.js LOCAL_BUILD default (useShellCache true): the build-once cache', () => {
    delete process.env.GENERATE_MODE;
    expect(buildPathOf({ skipBuild: false, skipNodeModulesInstall: true, useShellCache: true, releaseBuild: true })).toBe('cached');
  });
  it('the portal forcing a fresh build (useShellCache false): the full build', () => {
    delete process.env.GENERATE_MODE;
    expect(buildPathOf({ skipBuild: false, useShellCache: false, releaseBuild: true })).toBe('full');
  });
  it('Render / fast mode (skipBuild): source only, whatever the mode', () => {
    process.env.GENERATE_MODE = 'cached';
    expect(buildPathOf({ skipBuild: true })).toBe('source');
    expect(buildPathOf({ fastMode: true })).toBe('source');
  });
  it('GENERATE_MODE=legacy brings back the old shell cache and full build', () => {
    process.env.GENERATE_MODE = 'legacy';
    expect(buildPathOf({ skipBuild: false, useShellCache: true })).toBe('shell-cache');
    expect(buildPathOf({ skipBuild: false, useShellCache: false })).toBe('full');
  });
});
