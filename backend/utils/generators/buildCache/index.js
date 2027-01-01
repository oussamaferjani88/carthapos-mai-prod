/**
 * Build ONCE per template version, swap per client (GENERATION_SPEED.md, Parts 2-3).
 *
 * ensureBuild(): the prebuilt app (electron-builder --dir output, "win-unpacked") for the
 * current template version, built at most once across processes:
 *   cache key  buildCache/cacheKey.js (template sources incl. the vendored pos-ui and
 *              package-lock.json, Electron and electron-builder versions, the platform
 *              licence public key, CACHE_FORMAT)
 *   location   GENERATE_CACHE_DIR, default pos-template/.build-cache:
 *                <key>/win-unpacked/   the prebuilt app
 *                <key>/ready.json      written last: its presence means "complete"
 *                <key>/leases/         one file per job copying from this version
 *                _locks/<key>/         the cross-process build lock (buildCache/fileLock.js)
 *                _work/<key>-<id>/     one private workspace per build (never shared)
 *   build      template sources copied (robocopy, junctions excluded), node_modules
 *              LINKED (a junction to pos-template/node_modules: no 700 MB copy; removed
 *              as a link by safeRemove), the platform key and a placeholder
 *              app-config.json written, vite build, electron-builder --dir, the result
 *              moved into place, ready.json written, the workspace removed.
 *   eviction   after a new version is built, every older version beyond the newest
 *              GENERATE_CACHE_KEEP (default 2) is removed unless a job holds a lease on it.
 *
 * packageClient(): the client's installer from the prebuilt app: the app copied into the
 * job's own folder, the client files swapped in (app-config.json with the layout, the
 * modules and the signed licence; the favicons; the embedded key, identical to the
 * baked one), the exe renamed to the client's productName, then
 * electron-builder --prepackaged (NSIS) with the template's own electron-builder binary.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const { computeCacheKey } = require('./cacheKey');
const { withLock } = require('./fileLock');
const { createLimiter } = require('./limiter');
const { brandExe } = require('./brandExe');
const { safeRemove } = require('../../safeRemove');

const TEMPLATE_PATH = path.join(__dirname, '..', '..', '..', '..', 'pos-template');
const cacheRoot = () => path.resolve(process.env.GENERATE_CACHE_DIR || path.join(TEMPLATE_PATH, '.build-cache'));
const keep = () => Math.max(1, Number(process.env.GENERATE_CACHE_KEEP) || 2);
const isWindows = process.platform === 'win32';

/** electron-builder without DEBUG logging (piping it cost about 10 s per installer). */
function builderEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!process.env.GENERATE_BUILDER_DEBUG) delete env.DEBUG;
  return env;
}

/**
 * The 7-Zip level of the per-client installer (GENERATION_SPEED.md: level 3 took 27.7 s
 * and 68 CPU-s against 57.4 s and 213 CPU-s for electron-builder's "normal", for a
 * 15 % larger installer). GENERATE_COMPRESSION_LEVEL=0..9; "default" keeps electron-builder's.
 */
const compressionLevel = () => {
  const value = process.env.GENERATE_COMPRESSION_LEVEL ?? '3';
  return value === 'default' ? null : String(Math.max(0, Math.min(9, Number(value) || 0)));
};

/** At most GENERATE_MAX_PACKAGING (default 2) client installers packaged at once in this process. */
const packagingLimiter = createLimiter(process.env.GENERATE_MAX_PACKAGING || 2);

/** The template's own CLI binaries (no npx resolution or download per request). */
const bin = (templateDir, name) => path.join(templateDir, 'node_modules', '.bin', isWindows ? `${name}.cmd` : name);
const quote = (p) => `"${p}"`;

/** The client-specific files swapped into the prebuilt app, relative to app.asar.unpacked. */
const CLIENT_FILES = Object.freeze([
  { project: path.join('public', 'app-config.json'), unpacked: path.join('dist', 'app-config.json'), required: true },
  { project: path.join('src', 'electron', 'license', 'embeddedPublicKey.cjs'), unpacked: path.join('src', 'electron', 'license', 'embeddedPublicKey.cjs'), required: true },
  { project: path.join('public', 'favicon.ico'), unpacked: path.join('dist', 'favicon.ico'), required: false },
  { project: path.join('public', 'favicon.svg'), unpacked: path.join('dist', 'favicon.svg'), required: false },
]);

