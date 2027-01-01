/**
 * The build-once cache end to end on the file system (GENERATION_SPEED.md, Part 4), with
 * vite and electron-builder replaced by a stub that writes what they would produce
 * (robocopy runs for real on Windows):
 *   - two requests in one process build the version once;
 *   - the shared build's licence key file is byte-identical to the one the full path
 *     writes (ThemeCustomizer.writeEmbeddedPublicKey);
 *   - the client files swapped into the prebuilt app are byte-identical to the client's;
 *   - the build workspace's node_modules junction is removed as a link: the template's
 *     node_modules survives;
 *   - eviction keeps the newest versions and skips one with a live lease;
 *   - a fast-path failure falls back to the full build, with its log line.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

jest.mock('../../backend/src/services/license/keys', () => ({
  getPublicKey: () => '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
  getPrivateKey: () => 'unused',
}));

const buildCache = require('../../backend/utils/generators/buildCache');
const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');

const KEY = '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----';
let dir;
let template;
let commands;

/** The packages the fake electron-builder puts in app.asar. */
let packaged;

/** An asar with only its header: what the build reads to check the packages. */
function asarHolding(names) {
  const files = Object.fromEntries(names.map((name) => [name, { files: {} }]));
  const json = Buffer.from(JSON.stringify({ files: { node_modules: { files } } }));
  const size = Buffer.alloc(16);
  size.writeUInt32LE(json.length, 12);
  return Buffer.concat([size, json]);
}

/** vite / electron-builder replaced; robocopy (or the copy) really runs. */
async function run(name, cmd, opts = {}) {
  commands.push({ name, cmd, cwd: opts.cwd, env: opts.env });
  if (/robocopy/.test(cmd)) {
    try { execSync(cmd, { shell: 'cmd.exe', stdio: 'ignore' }); } catch (e) { if (e.status > 7) throw e; }
    return '';
  }
  if (/--dir/.test(cmd)) {
    // What electron-builder --dir produces: the app with the asarUnpack'd files loose.
    const out = path.join(opts.cwd, 'release', 'win-unpacked');
    const unpacked = path.join(out, 'resources', 'app.asar.unpacked');
    fs.mkdirSync(path.join(unpacked, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(unpacked, 'src', 'electron', 'license'), { recursive: true });
    fs.writeFileSync(path.join(out, 'resources', 'app.asar'), asarHolding(packaged));
    fs.writeFileSync(path.join(out, 'POS System.exe'), 'exe');
    fs.copyFileSync(path.join(opts.cwd, 'public', 'app-config.json'), path.join(unpacked, 'dist', 'app-config.json'));
    fs.copyFileSync(path.join(opts.cwd, 'src', 'electron', 'license', 'embeddedPublicKey.cjs'), path.join(unpacked, 'src', 'electron', 'license', 'embeddedPublicKey.cjs'));
    return '';
  }
  if (/--prepackaged/.test(cmd)) {
    fs.mkdirSync(path.join(opts.cwd, 'release'), { recursive: true });
    fs.writeFileSync(path.join(opts.cwd, 'release', 'Client Setup 1.0.0.exe'), 'installer');
    return '';
  }
  return ''; // vite build
}

function makeTemplate() {
  const t = path.join(dir, 'pos-template');
  const write = (rel, body) => { fs.mkdirSync(path.dirname(path.join(t, rel)), { recursive: true }); fs.writeFileSync(path.join(t, rel), body); };
  write('package.json', JSON.stringify({ name: 'pos', build: { productName: 'POS System', files: ['dist/**/*', '!node_modules/**/*', 'node_modules/sqlite3/**/*', 'node_modules/bindings/**/*'] } }));
  write('package-lock.json', '{}');
  write('src/App.jsx', 'export default 1;');
  write('public/app-config.json', '{}');
  write('node_modules/electron/package.json', '{"version":"37.2.0"}');
  write('node_modules/electron-builder/package.json', '{"version":"26.0.12"}');
  write('node_modules/keep-me/index.js', 'the template\'s own node_modules');
  return t;
}

function makeClient(name, config) {
  const p = path.join(dir, 'out', name);
  fs.mkdirSync(path.join(p, 'public'), { recursive: true });
  fs.writeFileSync(path.join(p, 'package.json'), JSON.stringify({ name: 'pos', build: { productName: name } }));
  fs.writeFileSync(path.join(p, 'public', 'app-config.json'), JSON.stringify(config));
  fs.writeFileSync(path.join(p, 'public', 'favicon.svg'), `<svg id="${name}"/>`);
  new ThemeCustomizer(p, { configuration: {} }).writeEmbeddedPublicKey();
  return p;
}

beforeEach(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'build-flow-')));
  process.env.GENERATE_CACHE_DIR = path.join(dir, 'cache');
  template = makeTemplate();
  commands = [];
  packaged = ['sqlite3', 'bindings'];
});
afterEach(() => {
  delete process.env.GENERATE_CACHE_DIR;
  delete process.env.GENERATE_CACHE_KEEP;
  require('../../backend/utils/safeRemove').safeRemove(dir, { retries: 10 });
});

