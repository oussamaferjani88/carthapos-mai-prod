/**
 * M7b item 1: every IPC channel declares its access rule (public / session / admin /
 * permission) in pos-template/src/electron/security/channelRules.cjs, and the guard
 * installed on ipcMain refuses to register a channel without one. The app's REAL
 * registration (registerIpcHandlers, the function electron-modular.cjs calls) is run
 * here against a fake ipcMain, so a new handler added without a rule fails this test.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const rules = require(path.join(ELECTRON, 'security', 'channelRules.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

/** The only channels callable without a session: login, setup, licence, boot. */
const EXPECTED_PUBLIC = [
  'get-app-config', 'settings:getAll', 'log-error', 'app:language',
  'license:enabled-modules', 'validate-license', 'activate-license', 'license:activate-with-key', 'detect-usb-drives',
  'backup:look-at', 'backup:restore',
  'needs-first-time-setup', 'needs-admin-password-reset', 'create-admin-user', 'update-admin-password',
  'validate-password', 'validate-password-detailed',
  'get-active-users-for-login', 'get-recent-logins', 'authenticate-user', 'authenticate-by-pin',
  'auth-session-set', 'validate-user-exists', 'auth-session-ping', 'auth-session-clear', 'logout',
];

let main;

/** Registers the whole app, as electron-modular.cjs does. */
async function registerApp() {
  main = await createTemplateMain();
  await registerTemplateApp(main);
}

beforeEach(() => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
});
afterEach(async () => {
  activeSessions.clear();
  if (main) await main.close();
  main = null;
});

describe('the guard', () => {
  it('refuses to register a channel that has no access rule', () => {
    const ipc = rules.installIpcGuard({ handle: () => {} });
    expect(() => ipc.handle('brand-new-channel', async () => 'data')).toThrow('registered without an access rule');
  });

  it('wraps once, even when installed twice', async () => {
    const handlers = {};
    const ipc = { handle: (channel, fn) => { handlers[channel] = fn; } };
    rules.installIpcGuard(ipc);
    rules.installIpcGuard(ipc);
    let calls = 0;
    ipc.handle('get-products', async () => { calls += 1; return []; });
    await expect(handlers['get-products']({ sender: { id: 1 } })).rejects.toThrow('Non authentifié');
    expect(calls).toBe(0);
  });

  it('every rule is one of the known kinds', () => {
    for (const [channel, rule] of Object.entries(rules.ACCESS)) {
      expect([channel, ['public', 'session', 'admin', 'permission'].includes(rule.type)]).toEqual([channel, true]);
      if (rule.type === 'public') expect(rule.reason).toEqual(expect.any(String));
    }
  });
});

describe('the app registers every channel through the guard', () => {
  beforeEach(registerApp);

  it('every registered channel has a rule and every rule a registered channel', () => {
    const registered = Object.keys(main.handlers).sort();
    expect(registered).toEqual(Object.keys(rules.ACCESS).sort());
    expect(registered.length).toBe(280); // + the till's language, + services and appointments (3), promotions (4), the scale (6), batches (5), production (7), + the two for what goes to the kitchen, license:activate-with-key (generic installer), pos:product-images, the three pos:refund channels, five for menus and supplements, two for takeaway, seven for the ticket's customer and loyalty, two for printing
  });

  it('the public channels are exactly the login, setup, licence and boot ones', () => {
    expect(Object.keys(rules.PUBLIC).sort()).toEqual([...EXPECTED_PUBLIC].sort());
  });

  it('every other channel is refused without a session, before its handler runs', async () => {
    const protectedChannels = Object.keys(rules.ACCESS).filter((channel) => rules.ACCESS[channel].type !== 'public');
    expect(protectedChannels.length).toBe(280 - EXPECTED_PUBLIC.length);
    for (const channel of protectedChannels) {
      const outcome = await main.invoke(channel, 99, {}).then(() => 'resolved', (error) => error.message);
      expect([channel, outcome]).toEqual([channel, expect.stringContaining('Non authentifié')]);
    }
  });

  it('a signed-in user reaches a read (session rule)', async () => {
    const id = await main.createUser({ username: 'kim', role: 'cashier' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: 7 } }, id));
    // (sqlite3 builds its arrays in another realm: Array.isArray, not expect.any(Array))
    expect(Array.isArray(await main.invoke('get-products', 7))).toBe(true);
    expect(Array.isArray(await main.invoke('get-tables', 7))).toBe(true);
  });

  it('settings:getAll without a session returns only the auto-lock settings', async () => {
    await main.db.runQuery("INSERT INTO settings (key, value) VALUES ('autoLockTimeout', '5'), ('businessEmail', 'x@y.tn'), ('backupFolder', 'C:/b')");
    const anonymous = await main.invoke('settings:getAll', 99);
    expect(Object.keys(anonymous).sort()).toEqual(expect.arrayContaining(['autoLockTimeout']));
    expect(Object.keys(anonymous).every((key) => ['autoLockEnabled', 'autoLockTimeout'].includes(key))).toBe(true);
    const id = await main.createUser({ username: 'kim', role: 'cashier' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: 7 } }, id));
    expect(await main.invoke('settings:getAll', 7)).toEqual(expect.objectContaining({ businessEmail: 'x@y.tn', backupFolder: 'C:/b' }));
  });

  it('the login screen still works without a session', async () => {
    await main.createUser({ username: 'kim', role: 'cashier' });
    const users = await main.invoke('get-active-users-for-login', 99);
    expect(users.map((u) => u.username)).toContain('kim');
    const user = await main.invoke('authenticate-user', 99, 'kim', 'Passw0rd-x');
    expect(user.sessionToken).toEqual(expect.any(String));
    // the renderer re-sends nothing: the login itself opened this sender's session
    expect(Array.isArray(await main.invoke('get-products', 99))).toBe(true);
  });
});
