/**
 * The generated POS, for real, without Electron's window: the template's own main process
 * (ElectronDatabaseManager on a real SQLite file, AuthManager, every IPC handler with the
 * IPC guard) and its own preload bridge (public/preload.cjs), with `electron` replaced by
 * a small fake. The renderer side of a test then mounts the real App on `window.electronAPI`.
 *
 * Faked, and only these:
 *   - Electron itself (app paths into a temp folder, ipcMain as a handler table, the
 *     preload's contextBridge/ipcRenderer wired to that table);
 *   - the licence VERIFIER: a stand-in that says "valid licence with these modules". The
 *     module gating built on it (enabled modules, channel rules) is the real one. The
 *     verifier has its own suites (activationByKey, licenceGate, licenseKeyTrust).
 *
 * The app-config.json is the one a client of that sector gets: built by the backend's
 * ThemeCustomizer.buildAppConfig from a licence record carrying the design.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const TEMPLATE = path.join(ROOT, 'pos-template');

/** One fake `electron` for the process; `current` points it at the booted POS. */
const current = { app: null, ipcMain: null };
const fakeElectron = {
  get app() { return current.app; },
  get ipcMain() { return current.ipcMain; },
  BrowserWindow: Object.assign(function BrowserWindow() {}, { getAllWindows: () => [], getFocusedWindow: () => null, fromWebContents: () => null }),
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showSaveDialog: async () => ({ canceled: true }), showMessageBox: async () => ({ response: 0 }), showErrorBox: () => {} },
  shell: { openPath: async () => '', openExternal: async () => {}, showItemInFolder: () => {} },
  contextBridge: { exposeInMainWorld: (key, api) => { globalThis.window[key] = api; } },
  ipcRenderer: {
    invoke: (channel, ...args) => current.invoke(channel, ...args),
    on: () => {},
    once: () => {},
    removeListener: () => {},
    removeAllListeners: () => {},
    send: () => {},
  },
};

function installFakeElectron() {
  const resolved = require.resolve('electron', { paths: [TEMPLATE] });
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: fakeElectron };
}

/** Every template module is loaded fresh per POS (their singletons hold the config). */
function forgetTemplateModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(TEMPLATE) && !key.includes(`${path.sep}node_modules${path.sep}`)) delete require.cache[key];
  }
}

/** The licence record the backend would hold for this sector's client. */
function licenceRecord({ sector, modules, layoutDocument, businessName }) {
  return {
    id: `lic-${sector}`,
    licenseKey: 'A1B2C3D4-E5F60718-293A4B5C-6D7E8F90',
    clientId: `client-${sector}`,
    client: { id: `client-${sector}`, name: businessName },
    sector,
    licenseType: 'LIFETIME',
    bindingType: 'MACHINE',
    status: 'ACTIVATED',
    modules: modules.map((name) => ({ isEnabled: true, module: { name, displayName: name } })),
    configuration: { businessName, currency: 'TND', taxRate: 19, language: 'fr', rawConfig: { layoutDocument } },
  };
}

function appConfigFor(licence) {
  // The config builder embeds the platform public key: a throwaway one here (the
  // verifier is a stand-in, nothing is checked with it).
  if (!process.env.LICENSE_PUBLIC_KEY && !process.env.LICENSE_PUBLIC_KEY_FILE) {
    process.env.LICENSE_PUBLIC_KEY = require('crypto').generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
  }
  const ThemeCustomizer = require(path.join(ROOT, 'backend', 'utils', 'generators', 'ThemeCustomizer'));
  const { appConfig } = new ThemeCustomizer(null, licence).buildAppConfig();
  delete appConfig.licenseFile;
  return JSON.parse(JSON.stringify(appConfig));
}

let senderId = 100;

/**
 * Boot the POS main process for one sector.
 * @returns {Promise<{ invoke: Function, installBridge: Function, appConfig: object, close: Function, dir: string }>}
 */
