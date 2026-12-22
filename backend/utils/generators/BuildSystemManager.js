const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { createLogger } = require('../common/logger');
const perfLogger = require('./PerfLogger');
const { safeRemove } = require('../safeRemove');
const buildCache = require('./buildCache');
const { builderEnv } = buildCache;
const { fullBuildLimiter } = require('./buildCache/limiter');
const { getPublicKey } = require('../../src/services/license/keys');

const logger = createLogger('BuildSystemManager');

const TEMPLATE_PATH = path.join(__dirname, '../../../pos-template');
const SHELL_CACHE_ROOT = path.join(TEMPLATE_PATH, '.shell-cache');
const SHELL_BUILD_WORKDIR = path.join(SHELL_CACHE_ROOT, '_building');

// Directories/files that never affect the compiled shell (build scratch space,
// or content generation always overwrites per-client) - excluded from the cache key.
const SHELL_HASH_EXCLUDE_DIRS = new Set(['node_modules', 'dist', 'release', 'release-src', '.shell-cache', '.build-cache', 'generated-pos']);
const SHELL_HASH_EXCLUDE_FILES = new Set(['app-config.json', 'favicon.ico', 'favicon.svg']);

class BuildSystemManager {
  constructor(projectPath, options = {}) {
    this.projectPath = projectPath;
    this.options = options;
    this._hasNodeModules = false;
  }

  /**
   * Run robocopy, treating exit codes 0-7 (informational: files copied,
   * extra files, mismatched, etc.) as success per robocopy convention.
   */
  /** robocopy (exit codes 0-7 are success), without blocking the event loop. */
  async _robocopy(name, src, dest, extraArgs = '') {
    const cmd = `robocopy "${src}" "${dest}" /E /NFL /NDL /NJH /NJS /MT:16 ${extraArgs}`.trim();
    await perfLogger.measureCommand(name, cmd, { timeout: 300000, okExitCodes: [0, 1, 2, 3, 4, 5, 6, 7] });
  }

  /** The template's own CLI (vite, electron-builder): no npx lookup or download per request. */
  _templateBin(name) {
    return `"${path.join(TEMPLATE_PATH, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name)}"`;
  }

  async cleanNpmCache() {
    logger.info('Cleaning npm cache to free up disk space on C:');
    try {
      perfLogger.measureSync('npm cache clean', 'npm cache clean --force', {
        timeout: 60000, stdio: 'pipe'
      });
      logger.info('✓ npm cache cleaned successfully');
    } catch (error) {
      logger.warn('Could not clean npm cache:', error.message);
    }
  }

  async installDependencies() {
    logger.info('Installing npm dependencies');
    const projectPath = this.projectPath;
    const targetNodeModules = path.join(projectPath, 'node_modules');
    const isWindows = process.platform === 'win32';
    const templatePath = path.join(__dirname, '../../../pos-template');
    const templateNodeModules = path.join(templatePath, 'node_modules');

    // Check if node_modules already exists in target
    const targetExists = fs.existsSync(targetNodeModules);
    let targetCount = 0;
    if (targetExists) {
      targetCount = fs.readdirSync(targetNodeModules).length;
    }

    logger.info(`Target node_modules: ${targetExists} (${targetCount} items)`);

    if (targetExists && targetCount > 100) {
      logger.info('node_modules already exists - skipping install');
      this._hasNodeModules = true;
      return;
    }

    if (!isWindows) {
      await perfLogger.measureCommand('npm ci', 'npm ci --legacy-peer-deps', {
        cwd: projectPath, timeout: 600000
      });
      return;
    }

    // A junction or symlink is removed as a link, never followed (safeRemove).
    safeRemove(targetNodeModules, { root: projectPath, retries: 5 });

    if (!fs.existsSync(templateNodeModules)) {
      throw new Error(`Template node_modules not found at: ${templateNodeModules}`);
    }

    // Link the template's node_modules (a junction) instead of copying 700 MB per client
    // (GENERATION_SPEED.md: 15-22 s and 1.27 GB per client). Every cleanup goes through
    // safeRemove, which removes the junction as a link. GENERATE_LINK_NODE_MODULES=false
    // keeps the copy.
    let linked = false;
    if (process.env.GENERATE_LINK_NODE_MODULES !== 'false') {
      try {
        await perfLogger.measure('link node_modules (junction)', async () => {
          fs.symlinkSync(templateNodeModules, targetNodeModules, 'junction');
        });
        linked = true;
      } catch (error) {
        logger.warn(`Could not link node_modules (${error.code || error.message}); copying it instead`);
      }
    }

    if (!linked) {
      if (!fs.existsSync(targetNodeModules)) {
        fs.mkdirSync(targetNodeModules, { recursive: true });
      }
      // Use robocopy to copy node_modules from template (multi-threaded, ~20-30s)
      await this._robocopy('copy node_modules (robocopy)', templateNodeModules, targetNodeModules);
    }

    // Verify critical packages
    const criticalPackages = ['@vitejs/plugin-react', 'vite', 'electron', 'react', 'react-dom'];
    const missingPackages = criticalPackages.filter(pkg => {
      return !fs.existsSync(path.join(targetNodeModules, pkg));
    });

    if (missingPackages.length > 0) {
      logger.error(`Missing critical packages: ${missingPackages.join(', ')} - falling back to npm ci`);
      await perfLogger.measureCommand('npm ci (fallback)', 'npm ci --legacy-peer-deps', {
        cwd: projectPath, timeout: 600000
      });
    }
  }

