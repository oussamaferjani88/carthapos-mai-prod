/**
 * M7 item 2: the main process owns the session (pos-template/src/electron/security/session.cjs,
 * handlers/ipc-auth-handlers.cjs). Real template schema and auth manager, in memory.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const { registerAuthHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-auth-handlers.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const ADMIN = { username: 'boss', password: 'Secret-123', fullName: 'Boss' };
const PASSWORD = 'Passw0rd-x';

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  activeSessions.setIdleTimeoutMinutes(480);
  main = await createTemplateMain();
  registerAuthHandlers(main.ipc, main.auth, main.db);
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

async function setupAdmin(sender = 1) {
  return main.invoke('create-admin-user', sender, ADMIN);
}

describe('login: the main process stores the identity from the database', () => {
  it('a login opens a session with the database role and returns a resume token', async () => {
    await setupAdmin(99);
    await main.createUser({ username: 'kim', role: 'cashier' });
    const user = await main.invoke('authenticate-user', 2, 'kim', PASSWORD);

    expect(typeof user.sessionToken).toBe('string');
    expect(user.sessionToken.length).toBe(64);
    expect(sessions.getSession({ sender: { id: 2 } })).toMatchObject({ role: 'cashier', userData: { username: 'kim', role: 'cashier' } });
    const stored = await main.db.getRow('SELECT token_hash FROM session_tokens WHERE user_id = ?', [user.id]);
    expect(stored.token_hash).toBe(sessions.hash(user.sessionToken)); // only the hash is stored
  });
});

describe('auth-session-set: a resume, never a way to choose who you are', () => {
  it('ignores a forged role: the database role wins', async () => {
    await setupAdmin(99);
    await main.createUser({ username: 'kim', role: 'cashier' });
    const user = await main.invoke('authenticate-user', 2, 'kim', PASSWORD);
    activeSessions.clear(); // the app restarted

    const result = await main.invoke('auth-session-set', 3, user.id, { ...user, role: 'superadmin' });
    expect(result.user.role).toBe('cashier');
    expect(sessions.getSession({ sender: { id: 3 } }).role).toBe('cashier');
  });

  it('refuses a user id or role without a valid token (no more "become user 1")', async () => {
    await setupAdmin(99);
    await main.createUser({ username: 'kim', role: 'cashier' });
    const kim = await main.invoke('authenticate-user', 2, 'kim', PASSWORD);
    activeSessions.clear();

    await expect(main.invoke('auth-session-set', 3, 1, { id: 1, role: 'superadmin' })).rejects.toThrow('Session invalide');
    await expect(main.invoke('auth-session-set', 3, 1, { id: 1, role: 'superadmin', sessionToken: kim.sessionToken })).rejects.toThrow('Session invalide');
    await expect(main.invoke('auth-session-set', 3, kim.id, { sessionToken: 'f'.repeat(64) })).rejects.toThrow('Session invalide');
    expect(sessions.getSession({ sender: { id: 3 } })).toBeNull();
  });

  it('refuses an expired resume token', async () => {
    await setupAdmin(99);
    await main.createUser({ username: 'kim', role: 'cashier' });
    const kim = await main.invoke('authenticate-user', 2, 'kim', PASSWORD);
    activeSessions.clear();
    await main.db.runQuery('UPDATE session_tokens SET expires_at = ? WHERE user_id = ?', [Date.now() - 1, kim.id]);

    await expect(main.invoke('auth-session-set', 3, kim.id, kim)).rejects.toThrow('expirée');
  });

  it('refuses the token of a user deactivated since', async () => {
    await setupAdmin(99);
    await main.createUser({ username: 'kim', role: 'cashier' });
    const kim = await main.invoke('authenticate-user', 2, 'kim', PASSWORD);
    activeSessions.clear();
    await main.db.runQuery('UPDATE users SET is_active = 0 WHERE id = ?', [kim.id]);

    await expect(main.invoke('auth-session-set', 3, kim.id, kim)).rejects.toThrow('désactivé');
  });
});

describe('logout and expiry', () => {
  it('logout clears the session and revokes the resume token', async () => {
    const admin = await setupAdmin(1);
    expect(sessions.getSession({ sender: { id: 1 } })).not.toBeNull();

    await main.invoke('logout', 1, admin.id);
    expect(sessions.getSession({ sender: { id: 1 } })).toBeNull();
    await expect(main.invoke('auth-session-set', 1, admin.id, admin)).rejects.toThrow('Session invalide');
  });

  it('auth-session-clear does the same', async () => {
    const admin = await setupAdmin(1);
    await main.invoke('auth-session-clear', 1);
    expect(sessions.getSession({ sender: { id: 1 } })).toBeNull();
    expect(await main.db.getRow('SELECT COUNT(*) AS n FROM session_tokens WHERE user_id = ?', [admin.id])).toEqual({ n: 0 });
  });

  it('an idle session expires: guards and ping refuse it', async () => {
    await setupAdmin(1);
    let clock = Date.now();
    activeSessions.now = () => clock;
    activeSessions.setIdleTimeoutMinutes(30);
    expect((await main.invoke('auth-session-ping', 1)).success).toBe(true);

    clock += 31 * 60 * 1000;
    expect((await main.invoke('auth-session-ping', 1)).success).toBe(false);
    expect(() => sessions.requireSession({ sender: { id: 1 } })).toThrow('Non authentifié');
    await expect(main.invoke('get-all-users', 1)).rejects.toThrow('Non authentifié');
  });

  it('the screen can ask whether the session is open without keeping it alive', async () => {
    await setupAdmin(1);
    let clock = Date.now();
    activeSessions.now = () => clock;
    activeSessions.setIdleTimeoutMinutes(30);
    for (let minute = 0; minute < 3; minute += 1) {
      expect(await main.invoke('auth-session-ping', 1, false)).toEqual({ success: true });
      clock += 11 * 60 * 1000;
    }
    expect(await main.invoke('auth-session-ping', 1, false)).toEqual({ success: false });
    expect(await main.invoke('auth-session-ping', 5, false)).toEqual({ success: false });
  });

  it('a missing session is refused by the guards', async () => {
    await setupAdmin(99);
    expect(() => sessions.requirePermission({ sender: { id: 5 } }, 'sales', 'create')).toThrow('Non authentifié');
    await expect(main.invoke('get-all-users', 5)).rejects.toThrow('Non authentifié');
  });
});

describe('first-run holes', () => {
  it('create-admin-user is refused once the setup is done', async () => {
    await setupAdmin(1);
    await expect(main.invoke('create-admin-user', 2, { username: 'intruder', password: 'Intrud3r-x', fullName: 'X' })).rejects.toThrow('configuration initiale');
    expect(await main.db.getRow("SELECT COUNT(*) AS n FROM users WHERE username = 'intruder'")).toEqual({ n: 0 });
  });

  it('update-admin-password needs a session once the setup is done', async () => {
    await setupAdmin(1);
    await expect(main.invoke('update-admin-password', 2, 'Hijack3d-x')).rejects.toThrow('Non authentifié');
  });
});

describe('permission changes reach open sessions', () => {
  it('set-user-modules refreshes the target user’s open session from the database', async () => {
    await setupAdmin(1);
    const kimId = await main.createUser({ username: 'kim', role: 'cashier' });
    await main.invoke('authenticate-user', 2, 'kim', PASSWORD);
    expect(() => sessions.requirePermission({ sender: { id: 2 } }, 'inventory', 'update')).toThrow('Accès refusé');

    await main.invoke('set-user-modules', 1, kimId, [moduleRow('inventory', { read: 1, create: 1, update: 1 })]);
    expect(() => sessions.requirePermission({ sender: { id: 2 } }, 'inventory', 'update')).not.toThrow();
  });
});
