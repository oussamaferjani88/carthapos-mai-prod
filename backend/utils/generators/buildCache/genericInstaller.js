/**
 * The generic installer: ONE installer per POS version, the same for every client
 * (SHIP_PLAN.md §14). It carries no licence and no client design; on first launch the POS
 * asks for the activation key and receives both (backend/src/services/activationService.js).
 *
 * Built from the prebuilt app of the build-once cache (buildCache.ensureBuild, keyed by the
 * template sources and the platform public key), with:
 *   - the shared config only: `security.licenseServerUrl`, where this build activates;
 *   - the generic product name "CarthaPOS";
 *   - electron-builder --prepackaged (NSIS), as for a client installer.
 *
 * Layout under the cache root (GENERATE_CACHE_DIR, default pos-template/.build-cache):
 *   <key>/generic/<installer>.exe
 *   <key>/generic/installer.json   written last: { file, key, serverUrl, sha256, size, builtAt }
 *   _locks/<key>-generic/          the cross-process lock around the one build
 *
 * Production (Render, Linux) cannot run NSIS: build it on Windows with
 * `node scripts/build-generic-installer.js` (or the CI workflow), publish the file, and set
 * GENERIC_INSTALLER_URL; the portal's download then points there.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const buildCache = require('./index');
const { withLock } = require('./fileLock');
const { safeRemove } = require('../../safeRemove');

const PRODUCT_NAME = 'CarthaPOS';
const isWindows = process.platform === 'win32';
const quote = (p) => `"${p}"`;
const bin = (templateDir, name) => path.join(templateDir, 'node_modules', '.bin', isWindows ? `${name}.cmd` : name);

/** The bundled config of the generic app: nothing client-specific, only the server. */
function genericAppConfig(serverUrl) {
  if (!serverUrl) throw new Error('generic installer: no licence server URL (LICENSE_SERVER_URL)');
  return {
    generic: true,
    theme: {},
    modules: [],
    security: { licenseServerUrl: serverUrl, licenseFileName: 'license.key', requireUSBLicense: false },
  };
}

/** The server URL baked into the generic installer. */
function licenseServerUrl() {
  const configured = process.env.LICENSE_SERVER_URL || process.env.API_PUBLIC_URL;
  if (configured) return configured;
  // Local testing: this backend, as the per-client generator already assumes
  // (ThemeCustomizer: LICENSE_SERVER_URL || http://localhost:3001). Production must set one.
  if (process.env.NODE_ENV === 'production') return null;
  return `http://localhost:${process.env.PORT || 3001}`;
}

function readInfo(dir) {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(dir, 'installer.json'), 'utf8'));
    return fs.existsSync(path.join(dir, info.file)) ? { ...info, path: path.join(dir, info.file) } : null;
  } catch {
    return null;
  }
}

/**
 * The newest built generic installer for `serverUrl`, or null. Does not build.
 * `key`: only an installer of that template version (buildCache key); an older one is
 * an app without the current template's code and must not be handed out.
 * @returns {{file: string, path: string, key: string, serverUrl: string, sha256: string, size: number, builtAt: string} | null}
 */