// The programs of these tests are not real ones: only that each version is branded once is checked.
const brand = jest.fn();

describe('ensureBuild', () => {
  it('refuses an app that lacks a package the POS needs to start, and keeps nothing', async () => {
    packaged = ['sqlite3'];
    await expect(buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand })).rejects.toThrow(/lacks bindings/);
    packaged = ['sqlite3', 'bindings'];
    expect((await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand })).hit).toBe(false);
  });

  // node_modules is a junction during the build: only direct dependencies are traced for sure.
  it('every package the real template ships is one of its direct dependencies', () => {
    const real = path.join(__dirname, '..', '..', 'pos-template');
    const { dependencies } = JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8'));
    expect(buildCache.packagedModules(real).filter((name) => !dependencies[name])).toEqual([]);
    expect(buildCache.packagedModules(real)).toContain('bindings');
  });

  it('two requests build the version once; the second is a hit', async () => {
    brand.mockClear();
    const [a, b] = await Promise.all([
      buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand }),
      buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand }),
    ]);
    expect(a.key).toBe(b.key);
    expect(commands.filter((c) => /--dir/.test(c.cmd))).toHaveLength(1);
    expect([a.hit, b.hit].sort()).toEqual([false, true]);
    expect(brand).toHaveBeenCalledTimes(1);
    const again = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    expect(again.hit).toBe(true);
    expect(commands.filter((c) => /--dir/.test(c.cmd))).toHaveLength(1);
  });

  it('uses the template\'s own binaries and never DEBUG', async () => {
    process.env.DEBUG = 'electron-builder';
    try {
      await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    } finally {
      delete process.env.DEBUG;
    }
    const builder = commands.find((c) => /--dir/.test(c.cmd));
    expect(builder.cmd).toContain(path.join(template, 'node_modules', '.bin'));
    expect(builder.cmd).not.toMatch(/\bnpx\b/);
    expect(builder.env.DEBUG).toBeUndefined();
  });

  it('the baked licence key is byte-identical to the one the full path writes', async () => {
    const version = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    const client = makeClient('Full', {});
    const baked = fs.readFileSync(path.join(version.appDir, 'resources', 'app.asar.unpacked', 'src', 'electron', 'license', 'embeddedPublicKey.cjs'));
    const full = fs.readFileSync(path.join(client, 'src', 'electron', 'license', 'embeddedPublicKey.cjs'));
    expect(baked.equals(full)).toBe(true);
  });

  it('the workspace\'s node_modules junction is removed as a link: the template\'s node_modules survives', async () => {
    await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    expect(fs.readFileSync(path.join(template, 'node_modules', 'keep-me', 'index.js'), 'utf8')).toContain('own node_modules');
    expect(fs.readdirSync(path.join(dir, 'cache', '_work'))).toEqual([]);
  });

  it('a template change gives a new version; eviction keeps the newest ones and a leased one', async () => {
    process.env.GENERATE_CACHE_KEEP = '1';
    const v1 = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    // A job is still copying from v1.
    fs.mkdirSync(path.join(path.dirname(v1.appDir), 'leases'), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(v1.appDir), 'leases', 'job'), '');
    fs.writeFileSync(path.join(template, 'src', 'App.jsx'), 'export default 2;');
    const v2 = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    expect(v2.key).not.toBe(v1.key);
    expect(fs.existsSync(v1.appDir)).toBe(true); // leased: kept
    fs.unlinkSync(path.join(path.dirname(v1.appDir), 'leases', 'job'));
    fs.writeFileSync(path.join(template, 'src', 'App.jsx'), 'export default 3;');
    const v3 = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    expect(fs.existsSync(v3.appDir)).toBe(true);
    expect(fs.existsSync(path.dirname(v1.appDir))).toBe(false);
    expect(fs.existsSync(path.dirname(v2.appDir))).toBe(false);
  });
});

