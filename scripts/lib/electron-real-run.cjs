/**
 * Shared by the real-run scripts (scripts/run-m7-security.cjs, scripts/run-m5-sales.cjs):
 * a throwaway licence signed for THIS machine, a real generation of a design, a static
 * server for the built renderer, the generated app's own Electron with an isolated
 * userData, the login screen driven through the UI, and calls through the real preload.
 * Nothing here weakens the app: no flag, a real signature, a real machine binding.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const { _electron } = require(path.join(ROOT, 'frontend', 'node_modules', '@playwright', 'test'));
const { generateKeyPair, signPayload } = require(path.join(ROOT, 'backend', 'src', 'services', 'license', 'crypto'));
const { getMachineFingerprint } = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'license', 'MachineIdentityProvider.cjs'));
const { safeRemove } = require(path.join(ROOT, 'backend', 'utils', 'safeRemove'));

// ── Work folders ─────────────────────────────────────────────────────────────
// Each run generates whole POS projects (node_modules included, several hundred MB
// each) in the temp folder. They are removed when the script ends, failure included,
// unless --keep is passed; the screenshots and report.json (frontend/e2e-artifacts)
// stay. A run refuses to start with less than MIN_FREE_BYTES free on the temp drive.

/** Keep the generated work folders (for debugging). */
const KEEP = process.argv.includes('--keep');
const MIN_FREE_BYTES = 8 * 1024 ** 3;
const workDirs = new Set();

/** Throws a clear error when the temp drive has less than `minBytes` free. */
function ensureFreeSpace(minBytes = MIN_FREE_BYTES, dir = os.tmpdir()) {
  const stats = fs.statfsSync(dir);
  const free = Number(stats.bavail) * Number(stats.bsize);
  if (free < minBytes) {
    const gb = (bytes) => (bytes / 1024 ** 3).toFixed(1);
    throw new Error(`Not enough free space on the temp drive (${dir}): ${gb(free)} GB free, ${gb(minBytes)} GB needed. `
      + 'Each run generates whole POS projects there; free some space (old cpos-* folders) and retry.');
  }
  return free;
}

/** A new work folder under the temp folder, removed at the end unless --keep. */
function createWorkDir(prefix) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  workDirs.add(dir);
  return dir;
}

/**
 * Removes one work folder now (unless --keep). Electron and Windows may hold files a few
 * seconds after closing (EBUSY, ENOTEMPTY); this also runs in the synchronous exit hook, so it
 * waits between attempts with Atomics.wait rather than a timer.
 */
function removeWorkDir(dir, { attempts = 30, quiet = false } = {}) {
  if (KEEP || !dir) return true;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 1; ; attempt += 1) {
    try {
      safeRemove(dir, { root: fs.realpathSync.native(os.tmpdir()) }); // never through a junction or symlink
      workDirs.delete(dir);
      return true;
    } catch (error) {
      if (attempt >= attempts) {
        if (!quiet) console.warn(`could not remove ${dir}: ${error.message}`);
        return false;
      }
      Atomics.wait(pause, 0, 0, 500);
    }
  }
}

// At exit, success or failure (process.exit included), remove what is left. A native module
// this process loaded from a work folder (the generated app's sqlite3, opened to check the
// database) cannot be deleted while the process lives, so whatever is still there is handed
// to a detached process that removes it once this one has exited.
process.on('exit', () => {
  if (KEEP) {
    if (workDirs.size) console.log(`--keep: work folders kept: ${[...workDirs].join(', ')}`);
    return;
  }
  process.chdir(ROOT); // a crash during generate leaves the cwd inside a work folder (EBUSY)
  const left = [...workDirs].filter((dir) => !removeWorkDir(dir, { attempts: 1, quiet: true }));
  if (!left.length) return;
  const cleaner = `
    const { safeRemove } = require(${JSON.stringify(path.join(ROOT, 'backend', 'utils', 'safeRemove'))});
    const [pid, ...dirs] = process.argv.slice(1);
    const alive = () => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };
    const deadline = Date.now() + 120000;
    (function tick() {
      if (alive() && Date.now() < deadline) return setTimeout(tick, 500);
      for (const dir of dirs) { try { safeRemove(dir, { retries: 20, retryDelayMs: 500 }); } catch (e) { /* left for the user */ } }
    })();`;
  require('child_process').spawn(process.execPath, ['-e', cleaner, String(process.pid), ...left], {
    detached: true, stdio: 'ignore', windowsHide: true,
  }).unref();
  console.log(`work folders removed after exit: ${left.join(', ')}`);
});