  /**
   * Hash of everything that affects the compiled shell (source, electron/preload
   * .cjs files, build config) - excludes node_modules and anything generation
   * writes per-client (app-config.json, favicon.*, license.key). Used to decide
   * whether the cached shell needs rebuilding.
   */
  computeShellCacheKey() {
    const hash = crypto.createHash('sha256');

    const walk = (dir, relBase) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        if (entry.isDirectory()) {
          if (SHELL_HASH_EXCLUDE_DIRS.has(entry.name)) continue;
          walk(path.join(dir, entry.name), `${relBase}${entry.name}/`);
        } else if (entry.isFile()) {
          if (SHELL_HASH_EXCLUDE_FILES.has(entry.name)) continue;
          hash.update(`${relBase}${entry.name}\0`);
          hash.update(fs.readFileSync(path.join(dir, entry.name)));
        }
      }
    };

    walk(TEMPLATE_PATH, '');
    return hash.digest('hex').slice(0, 16);
  }

  /**
   * Return the cached compiled shell for the current pos-template source,
   * building it first if this is the first generation since a template change.
   * This is the only place vite build + full electron-builder packaging still
   * run - once per template version, not once per client.
   */
  async ensureShellCache() {
    const cacheKey = this.computeShellCacheKey();
    const cacheDir = path.join(SHELL_CACHE_ROOT, cacheKey, 'win-unpacked');
    const marker = path.join(cacheDir, 'resources', 'app.asar');

    if (fs.existsSync(marker)) {
      logger.info(`Shell cache hit: ${cacheKey}`);
      return cacheDir;
    }

    logger.info(`Shell cache miss: ${cacheKey} - building shell (only happens when pos-template source changes)`);
    await this._buildShell(cacheDir);
    return cacheDir;
  }

  async _buildShell(cacheDir) {
    fs.mkdirSync(SHELL_BUILD_WORKDIR, { recursive: true });

    // Sync template source into the persistent build workspace (re-syncing an
    // existing workspace is fast - robocopy only touches changed files).
    await this._robocopy('shell cache - sync template source', TEMPLATE_PATH, SHELL_BUILD_WORKDIR,
      '/XD node_modules dist release release-src .shell-cache .build-cache generated-pos');

    // Reuse node_modules from the template rather than a fresh install.
    const workNodeModules = path.join(SHELL_BUILD_WORKDIR, 'node_modules');
    const templateNodeModules = path.join(TEMPLATE_PATH, 'node_modules');
    if (!fs.existsSync(workNodeModules) || fs.readdirSync(workNodeModules).length < 100) {
      await this._robocopy('shell cache - sync node_modules', templateNodeModules, workNodeModules);
    }

    // Placeholder app-config.json: its CONTENT is irrelevant (always overwritten
    // per client by packageFromCachedShell), but it must exist now so the asar
    // build registers dist/app-config.json as an unpacked path - only then can
    // the loose file's bytes be swapped later without repacking the asar.
    const publicDir = path.join(SHELL_BUILD_WORKDIR, 'public');
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(publicDir, 'app-config.json'), JSON.stringify({ theme: {}, modules: [] }), 'utf8');

    await perfLogger.measureCommand('shell cache - vite build', 'npx vite build --mode production', {
      cwd: SHELL_BUILD_WORKDIR, timeout: 300000,
      env: { ...process.env, NODE_ENV: 'production' }
    });

    await perfLogger.measureCommand('shell cache - electron-builder --dir', 'npx electron-builder --win --x64 --dir', {
      cwd: SHELL_BUILD_WORKDIR, timeout: 1200000,
      env: builderEnv()
    });

    const builtDir = path.join(SHELL_BUILD_WORKDIR, 'release', 'win-unpacked');
    if (!fs.existsSync(path.join(builtDir, 'resources', 'app.asar'))) {
      throw new Error('Shell cache build did not produce resources/app.asar');
    }

    fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
    await this._robocopy('shell cache - persist to cache', builtDir, cacheDir);

    logger.info(`Shell cache built: ${path.basename(path.dirname(cacheDir))}`);
  }

  /**
   * Fast per-client path: reuse the cached compiled shell (built once per
   * pos-template version, see ensureShellCache) instead of running vite build
   * + full electron-builder packaging for every client. Only the config file
   * differs per client, so only that gets swapped (plus the exe stub renamed
   * to match this client's productName - NSIS's generated install/shortcut
   * script expects "<productName>.exe" to exist, and since the shell was
   * packaged under pos-template's own generic name, that filename wouldn't
   * exist without this rename, breaking "Run after install" and shortcuts)
   * before wrapping the already-packed app in an NSIS installer via
   * --prepackaged (skips node_modules resolution and asar packing entirely).
   *
   * Known trade-off: the exe's internal VERSIONINFO resource (Task Manager's
   * "Description" column, right-click Properties) still shows the name baked
   * in at shell-build time - only the filename itself is corrected. Fully
   * fixing that needs rcedit-based resource patching, deliberately left out
   * for now given the added risk for a cosmetic-only remainder.
   */
  async packageFromCachedShell() {
    const cacheDir = await this.ensureShellCache();

    const releaseSrcParent = path.join(this.projectPath, 'release-src');
    const releaseSrc = path.join(releaseSrcParent, 'win-unpacked');
    safeRemove(releaseSrcParent, { root: this.projectPath, retries: 5 });
    fs.mkdirSync(releaseSrcParent, { recursive: true });

    await this._robocopy('copy cached shell', cacheDir, releaseSrc);
    this._renameExeToProductName(releaseSrc);

    // Swap in this client's config, written earlier in the pipeline by
    // ThemeCustomizer.updateAppConfig() (contains theme, modules, and the
    // embedded signed license for MACHINE-bound activation).
    const clientConfigPath = path.join(this.projectPath, 'public', 'app-config.json');
    const unpackedConfigPath = path.join(releaseSrc, 'resources', 'app.asar.unpacked', 'dist', 'app-config.json');
    if (fs.existsSync(clientConfigPath)) {
      fs.mkdirSync(path.dirname(unpackedConfigPath), { recursive: true });
      fs.copyFileSync(clientConfigPath, unpackedConfigPath);
    } else {
      logger.warn('No public/app-config.json found to swap into cached shell - installer will ship with placeholder config');
    }

    // The shell is built from pos-template, whose licence public key is a null
    // placeholder: swap in the key ThemeCustomizer.writeEmbeddedPublicKey() wrote
    // (src/electron/** is unpacked, so the file is replaced without repacking).
    const keyModule = path.join('src', 'electron', 'license', 'embeddedPublicKey.cjs');
    const clientKeyPath = path.join(this.projectPath, keyModule);
    if (fs.existsSync(clientKeyPath)) {
      const unpackedKeyPath = path.join(releaseSrc, 'resources', 'app.asar.unpacked', keyModule);
      fs.mkdirSync(path.dirname(unpackedKeyPath), { recursive: true });
      fs.copyFileSync(clientKeyPath, unpackedKeyPath);
    } else {
      logger.warn('No embedded licence public key found - the installed POS will refuse every licence');
    }

    const electronVersion = this._getInstalledElectronVersion();

    // The template's own electron-builder: the client folder has no node_modules, so
    // `npx electron-builder` resolved (and could download) it on every request.
    await perfLogger.measureCommand('electron-builder (prepackaged)',
      `${this._templateBin('electron-builder')} --win --x64 --prepackaged "${releaseSrc}" --publish=never -c.electronVersion=${electronVersion}`,
      {
        cwd: this.projectPath, timeout: 1200000,
        env: builderEnv()
      }
    );

    const installerPath = this.findExecutable();
    if (installerPath) {
      logger.info(`Installer found: ${installerPath}`);
    }
  }

  /**
   * Rename the win-unpacked exe stub to "<productName>.exe" so it matches
   * what the NSIS script --prepackaged is about to generate (from this
   * client's own package.json) will look for.
   */
  _renameExeToProductName(releaseSrc) {
    const packageJsonPath = path.join(this.projectPath, 'package.json');
    const productName = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).build?.productName;
    if (!productName) {
      logger.warn('No build.productName in package.json - skipping exe rename, installer shortcut may not resolve');
      return;
    }

    const currentExe = fs.readdirSync(releaseSrc).find(f => f.endsWith('.exe'));
    if (!currentExe) {
      logger.warn(`No .exe found directly in ${releaseSrc} - skipping rename`);
      return;
    }

    const targetName = `${productName}.exe`;
    if (currentExe === targetName) return;

    fs.renameSync(path.join(releaseSrc, currentExe), path.join(releaseSrc, targetName));
    logger.info(`Renamed ${currentExe} -> ${targetName}`);
  }

  _getInstalledElectronVersion() {
    const electronPkgPath = path.join(TEMPLATE_PATH, 'node_modules', 'electron', 'package.json');
    return JSON.parse(fs.readFileSync(electronPkgPath, 'utf8')).version;
  }

  async buildElectronApp() {
    logger.info('Building Electron application');
    const isWindows = process.platform === 'win32';

    if (!isWindows) {
      logger.warn('Running on Linux - attempting Windows build via Wine');
      process.env.WINEPREFIX = '/tmp/.wine';
      process.env.WINEARCH = 'win64';
    }

    // 3. Vite build
    await perfLogger.measureCommand('vite build', 'npx vite build --mode production', {
      cwd: this.projectPath,
      timeout: 300000,
      env: { ...process.env, NODE_ENV: 'production' }
    });

    const distPath = path.join(this.projectPath, 'dist');
    if (fs.existsSync(distPath)) {
      const distFiles = fs.readdirSync(distPath);
      logger.info(`Vite output: ${distFiles.length} files in dist/`);
    }

    // 4-10. electron-builder
    // No DEBUG logging unless GENERATE_BUILDER_DEBUG is set (GENERATION_SPEED.md: piping
    // electron-builder's debug output cost about 10 s per installer).
    const env = builderEnv();
    if (!isWindows) env.USE_SYSTEM_FPM = 'true';

    // Use --dir for dev builds (fast), full installer for release builds
    const buildFlags = this.options?.releaseBuild ? '--win --x64 --publish=never' : '--win --x64 --dir';

    await perfLogger.measureCommand('electron-builder', `npx electron-builder ${buildFlags}`, {
      cwd: this.projectPath,
      timeout: 1200000,
      env
    });

    // For full builds, find and log the installer
    const installerPath = this.findExecutable();
    if (installerPath) {
      logger.info(`Installer found: ${installerPath}`);
    }
  }

  async cleanupBuildDirectories() {
    logger.info('Cleaning up build directories');
    const dirsToClean = [
      'dist', 'release', 'release-src', 'temp-build',
      'coverage'
    ];

    for (const dir of dirsToClean) {
      try {
        safeRemove(path.join(this.projectPath, dir), { root: this.projectPath, retries: 5 });
      } catch (error) {
        logger.warn(`Could not clean ${dir}: ${error.message}`);
      }
    }

    try {
      perfLogger.measureSync('npm cache clean', 'npm cache clean --force', {
        timeout: 60000, stdio: 'pipe', throws: false
      });
    } catch { }
  }

  findExecutable() {
    logger.info('Looking for generated executable');
    const searchPaths = [
      path.join(this.projectPath, 'dist'),
      path.join(this.projectPath, 'release'),
      path.join(this.projectPath, 'out')
    ];

    for (const searchPath of searchPaths) {
      if (fs.existsSync(searchPath)) {
        const files = fs.readdirSync(searchPath);
        const exeFile = files.find(file => file.endsWith('.exe'));
        if (exeFile) {
          const execPath = path.join(searchPath, exeFile);
          const stat = fs.statSync(execPath);
          logger.info(`Executable: ${execPath} (${Math.round(stat.size / 1024 / 1024)} MB)`);
          return execPath;
        }
      }
    }
    logger.warn('No executable file found');
    return null;
  }

  async validateBuildEnvironment() {
    logger.info('Validating build environment');
    const packageJsonPath = path.join(this.projectPath, 'package.json');
    if (!fs.existsSync(packageJsonPath)) {
      throw new Error('package.json not found in project directory');
    }

    const nodeModulesPath = path.join(this.projectPath, 'node_modules');
    if (!fs.existsSync(nodeModulesPath)) {
      logger.warn('node_modules not found before build');
    }

    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    const requiredScripts = ['build:electron', 'build'];
    const missingScripts = requiredScripts.filter(s => !packageJson.scripts?.[s]);
    if (missingScripts.length > 0) {
      logger.warn(`Missing build scripts: ${missingScripts.join(', ')}`);
    }

    logger.info(`Free memory: ${Math.round(os.freemem() / 1024 / 1024)} MB`);
  }

  getBuildStats() {
    return {
      projectPath: this.projectPath,
      hasNodeModules: fs.existsSync(path.join(this.projectPath, 'node_modules')),
      hasDist: fs.existsSync(path.join(this.projectPath, 'dist')),
      hasRelease: fs.existsSync(path.join(this.projectPath, 'release')),
      executablePath: this.findExecutable(),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Fast per-client path: reuse the cached compiled shell instead of a full
   * vite build + electron-builder pack (see packageFromCachedShell). No
   * node_modules install needed - --prepackaged doesn't touch dependencies.
   */
  async executeFastBuild() {
    logger.info('Starting fast build process (cached shell)');

    await this.validateBuildEnvironment();
    await this.packageFromCachedShell();

    const stats = this.getBuildStats();
    logger.info('Fast build process completed successfully');
    return stats;
  }

  /**
   * The full build, at most GENERATE_MAX_FULL_BUILDS (default 2) at once in this process;
   * the others wait in arrival order (buildCache/limiter.js).
   */
  async executeFullBuild(timings = {}) {
    const queued = fullBuildLimiter.running >= fullBuildLimiter.limit;
    if (queued) logger.info(`Full build queued: ${fullBuildLimiter.running} running, ${fullBuildLimiter.waiting} waiting (limit ${fullBuildLimiter.limit})`);
    return fullBuildLimiter.run(async () => {
      logger.info('Starting complete build process');

      await this.validateBuildEnvironment();
      await this.installDependencies();
      await this.buildElectronApp();

      const stats = this.getBuildStats();
      logger.info('Build process completed successfully');
      return stats;
    });
  }

  /**
   * GENERATE_MODE=cached (GENERATION_SPEED.md): the app built ONCE per template version
   * (buildCache.ensureBuild, a cross-process lock around the one build), then this
   * client's files swapped in and the installer packaged (buildCache.packageClient).
   * Any failure falls back to the full build, with one clear log line.
   */
  async executeCachedBuild() {
    const run = (name, cmd, opts) => perfLogger.measureCommand(name, cmd, opts);
    try {
      await this.validateBuildEnvironment();
      const version = await perfLogger.measure('Fast cache - ensure prebuilt app', () =>
        buildCache.ensureBuild({ publicKeyPem: getPublicKey(), run, log: (m) => logger.info(m) }));
      logger.info(`Fast cache ${version.hit ? 'hit' : 'miss (built once)'}: version ${version.key}${version.waitedMs ? `, waited ${Math.round(version.waitedMs / 1000)} s for another build` : ''}`);
      await buildCache.packageClient({ projectPath: this.projectPath, appDir: version.appDir, run, log: (m) => logger.info(m) });
      if (!this.findExecutable()) throw new Error('no installer was produced');
      return { ...this.getBuildStats(), mode: 'cached', cacheKey: version.key, cacheHit: version.hit };
    } catch (error) {
      logger.warn(`[GENERATE_MODE=cached] fast path failed (${error.message.split('\n')[0].slice(0, 300)}); falling back to the full build`);
      const stats = await this.executeFullBuild();
      return { ...stats, mode: 'full (fallback)', fallbackReason: error.message.slice(0, 500) };
    }
  }
}

module.exports = BuildSystemManager;
