/**
 * MODULES_AUDIT.md item 4: the main process enforces the SIGNED licence's modules. A
 * module-bound channel (channelRules.cjs CHANNEL_MODULES) is refused when the licence
 * lacks its module, after the session rule ("Non authentifié" still wins); with the module
 * it reaches the handler. User management (mandatory) is always allowed. The whole app is
 * registered as electron-modular.cjs does, through the guard.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const { CHANNEL_MODULES, ACCESS } = require(path.join(ELECTRON, 'security', 'channelRules.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const catalog = require('../../backend/utils/moduleCatalog');

const ADMIN = 1;
const NOBODY = 99;
const NOT_LICENSED = /Module non inclus dans la licence/;
const ACCESS_REFUSED = /Non authentifié|Accès refusé|Module non inclus/;
const ARGS = { 'bulk-add-tables': [{ prefix: 'B', start: 1, end: 1 }] };
const argsOf = (channel) => ARGS[channel] || [{}];

let main;
async function start(licensedModules) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, { licensedModules });
  const admin = await main.createUser({ username: 'boss', role: 'admin' });
  await main.quietly(() => sessions.startSession(main.db, { sender: { id: ADMIN } }, admin));
}
afterEach(async () => {
  activeSessions.clear();
  if (main) await main.close();
});
const outcome = (channel, sender, ...args) => main.invoke(channel, sender, ...args).then(() => 'resolved', (error) => error.message);

/** Channels whose ONLY possible modules are those of `group`. */
const channelsOf = (group) => Object.entries(CHANNEL_MODULES)
  .filter(([, modules]) => modules.every((m) => group.includes(m)))
  .map(([channel]) => channel);

const GROUPS = {
  kitchen: ['kitchen'],
  tables: ['tables'],
  customers: ['customer-management', 'loyalty', 'appointments'],
  'appointments and services': ['appointments', 'services'],
};

describe('the channel table', () => {
  it('every module-bound channel has an access rule and names catalogue modules', () => {
    for (const [channel, modules] of Object.entries(CHANNEL_MODULES)) {
      expect([channel, Boolean(ACCESS[channel])]).toEqual([channel, true]);
      for (const m of modules) expect([channel, m, Boolean(catalog.getModule(m))]).toEqual([channel, m, true]);
    }
  });

  it('no user-management or base channel is module-bound', () => {
    for (const channel of ['get-users', 'add-user', 'set-user-modules', 'add-sale', 'pos:checkout', 'get-products', 'report:x-report']) {
      expect([channel, CHANNEL_MODULES[channel]]).toEqual([channel, undefined]);
    }
  });
});

for (const [group, modules] of Object.entries(GROUPS)) {
  describe(`${group}`, () => {
    const channels = channelsOf(modules);

    it('has channels', () => expect(channels.length).toBeGreaterThan(0));

    it('refused when the licence lacks the module (admin session)', async () => {
      await start(['barcode']);
      for (const channel of channels) {
        expect([channel, await outcome(channel, ADMIN, ...argsOf(channel))]).toEqual([channel, expect.stringMatching(NOT_LICENSED)]);
      }
    });

    it('refused with no session, licensed or not ("Non authentifié" first)', async () => {
      await start(modules);
      for (const channel of channels) {
        expect([channel, await outcome(channel, NOBODY, ...argsOf(channel))]).toEqual([channel, expect.stringContaining('Non authentifié')]);
      }
    });

    it('allowed when the licence has the module: the handler runs', async () => {
      await start(modules);
      for (const channel of channels) {
        expect([channel, await outcome(channel, ADMIN, ...argsOf(channel))]).toEqual([channel, expect.not.stringMatching(ACCESS_REFUSED)]);
      }
    });
  });
}

describe('real calls', () => {
  it('without the kitchen module no kitchen order can be created; with it, it is', async () => {
    const order = { table_number: 'T1', items: [{ name: 'Café', quantity: 1 }] };
    await start(['tables']);
    expect(await outcome('add-kitchen-order', ADMIN, order)).toMatch(NOT_LICENSED);
    expect((await main.db.getRow('SELECT COUNT(*) AS n FROM kitchen_orders')).n).toBe(0);
    await main.close();
    await start(['kitchen']);
    expect(await outcome('add-kitchen-order', ADMIN, order)).toBe('resolved');
    expect((await main.db.getRow('SELECT COUNT(*) AS n FROM kitchen_orders')).n).toBe(1);
  });

  it('user management is always allowed, even on a licence that does not list it', async () => {
    await start([]);
    expect(await outcome('get-users', ADMIN)).not.toMatch(ACCESS_REFUSED);
    expect(await outcome('add-user', ADMIN, { username: 'kim', password: 'Passw0rd-x', full_name: 'Kim', role: 'cashier' })).not.toMatch(ACCESS_REFUSED);
  });

  it('a module switched off in the licence (isEnabled: false) is refused', async () => {
    activeSessions.clear();
    main = await createTemplateMain();
    const os = require('os');
    const { registerIpcHandlers } = require(path.join(ELECTRON, 'registerIpcHandlers.cjs'));
    await main.quietly(() => registerIpcHandlers({
      ipcMain: main.ipc,
      app: { isPackaged: false, getPath: () => os.tmpdir() },
      loadAppConfig: () => ({ modules: [{ name: 'tables', isEnabled: false }, { name: 'kitchen', isEnabled: true }] }),
      authManager: main.auth,
      databaseManager: main.db,
      getMainWindow: () => null,
      licenseVerifier: { validateLocal: async () => ({ isValid: false }), activate: async () => ({ isValid: false }) },
    }));
    const admin = await main.createUser({ username: 'boss', role: 'admin' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: ADMIN } }, admin));
    expect(await outcome('get-tables', ADMIN)).toMatch(NOT_LICENSED);
    expect(await outcome('get-kitchen-orders', ADMIN)).not.toMatch(ACCESS_REFUSED);
  });
});