/** A password the template's policy accepts: upper, lower, digit, special, 16+ chars. */
const newPassword = () => `Cp${crypto.randomBytes(9).toString('base64url')}7!a`;

/** PASS/FAIL lines and the list of results for report.json. */
function createChecks(log = console.log) {
  const results = [];
  function check(name, ok, detail) {
    results.push({ name, ok: Boolean(ok), detail });
    log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  }
  return { results, check };
}

/** A MACHINE licence for this machine's fingerprint, signed with `privateKeyPem`. */
async function signedLicence(privateKeyPem, { modules, licenseKey = 'CPOS-M7-0000-0001', clientName = 'Café Tuiles' }) {
  const payload = {
    version: 1,
    licenseKey,
    clientId: 'client-m7',
    clientName,
    sector: 'restaurant',
    licenseType: 'LIFETIME',
    bindingType: 'MACHINE',
    status: 'ACTIVE',
    machineFingerprint: await getMachineFingerprint(),
    issuedAt: new Date().toISOString(),
    modules: modules.map((name) => ({ name })),
  };
  return JSON.stringify({ format: 'carthapos-license', payload, signature: signPayload(payload, privateKeyPem) });
}

/** Real generatePOSApplication of `design` (tests/fixtures/publish-payload-<design>.json), Prisma stubbed in-process. */
/**
 * `mode`: 'source' (default: the source only; the script builds the renderer and runs the
 * app unpacked) or 'cached' (GENERATE_MODE=cached, GENERATION_SPEED.md: the build-once
 * cache and the client's installer; the script runs the PACKAGED app from
 * release-src/win-unpacked, the files the installer carries).
 */
async function generate(workDir, signedFile, { design = 'tuiles', modules, licenseKey = 'CPOS-M7-0000-0001', clientName = 'Café Tuiles', mode = 'source' }) {
  process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
  const dbPath = require.resolve(path.join(ROOT, 'backend', 'src', 'config', 'database'));
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { license: {}, licenseConfiguration: { upsert: async (a) => a.create } } };
  const cwd = process.cwd();
  process.chdir(workDir); // PerfLogger fixes its paths from the cwd when first required
  try {
    // ...but it is a singleton: point it at this run's folder, or a later design keeps writing
    // into the first one's, which may have been removed (an ENOENT stream error, uncaught).
    const perfLogger = require(path.join(ROOT, 'backend', 'utils', 'generators', 'PerfLogger'));
    perfLogger.logFilePath = path.join(workDir, 'generation-performance.log');
    perfLogger.metricsFilePath = path.join(workDir, 'generation-metrics.json');
    const licenseRepository = require(path.join(ROOT, 'backend', 'src', 'repositories', 'licenseRepository'));
    const { generatePOSApplication } = require(path.join(ROOT, 'backend', 'utils', 'generators'));
    const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', `publish-payload-${design}.json`), 'utf8'));
    const { licenseId, ...row } = await licenseRepository.updateConfiguration('lic-m7', { ...published, forcePortableMode: false });
    const license = {
      id: licenseId, licenseKey, isActive: true, bindingType: 'MACHINE', clientId: 'client-m7',
      client: { id: 'client-m7', name: clientName }, modules: modules.map((name) => ({ name })), configuration: row,
      __signedFileContent: signedFile,
    };
    if (mode === 'cached') process.env.GENERATE_KEEP_UNPACKED = '1'; // the run launches the unpacked app
    const options = mode === 'cached'
      ? { skipBuild: false, skipNodeModulesInstall: true, useShellCache: true, releaseBuild: true, generateMode: 'cached' }
      : { skipBuild: true };
    return await generatePOSApplication(license, workDir, options);
  } finally {
    process.chdir(cwd);
  }
}