function readyInfo(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'ready.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** Copies a folder (robocopy on Windows: multi-threaded; junctions excluded, never followed). */
async function copyTree(run, name, src, dest, { exclude = [] } = {}) {
  fs.mkdirSync(dest, { recursive: true });
  if (isWindows) {
    const xd = exclude.length ? ` /XD ${exclude.map((d) => quote(d)).join(' ')}` : '';
    await run(name, `robocopy ${quote(src)} ${quote(dest)} /E /XJ /NFL /NDL /NJH /NJS /NP /MT:16${xd}`, { shell: true, okExitCodes: [0, 1, 2, 3, 4, 5, 6, 7] });
    return;
  }
  const skip = new Set(exclude);
  fs.cpSync(src, dest, { recursive: true, filter: (p) => !skip.has(path.basename(p)) && !fs.lstatSync(p).isSymbolicLink() });
}

/** The packages the app's main process loads: those build.files takes from node_modules. */
function packagedModules(templateDir) {
  const pkg = JSON.parse(fs.readFileSync(path.join(templateDir, 'package.json'), 'utf8'));
  return ((pkg.build && pkg.build.files) || [])
    .map((pattern) => /^node_modules\/((?:@[^/*]+\/)?[^/*]+)\//.exec(pattern))
    .filter(Boolean)
    .map((match) => match[1]);
}

/**
 * Those of `names` the built app.asar does not hold. electron-builder leaves out, without
 * an error, a package it cannot trace from package.json (node_modules is a junction here,
 * so only direct dependencies are traced for sure); the POS then crashes at its first start.
 */
function missingModules(asarFile, names) {
  if (!names.length) return [];
  const fd = fs.openSync(asarFile, 'r');
  try {
    const size = Buffer.alloc(16);
    fs.readSync(fd, size, 0, 16, 0);
    const header = Buffer.alloc(size.readUInt32LE(12));
    fs.readSync(fd, header, 0, header.length, 16);
    const root = JSON.parse(header.toString('utf8'));
    return names.filter((name) => !['node_modules', ...name.split('/')]
      .reduce((node, part) => node && node.files && node.files[part], root));
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Moves a folder that was just written. Windows refuses while a virus scanner reads one of
 * its files (the program, whose icon we have just changed): waits for it, a minute at most.
 */
async function moveFolder(from, to, { tries = 60, waitMs = 1000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return attempt;
    } catch (error) {
      if (attempt >= tries || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

async function buildVersion({ templateDir, key, info, publicKeyPem, run, log, brand }) {
  const root = cacheRoot();
  const workRoot = path.join(root, '_work');
  const work = path.join(workRoot, `${key}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  const t0 = Date.now();
  try {
    await copyTree(run, 'build cache - copy template sources', templateDir, work, {
      exclude: ['node_modules', 'dist', 'release', 'release-src', '.shell-cache', '.build-cache', 'generated-pos', '.git'],
    });
    // node_modules is linked, not copied (700 MB): a junction to the template's. Cleanup
    // removes it as a link (safeRemove), never its target.
    try {
      fs.symlinkSync(path.join(templateDir, 'node_modules'), path.join(work, 'node_modules'), isWindows ? 'junction' : 'dir');
    } catch (error) {
      log(`build cache: could not link node_modules (${error.code}); copying it instead`);
      await copyTree(run, 'build cache - copy node_modules', path.join(templateDir, 'node_modules'), path.join(work, 'node_modules'));
    }
    // The shared, non-client files: the platform public key and a placeholder config (it
    // must exist so electron-builder registers dist/app-config.json as unpacked).
    const keyFile = path.join(work, 'src', 'electron', 'license', 'embeddedPublicKey.cjs');
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, `// Written by the CarthaPOS generator: the licence-signing public key this POS trusts.\nmodule.exports = ${JSON.stringify(publicKeyPem)};\n`, 'utf8');
    fs.mkdirSync(path.join(work, 'public'), { recursive: true });
    fs.writeFileSync(path.join(work, 'public', 'app-config.json'), JSON.stringify({ theme: {}, modules: [] }), 'utf8');

    const env = { ...process.env, NODE_ENV: 'production' };
    await run('build cache - vite build', `${quote(bin(templateDir, 'vite'))} build --mode production`, { cwd: work, env, shell: true, timeout: 600000 });
    await run('build cache - electron-builder --dir', `${quote(bin(templateDir, 'electron-builder'))} --win --x64 --dir --publish=never`, { cwd: work, env: builderEnv(), shell: true, timeout: 1200000 });

    const built = path.join(work, 'release', 'win-unpacked');
    for (const must of [path.join('resources', 'app.asar'), path.join('resources', 'app.asar.unpacked', 'dist', 'app-config.json')]) {
      if (!fs.existsSync(path.join(built, must))) throw new Error(`build cache: the build did not produce ${must}`);
    }
    const missing = missingModules(path.join(built, 'resources', 'app.asar'), packagedModules(templateDir));
    if (missing.length) throw new Error(`build cache: the packaged app lacks ${missing.join(', ')}; it would not start (list it in the dependencies of pos-template/package.json)`);
    brand({ templateDir, appDir: built });
    const versionDir = path.join(root, key);
    fs.mkdirSync(versionDir, { recursive: true });
    if (fs.existsSync(path.join(versionDir, 'win-unpacked'))) safeRemove(path.join(versionDir, 'win-unpacked'), { root, retries: 10 });
    await moveFolder(built, path.join(versionDir, 'win-unpacked'));
    const buildMs = Date.now() - t0;
    fs.writeFileSync(path.join(versionDir, 'ready.json'), JSON.stringify({ ...info, builtAt: new Date().toISOString(), buildMs, host: os.hostname() }, null, 1));
    return buildMs;
  } finally {
    try {
      safeRemove(work, { root: workRoot, retries: 20, retryDelayMs: 500 });
    } catch (error) {
      log(`build cache: could not remove the workspace ${work}: ${error.message}`);
    }
  }
}

/** Removes old versions beyond the newest `keep()` ones, except `current` and any with a live lease. */
function evict(current, log = () => {}) {
  const root = cacheRoot();
  if (!fs.existsSync(root)) return [];
  const versions = fs.readdirSync(root)
    .filter((name) => !name.startsWith('_'))
    .map((name) => ({ name, dir: path.join(root, name), info: readyInfo(path.join(root, name)) }))
    .filter((v) => v.info)
    .sort((a, b) => String(b.info.builtAt).localeCompare(String(a.info.builtAt)));
  const removed = [];
  for (const v of versions.slice(keep())) {
    if (v.name === current) continue;
    const leases = path.join(v.dir, 'leases');
    if (fs.existsSync(leases) && fs.readdirSync(leases).length > 0) continue;
    try {
      safeRemove(path.join(v.dir, 'ready.json'), { root });
      safeRemove(v.dir, { root, retries: 10 });
      removed.push(v.name);
      log(`build cache: evicted ${v.name}`);
    } catch (error) {
      log(`build cache: could not evict ${v.name}: ${error.message}`);
    }
  }
  return removed;
}

/**
 * The prebuilt app for the current template version, built once if missing.
 * @returns {Promise<{ key: string, appDir: string, hit: boolean, waitedMs: number, buildMs: number }>}
 */
async function ensureBuild({ templateDir = TEMPLATE_PATH, publicKeyPem, run, log = () => {}, brand = brandExe }) {
  if (!publicKeyPem) throw new Error('build cache: no licence public key to bake into the shared build');
  const info = computeCacheKey(templateDir, { publicKeyPem });
  const root = cacheRoot();
  const versionDir = path.join(root, info.key);
  if (readyInfo(versionDir)) return { key: info.key, appDir: path.join(versionDir, 'win-unpacked'), hit: true, waitedMs: 0, buildMs: 0 };
  let waited = false;
  return withLock(path.join(root, '_locks', info.key), async (lock) => {
    // Another request may have built it while this one waited for the lock.
    if (readyInfo(versionDir)) return { key: info.key, appDir: path.join(versionDir, 'win-unpacked'), hit: true, waitedMs: lock.waitedMs, buildMs: 0, waited };
    log(`build cache: version ${info.key} not built yet (${info.files} template files, Electron ${info.electron}); building it once`);
    const buildMs = await buildVersion({ templateDir, key: info.key, info, publicKeyPem, run, log, brand });
    evict(info.key, log);
    return { key: info.key, appDir: path.join(versionDir, 'win-unpacked'), hit: false, waitedMs: lock.waitedMs, buildMs };
  }, { onWait: () => { waited = true; log(`build cache: another request is building version ${info.key}; waiting for it`); } });
}

/** A lease on a version while a job copies from it (eviction skips leased versions). */
function takeLease(appDir) {
  const leases = path.join(path.dirname(appDir), 'leases');
  fs.mkdirSync(leases, { recursive: true });
  const file = path.join(leases, `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.writeFileSync(file, '');
  return () => { try { fs.unlinkSync(file); } catch { /* gone */ } };
}

/** Copy the prebuilt app into `dest` under a lease (eviction skips it meanwhile). */
async function copyPrebuiltApp({ run, appDir, dest }) {
  const release = takeLease(appDir);
  try {
    await copyTree(run, 'build cache - copy prebuilt app', appDir, dest);
  } finally {
    release();
  }
}

/**
 * The client's installer from the prebuilt app.
 * @returns {Promise<{ releaseSrc: string, swapped: string[] }>}
 */
async function packageClient({ projectPath, appDir, templateDir = TEMPLATE_PATH, run, log = () => {} }) {
  const releaseSrcParent = path.join(projectPath, 'release-src');
  const releaseSrc = path.join(releaseSrcParent, 'win-unpacked');
  safeRemove(releaseSrcParent, { root: projectPath, retries: 5 });
  await copyPrebuiltApp({ run, appDir, dest: releaseSrc });

  // The exe is named after the client's productName (the NSIS script looks for it).
  const pkg = JSON.parse(fs.readFileSync(path.join(projectPath, 'package.json'), 'utf8'));
  const productName = pkg.build && pkg.build.productName;
  const exe = fs.readdirSync(releaseSrc).find((f) => f.toLowerCase().endsWith('.exe'));
  if (productName && exe && exe !== `${productName}.exe`) fs.renameSync(path.join(releaseSrc, exe), path.join(releaseSrc, `${productName}.exe`));

  const swapped = [];
  for (const file of CLIENT_FILES) {
    const from = path.join(projectPath, file.project);
    const to = path.join(releaseSrc, 'resources', 'app.asar.unpacked', file.unpacked);
    if (!fs.existsSync(from)) {
      if (file.required) throw new Error(`build cache: the client file ${file.project} is missing`);
      continue;
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    swapped.push(file.unpacked);
  }

  const electronVersion = JSON.parse(fs.readFileSync(path.join(templateDir, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
  const level = compressionLevel();
  await packagingLimiter.run(() => run('build cache - electron-builder (prepackaged installer)',
    `${quote(bin(templateDir, 'electron-builder'))} --win --x64 --prepackaged ${quote(releaseSrc)} --publish=never -c.electronVersion=${electronVersion}`,
    { cwd: projectPath, env: builderEnv(level ? { ELECTRON_BUILDER_COMPRESSION_LEVEL: level } : {}), shell: true, timeout: 1200000 }));
  log(`build cache: client installer packaged (${swapped.length} client files swapped)`);
  // The unpacked app was only needed to build the installer (285 MB per client); the real
  // runs keep it (GENERATE_KEEP_UNPACKED=1) to launch exactly what the installer carries.
  if (!process.env.GENERATE_KEEP_UNPACKED) safeRemove(releaseSrcParent, { root: projectPath, retries: 10 });
  return { releaseSrc, swapped };
}

module.exports = { ensureBuild, moveFolder, missingModules, packagedModules, packageClient, copyPrebuiltApp, evict, cacheRoot, CLIENT_FILES, TEMPLATE_PATH, builderEnv, compressionLevel, packagingLimiter };