async function bootPos({ sector, modules, layoutDocument, businessName = 'Walkthrough' }) {
  installFakeElectron();
  forgetTemplateModules();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pos-walk-${sector}-`));
  const appRoot = path.join(dir, 'app');
  const userData = path.join(dir, 'userData');
  fs.mkdirSync(path.join(appRoot, 'dist'), { recursive: true });
  fs.mkdirSync(userData, { recursive: true });
  const licence = licenceRecord({ sector, modules, layoutDocument, businessName });
  const appConfig = appConfigFor(licence);
  fs.writeFileSync(path.join(appRoot, 'dist', 'app-config.json'), JSON.stringify(appConfig));

  const paths = { userData, appData: dir, documents: dir, temp: dir, home: dir, desktop: dir, downloads: dir, logs: dir, exe: path.join(appRoot, 'pos.exe') };
  current.app = {
    isPackaged: true,
    getPath: (name) => paths[name] ?? dir,
    setPath: (name, value) => { paths[name] = value; },
    getAppPath: () => appRoot,
    getName: () => 'CarthaPOS',
    setName: () => {},
    getVersion: () => '1.0.0',
    getLocale: () => 'fr',
    on: () => {},
    whenReady: async () => {},
    quit: () => {},
    relaunch: () => {},
    exit: () => {},
  };
  const handlers = new Map();
  current.ipcMain = {
    handle: (channel, handler) => { handlers.set(channel, handler); },
    removeHandler: (channel) => { handlers.delete(channel); },
    on: () => {},
    once: () => {},
    removeAllListeners: () => {},
  };
  const event = { sender: { id: (senderId += 1), send: () => {}, isDestroyed: () => false } };
  const missing = new Set();
  current.invoke = async (channel, ...args) => {
    const handler = handlers.get(channel);
    if (!handler) {
      missing.add(channel);
      throw new Error(`No handler registered for '${channel}'`);
    }
    // Copied both ways with the structured clone Electron's IPC uses (a missing argument
    // stays undefined, a Date stays a Date): no shared objects between the two sides.
    const result = await handler(event, ...structuredClone(args));
    return structuredClone(result);
  };

  const signedModules = modules;
  const verifier = {
    validateLocal: async () => ({ isValid: true, status: 'ACTIVE', reason: null, license: { clientName: businessName, sector, status: 'ACTIVE', licenseType: 'LIFETIME', modules: signedModules } }),
    activate: async () => verifier.validateLocal(),
    activateWithKey: async () => verifier.validateLocal(),
    refreshClientConfig: async () => ({ changed: false }),
  };

  const ElectronDatabaseManager = require(path.join(TEMPLATE, 'src', 'electron', 'ElectronDatabaseManager.cjs'));
  const ElectronAuthManager = require(path.join(TEMPLATE, 'src', 'electron', 'ElectronAuthManager.cjs'));
  const { registerIpcHandlers } = require(path.join(TEMPLATE, 'src', 'electron', 'registerIpcHandlers.cjs'));
  const { getAppConfigSource } = require(path.join(TEMPLATE, 'src', 'electron', 'config', 'appConfigSource.cjs'));
  const databaseManager = new ElectronDatabaseManager();
  await databaseManager.initializeDatabase();
  const authManager = new ElectronAuthManager(databaseManager);
  registerIpcHandlers({
    ipcMain: current.ipcMain,
    app: current.app,
    loadAppConfig: () => getAppConfigSource().load(),
    authManager,
    databaseManager,
    getMainWindow: () => null,
    licenseVerifier: verifier,
  });

  return {
    dir,
    appConfig,
    missing,
    invoke: current.invoke,
    /** Runs the real preload: window.electronAPI, as the renderer sees it. */
    installBridge() {
      const preload = path.join(TEMPLATE, 'public', 'preload.cjs');
      delete require.cache[preload];
      require(preload);
      return globalThis.window.electronAPI;
    },
    async close() {
      try { await new Promise((resolve) => { const db = databaseManager.getDatabase(); if (db) db.close(() => resolve()); else resolve(); }); } catch { /* already closed */ }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

module.exports = { bootPos, licenceRecord, appConfigFor };