function serve(dir, port) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(dir, url === '/' ? 'index.html' : url);
    if (!file.startsWith(dir)) { res.writeHead(404); return res.end(); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html'); // SPA routes
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

/** The packaged app of a cached-mode generation: release-src/win-unpacked and its exe. */
function packagedApp(projectPath) {
  const appDir = path.join(projectPath, 'release-src', 'win-unpacked');
  const exe = fs.readdirSync(appDir).find((f) => f.toLowerCase().endsWith('.exe'));
  return { appDir, exe: path.join(appDir, exe), dataDir: path.join(appDir, 'data') };
}

/**
 * The generated app's own Electron, main-process output appended to `mainLog` with `[tag]`.
 * With `packagedExe`, the PACKAGED app (its renderer loads from the asar, file://).
 */
async function launch(projectPath, userData, mainLog, tag, { packagedExe = null } = {}) {
  const app = await _electron.launch(packagedExe
    ? { executablePath: packagedExe, args: [`--user-data-dir=${userData}`], cwd: path.dirname(packagedExe), env: { ...process.env, CARTHAPOS_LICENSE_DEV_MODE: '' }, timeout: 60000 }
    : {
      executablePath: path.join(projectPath, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'),
      args: [path.join(projectPath, 'public', 'electron-modular.cjs'), `--user-data-dir=${userData}`],
      cwd: projectPath,
      env: { ...process.env, CARTHAPOS_LICENSE_DEV_MODE: '' },
      timeout: 60000,
    });
  const write = (chunk) => fs.appendFileSync(mainLog, chunk.toString().split(/\r?\n/).filter(Boolean).map((l) => `[${tag}] ${l}\n`).join(''));
  app.process().stdout.on('data', write);
  app.process().stderr.on('data', write);
  let window = null;
  for (let i = 0; i < 60 && !window; i++) {
    window = app.windows().find((w) => (packagedExe ? /^file:/.test(w.url()) : w.url().startsWith('http://localhost:5173'))) || null;
    if (!window) await new Promise((r) => setTimeout(r, 500));
  }
  if (!window) throw new Error(`no app window; windows: ${app.windows().map((w) => w.url()).join(', ')}`);
  await window.waitForLoadState('domcontentloaded');
  return { app, window };
}

const text = async (window) => (await window.locator('body').innerText()).replace(/\s+/g, ' ').trim();

/** Calls window.electronAPI[method](...args) in the renderer; resolves { ok, value } or { ok: false, error }. */
const api = (window, method, ...rest) => window.evaluate(async ([m, a]) => {
  try {
    return { ok: true, value: await window.electronAPI[m](...a) };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}, [method, rest]);

async function loginThroughUi(window, fullName, password, outDir) {
  await window.getByRole('button', { name: new RegExp(fullName) }).first().click({ timeout: 20000 });
  const field = window.locator('input[type="password"]').first();
  await field.fill(password);
  await window.getByRole('button', { name: /Entrer/ }).click(); // the login keyboard's own submit key
  try {
    await window.waitForFunction(() => Boolean(localStorage.getItem('pos_user')), null, { timeout: 20000 });
  } catch (error) {
    await window.screenshot({ path: path.join(outDir, `login-failed-${fullName.replace(/\W+/g, '-')}.png`) });
    throw new Error(`login as ${fullName} did not complete; page: ${(await text(window)).slice(0, 300)}`);
  }
  await window.waitForTimeout(2500);
}

async function logoutAndReload(window) {
  await api(window, 'authSessionClear');
  await window.evaluate(() => { localStorage.removeItem('pos_auth'); localStorage.removeItem('pos_user'); });
  await window.reload();
  await window.waitForTimeout(3000);
}

/**
 * The chrome and page-area geometry of a page, in CSS pixels of the POS (the editor's
 * frame is scaled: its numbers are divided by the frame's scale): sidebar / header /
 * footer / top bar sizes, the page area, the grid, and every widget box as a fraction
 * of the grid, so the POS and the editor Preview compare at any size.
 */
async function measureChrome(page, { root = 'body', grid, boxPrefix, scale = 1 }) {
  return page.evaluate(({ root: rootSelector, grid: gridSelector, boxPrefix: prefix, scale: s }) => {
    const scope = document.querySelector(rootSelector) || document.body;
    const size = (selector) => {
      const element = scope.querySelector(selector);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { w: Math.round((r.width / s) * 10) / 10, h: Math.round((r.height / s) * 10) / 10 };
    };
    const gridElement = scope.querySelector(gridSelector);
    const g = gridElement ? gridElement.getBoundingClientRect() : null;
    const boxes = {};
    if (g) {
      for (const box of scope.querySelectorAll(`[data-testid^="${prefix}"]`)) {
        const r = box.getBoundingClientRect();
        boxes[box.dataset.testid.slice(prefix.length)] = {
          x: (r.left - g.left) / g.width, y: (r.top - g.top) / g.height, w: r.width / g.width, h: r.height / g.height,
        };
      }
    }
    return {
      sidebar: size('[data-testid="pos-sidebar"]'),
      header: size('[data-testid="pos-header"]'),
      footer: size('[data-testid="pos-footer"]'),
      area: size('[data-testid="device-frame-canvas-area"]'),
      grid: g ? { w: Math.round((g.width / s) * 10) / 10, h: Math.round((g.height / s) * 10) / 10 } : null,
      boxes,
    };
  }, { root, grid, boxPrefix, scale });
}

/**
 * The editor's Preview of `design` on page `navId` (a sidebar nav id), from the portal
 * dev server (PB_BASE, default :8080) with its backend mocked: the device preset whose
 * size is `width`×`height`, a screenshot of the device frame to `file`, and its geometry.
 */
async function editorPreview({ design, navId, width, height, file, portal = process.env.PB_BASE || 'http://localhost:8080' }) {
  const { chromium } = require(path.join(ROOT, 'frontend', 'node_modules', '@playwright', 'test'));
  const preset = width >= 1900 ? 'wide' : width >= 1300 ? 'standard' : 'compact';
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: Math.max(width, 1440) + 400, height: Math.max(height, 900) + 300 }, locale: 'fr-FR' });
    const page = await context.newPage();
    const API = {
      '/api/clients': [{ id: 'c1', name: 'Café Test', email: 'cafe@example.test', phone: null }],
      '/api/pos/sectors': { sectors: [{ id: 's1', name: 'restaurant', displayName: 'Restaurant', description: 'Restauration', icon: 'utensils' }] },
      '/api/modules/by-category': {
        core: [{ id: 'm1', name: 'pos-core', displayName: 'Caisse', category: 'core' }, { id: 'm2', name: 'reports', displayName: 'Rapports', category: 'core' }],
        stock: [{ id: 'm3', name: 'inventory', displayName: 'Inventaire', category: 'stock' }],
        features: ['barcode', 'customer-management', 'kitchen', 'tables'].map((name, i) => ({ id: 'f' + i, name, displayName: name, category: 'features' })),
      },
    };
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(API[new URL(r.request().url()).pathname] ?? {}) }));
    await page.goto(`${portal}/login`, { timeout: 60000 });
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('authToken', 'e2e');
      localStorage.setItem('authUser', JSON.stringify({ id: 'u1', username: 'e2e', email: 'e2e@example.test', role: 'SUPER_ADMIN' }));
    });
    await page.goto(`${portal}/pos-generator`, { timeout: 60000 });
    await page.getByRole('button', { name: 'Suivant' }).click();
    const selectAll = page.getByRole('button', { name: 'Tout sélectionner' });
    await selectAll.first().waitFor({ state: 'visible' });
    while ((await selectAll.count()) > 0) await selectAll.first().click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.waitForSelector('[data-testid^="canvas-box-"]');
    await page.waitForTimeout(600);
    const welcome = page.getByTestId('welcome-dismiss');
    if (await welcome.isVisible()) await welcome.click();
    await page.getByTestId('rail-item-templates').click();
    await page.getByTestId(`design-card-${design}`).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Appliquer le design' }).click();
    await page.getByTestId(`toolbar-device-${preset}`).click();
    await page.getByTestId('topbar-try').click();
    await page.getByTestId(`pos-sidebar-nav-${navId}`).click();
    await page.waitForTimeout(800);
    const frame = page.getByTestId('device-frame-canvas-area');
    await frame.waitFor({ state: 'visible' });
    const frameBox = await frame.boundingBox();
    const logicalWidth = await frame.evaluate((element) => element.offsetWidth);
    const scale = frameBox && logicalWidth ? frameBox.width / logicalWidth : 1;
    if (file) await frame.screenshot({ path: file });
    return await measureChrome(page, { root: 'body', grid: '[data-testid="preview-grid"]', boxPrefix: 'canvas-box-', scale });
  } finally {
    await browser.close();
  }
}

module.exports = { ensureFreeSpace, createWorkDir, removeWorkDir, createChecks, signedLicence, generate, serve, packagedApp, launch, loginThroughUi, logoutAndReload, measureChrome, editorPreview, newPassword, text, api };