function findGenericInstaller(serverUrl = licenseServerUrl(), { key = null } = {}) {
  const root = buildCache.cacheRoot();
  if (!fs.existsSync(root)) return null;
  const found = fs.readdirSync(root)
    .filter((name) => !name.startsWith('_'))
    .map((name) => readInfo(path.join(root, name, 'generic')))
    .filter((info) => info && info.serverUrl === serverUrl && (!key || info.key === key))
    .sort((a, b) => String(b.builtAt).localeCompare(String(a.builtAt)));
  return found[0] || null;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** The template's package.json, renamed for the generic product. */
function genericPackageJson(templateDir) {
  const pkg = JSON.parse(fs.readFileSync(path.join(templateDir, 'package.json'), 'utf8'));
  const build = { ...(pkg.build || {}) };
  build.productName = PRODUCT_NAME;
  build.nsis = { ...(build.nsis || {}), shortcutName: PRODUCT_NAME };
  return { ...pkg, name: 'carthapos', productName: PRODUCT_NAME, build };
}

/** The project-relative files of the template's installer: its script, and the folder of its icon and pictures. */
function installerResources(pkg) {
  const nsis = (pkg.build && pkg.build.nsis) || {};
  return ['include', 'script', 'license', 'installerIcon', 'uninstallerIcon', 'installerHeader', 'installerHeaderIcon', 'installerSidebar', 'uninstallerSidebar']
    .map((field) => nsis[field])
    .filter((value) => typeof value === 'string' && value && !path.isAbsolute(value))
    // The script takes more files of that folder than the settings name.
    .map((value) => value.split(/[\\/]/)[0])
    .filter((value, i, all) => all.indexOf(value) === i);
}

/**
 * The generic installer for the CURRENT template version, built once if missing.
 * @returns {Promise<{file, path, key, serverUrl, sha256, size, builtAt, hit: boolean}>}
 */
async function ensureGenericInstaller({ publicKeyPem, serverUrl = licenseServerUrl(), templateDir = buildCache.TEMPLATE_PATH, run, log = () => {} }) {
  const config = genericAppConfig(serverUrl);
  const version = await buildCache.ensureBuild({ templateDir, publicKeyPem, run, log });
  const root = buildCache.cacheRoot();
  const dir = path.join(root, version.key, 'generic');
  const existing = readInfo(dir);
  if (existing && existing.serverUrl === serverUrl) return { ...existing, hit: true };

  return withLock(path.join(root, '_locks', `${version.key}-generic`), async () => {
    const again = readInfo(dir);
    if (again && again.serverUrl === serverUrl) return { ...again, hit: true };

    const work = path.join(root, '_work', `generic-${version.key}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
    const releaseSrc = path.join(work, 'release-src', 'win-unpacked');
    try {
      fs.mkdirSync(work, { recursive: true });
      const pkg = genericPackageJson(templateDir);
      fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify(pkg, null, 2));
      // Files the NSIS config names, relative to the project (e.g. nsis.include).
      for (const resource of installerResources(pkg)) {
        const from = path.join(templateDir, resource);
        if (fs.existsSync(from)) fs.cpSync(from, path.join(work, resource), { recursive: true });
      }

      await buildCache.copyPrebuiltApp({ run, appDir: version.appDir, dest: releaseSrc });
      const exe = fs.readdirSync(releaseSrc).find((f) => f.toLowerCase().endsWith('.exe'));
      if (exe && exe !== `${PRODUCT_NAME}.exe`) fs.renameSync(path.join(releaseSrc, exe), path.join(releaseSrc, `${PRODUCT_NAME}.exe`));
      const configPath = path.join(releaseSrc, 'resources', 'app.asar.unpacked', 'dist', 'app-config.json');
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

      const electronVersion = JSON.parse(fs.readFileSync(path.join(templateDir, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
      await run('generic installer - electron-builder (prepackaged)',
        `${quote(bin(templateDir, 'electron-builder'))} --win --x64 --prepackaged ${quote(releaseSrc)} --publish=never -c.electronVersion=${electronVersion}`,
        { cwd: work, env: buildCache.builderEnv(), shell: true, timeout: 1200000 });

      const releaseDir = path.join(work, 'release');
      const built = fs.existsSync(releaseDir) && fs.readdirSync(releaseDir).find((f) => f.toLowerCase().endsWith('.exe'));
      if (!built) throw new Error('generic installer: electron-builder produced no installer');

      const file = `${PRODUCT_NAME}-Setup-${pkg.version}-${version.key.slice(0, 8)}.exe`;
      fs.mkdirSync(dir, { recursive: true });
      fs.renameSync(path.join(releaseDir, built), path.join(dir, file));
      const stat = fs.statSync(path.join(dir, file));
      const info = { file, key: version.key, serverUrl, version: pkg.version, sha256: sha256(path.join(dir, file)), size: stat.size, builtAt: new Date().toISOString() };
      fs.writeFileSync(path.join(dir, 'installer.json'), JSON.stringify(info, null, 1));
      log(`generic installer built: ${file} (${Math.round(stat.size / 1048576)} MB)`);
      return { ...info, path: path.join(dir, file), hit: false };
    } finally {
      try {
        safeRemove(work, { root: path.join(root, '_work'), retries: 20, retryDelayMs: 500 });
      } catch (error) {
        log(`generic installer: could not remove the workspace ${work}: ${error.message}`);
      }
    }
  });
}

module.exports = { ensureGenericInstaller, findGenericInstaller, genericAppConfig, genericPackageJson, installerResources, licenseServerUrl, PRODUCT_NAME };