describe('packageClient', () => {
  it('swaps each client\'s files byte for byte, renames the exe, packages with level 3 and no DEBUG', async () => {
    process.env.GENERATE_KEEP_UNPACKED = '1'; // keep the unpacked app to compare it
    const version = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    for (const [name, config] of [['Café A', { theme: { primaryColor: '#111' }, modules: ['kitchen'], licenseFile: { sig: 'a' } }], ['Shop B', { theme: { primaryColor: '#222' }, modules: ['barcode'], licenseFile: { sig: 'b' } }]]) {
      const client = makeClient(name, config);
      const { releaseSrc, swapped } = await buildCache.packageClient({ projectPath: client, appDir: version.appDir, templateDir: template, run });
      const unpacked = path.join(releaseSrc, 'resources', 'app.asar.unpacked');
      for (const [mine, theirs] of [
        [path.join(client, 'public', 'app-config.json'), path.join(unpacked, 'dist', 'app-config.json')],
        [path.join(client, 'public', 'favicon.svg'), path.join(unpacked, 'dist', 'favicon.svg')],
        [path.join(client, 'src', 'electron', 'license', 'embeddedPublicKey.cjs'), path.join(unpacked, 'src', 'electron', 'license', 'embeddedPublicKey.cjs')],
      ]) {
        expect([path.basename(theirs), fs.readFileSync(mine).equals(fs.readFileSync(theirs))]).toEqual([path.basename(theirs), true]);
      }
      expect(swapped).toEqual(expect.arrayContaining([path.join('dist', 'app-config.json'), path.join('dist', 'favicon.svg')]));
      expect(fs.existsSync(path.join(releaseSrc, `${name}.exe`))).toBe(true);
      const pack = commands.filter((c) => /--prepackaged/.test(c.cmd)).pop();
      expect(pack.env.ELECTRON_BUILDER_COMPRESSION_LEVEL).toBe('3');
      expect(pack.env.DEBUG).toBeUndefined();
      expect(fs.existsSync(path.join(client, 'release', 'Client Setup 1.0.0.exe'))).toBe(true);
    }
    // The prebuilt app itself is untouched by the swaps.
    expect(fs.readFileSync(path.join(version.appDir, 'resources', 'app.asar.unpacked', 'dist', 'app-config.json'), 'utf8')).toBe(JSON.stringify({ theme: {}, modules: [] }));
    expect(fs.existsSync(path.join(version.appDir, 'POS System.exe'))).toBe(true);
    delete process.env.GENERATE_KEEP_UNPACKED;
  });

  it('by default the unpacked app is removed once the installer exists (285 MB per client)', async () => {
    const version = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    const client = makeClient('Lean', { theme: {} });
    await buildCache.packageClient({ projectPath: client, appDir: version.appDir, templateDir: template, run });
    expect(fs.existsSync(path.join(client, 'release-src'))).toBe(false);
    expect(fs.existsSync(path.join(client, 'release', 'Client Setup 1.0.0.exe'))).toBe(true);
  });

  it('a missing required client file stops the fast path', async () => {
    const version = await buildCache.ensureBuild({ templateDir: template, publicKeyPem: KEY, run, brand });
    const client = makeClient('No Config', {});
    fs.unlinkSync(path.join(client, 'public', 'app-config.json'));
    await expect(buildCache.packageClient({ projectPath: client, appDir: version.appDir, templateDir: template, run })).rejects.toThrow(/client file .*app-config\.json is missing/);
  });
});

describe('BuildSystemManager.executeCachedBuild', () => {
  it('falls back to the full build with one clear log line when the fast path fails', async () => {
    const BuildSystemManager = require('../../backend/utils/generators/BuildSystemManager');
    const client = makeClient('Fallback', {});
    const manager = new BuildSystemManager(client);
    const ensure = jest.spyOn(buildCache, 'ensureBuild').mockRejectedValue(new Error('disk full'));
    const full = jest.spyOn(manager, 'executeFullBuild').mockResolvedValue({ projectPath: client, built: 'full' });
    const logs = [];
    const { createLogger } = require('../../backend/utils/common/logger');
    const warn = jest.spyOn(Object.getPrototypeOf(createLogger('x')), 'warn').mockImplementation(function (m) { logs.push(m); });
    try {
      const stats = await manager.executeCachedBuild();
      expect(full).toHaveBeenCalledTimes(1);
      expect(stats.mode).toBe('full (fallback)');
      expect(stats.fallbackReason).toBe('disk full');
      expect(logs.join('\n')).toMatch(/\[GENERATE_MODE=cached\] fast path failed \(disk full\); falling back to the full build/);
    } finally {
      ensure.mockRestore();
      full.mockRestore();
      warn.mockRestore();
    }
  });
});
