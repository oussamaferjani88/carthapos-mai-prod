/**
 * The generated POS's main process, in Node, for tests: the template's REAL database
 * manager (its own CREATE TABLE + migrations, on an in-memory SQLite) and REAL auth
 * manager (bcrypt hashing), a fake ipcMain that records handlers, and helpers to call
 * a channel as a given renderer (webContents id).
 */

const path = require('path');

const TEMPLATE = path.join(__dirname, '..', '..', '..', 'pos-template');
const ELECTRON = path.join(TEMPLATE, 'src', 'electron');
const sqlite3 = require(path.join(TEMPLATE, 'node_modules', 'sqlite3'));
const ElectronDatabaseManager = require(path.join(ELECTRON, 'ElectronDatabaseManager.cjs'));
const ElectronAuthManager = require(path.join(ELECTRON, 'ElectronAuthManager.cjs'));
const { activeSessions } = require(path.join(ELECTRON, 'handlers', 'ipc-session-store.cjs'));

/** Runs `fn` with console output silenced (the template logs a lot). */
async function quietly(fn) {
  const saved = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  console.log = console.warn = console.error = console.info = () => {};
  try {
    return await fn();
  } finally {
    Object.assign(console, saved);
  }
}

async function createTemplateMain() {
  const db = new ElectronDatabaseManager();
  db.db = new sqlite3.Database(':memory:');
  await quietly(() => db.createTables());
  const auth = new ElectronAuthManager(db);
  const handlers = {};
  const ipc = { handle: (channel, fn) => { handlers[channel] = fn; } };
  /** Calls `channel` as renderer `sender` (a webContents id). */
  const invoke = (channel, sender, ...args) => {
    if (!handlers[channel]) throw new Error(`no handler for ${channel}`);
    return quietly(() => handlers[channel]({ sender: { id: sender } }, ...args));
  };
  /** Creates a user through the template's own auth manager; returns its id. */
  async function createUser({ username, password = 'Passw0rd-x', role = 'cashier', modules = null }) {
    const user = await quietly(() => auth.createUser({ username, password, full_name: username, role }, 1));
    const id = user?.id ?? (await db.getRow('SELECT id FROM users WHERE username = ?', [username])).id;
    if (modules) await quietly(() => auth.setUserModules(id, modules, 1));
    return id;
  }
  const close = () => new Promise((resolve) => db.db.close(resolve));
  return { db, auth, ipc, handlers, invoke, createUser, close, quietly };
}

/**
 * Registers the whole app on main.ipc exactly as electron-modular.cjs does
 * (registerIpcHandlers, through the access guard). A fake licence verifier and app.
 */
/** Every licence module that owns IPC channels (channelRules.cjs CHANNEL_MODULES). */
const ALL_LICENCE_MODULES = ['kitchen', 'tables', 'customer-management', 'loyalty', 'appointments', 'services', 'suppliers', 'barcode', 'menu-management', 'takeaway', 'variants', 'promotions', 'weight-scale', 'serial-batch', 'production'];

/**
 * `licensedModules`: the modules the (unsigned, dev-build) licence enables. By default
 * all of them, so the permission tests are about permissions; the licence tests pass
 * their own list (tests/unit/licenceGate.test.js).
 */
function registerTemplateApp(main, { licensedModules = ALL_LICENCE_MODULES } = {}) {
  const os = require('os');
  const { registerIpcHandlers } = require(path.join(ELECTRON, 'registerIpcHandlers.cjs'));
  return quietly(() => registerIpcHandlers({
    ipcMain: main.ipc,
    app: { isPackaged: false, getPath: () => os.tmpdir() },
    loadAppConfig: () => ({ modules: licensedModules.map((name) => ({ name, isEnabled: true })) }),
    authManager: main.auth,
    databaseManager: main.db,
    getMainWindow: () => null,
    licenseVerifier: { validateLocal: async () => ({ isValid: false }), activate: async () => ({ isValid: false }) },
  }));
}

/** A user_modules row. */
const moduleRow = (name, { read = 1, create = 0, update = 0, del = 0 } = {}) =>
  ({ module_name: name, can_read: read, can_create: create, can_update: update, can_delete: del });

module.exports = { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, TEMPLATE, ELECTRON, ALL_LICENCE_MODULES };
