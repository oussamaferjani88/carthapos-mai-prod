/**
 * M7 item 6: who may create, edit, deactivate or delete whom, enforced in the main
 * process (pos-template/src/electron/security/userRules.cjs, wired into
 * handlers/ipc-auth-handlers.cjs). Pure rule table + the real handlers on the
 * template's real schema and auth manager.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const { checkUserAction } = require(path.join(ELECTRON, 'security', 'userRules.cjs'));
const { registerAuthHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-auth-handlers.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const actor = (userId, role, permissions = {}) => ({ userId, role, permissions, hasRows: Object.keys(permissions).length > 0 });
const user = (id, role, is_active = 1) => ({ id, role, is_active });
const GRANT = { 'user-management': { read: true, create: true, update: true, delete: true } };

describe('checkUserAction (pure)', () => {
  it.each([
    // [label, actor, target, action, changes, allowed?]
    ['super admin edits a manager', actor(1, 'superadmin'), user(3, 'manager'), 'update', { full_name: 'x' }, true],
    ['super admin creates an admin', actor(1, 'superadmin'), null, 'create', { role: 'admin' }, true],
    ['super admin deactivates an admin', actor(1, 'superadmin'), user(2, 'admin'), 'update', { is_active: false }, true],
    ['nobody assigns superadmin', actor(1, 'superadmin'), user(3, 'manager'), 'update', { role: 'superadmin' }, false],
    ['nobody creates a superadmin', actor(1, 'superadmin'), null, 'create', { role: 'superadmin' }, false],
    ['super admin edits his own profile', actor(1, 'superadmin'), user(1, 'superadmin'), 'update', { full_name: 'Boss' }, true],
    ['super admin cannot demote himself', actor(1, 'superadmin'), user(1, 'superadmin'), 'update', { role: 'admin' }, false],
    ['super admin cannot deactivate himself', actor(1, 'superadmin'), user(1, 'superadmin'), 'update', { is_active: false }, false],
    ['super admin cannot delete himself', actor(1, 'superadmin'), user(1, 'superadmin'), 'delete', {}, false],
    ['admin cannot edit the super admin', actor(2, 'admin'), user(1, 'superadmin'), 'update', { full_name: 'x' }, false],
    ['admin cannot reset the super admin password', actor(2, 'admin'), user(1, 'superadmin'), 'password', {}, false],
    ['admin cannot delete the super admin', actor(2, 'admin'), user(1, 'superadmin'), 'delete', {}, false],
    ['admin manages a cashier', actor(2, 'admin'), user(4, 'cashier'), 'update', { role: 'manager' }, true],
    ['admin cannot touch another admin', actor(2, 'admin'), user(5, 'admin'), 'update', { full_name: 'x' }, false],
    ['admin cannot promote to admin', actor(2, 'admin'), user(4, 'cashier'), 'update', { role: 'admin' }, false],
    ['admin cannot create an admin', actor(2, 'admin'), null, 'create', { role: 'admin' }, false],
    ['admin sets a cashier’s permissions', actor(2, 'admin'), user(4, 'cashier'), 'permissions', {}, true],
    ['manager manages nobody', actor(3, 'manager'), user(4, 'cashier'), 'update', { full_name: 'x' }, false],
    ['manager creates nobody', actor(3, 'manager'), null, 'create', { role: 'cashier' }, false],
    ['cashier deletes nobody', actor(4, 'cashier'), user(6, 'cashier'), 'delete', {}, false],
    ['granted manager creates a cashier', actor(3, 'manager', GRANT), null, 'create', { role: 'cashier' }, true],
    ['granted manager cannot create an admin', actor(3, 'manager', GRANT), null, 'create', { role: 'admin' }, false],
    ['granted manager cannot touch an admin', actor(3, 'manager', GRANT), user(2, 'admin'), 'password', {}, false],
    ['granted manager never sets permissions', actor(3, 'manager', GRANT), user(4, 'cashier'), 'permissions', {}, false],
    ['a cashier cannot promote herself', actor(4, 'cashier'), user(4, 'cashier'), 'update', { role: 'manager' }, false],
    ['a cashier edits her own profile', actor(4, 'cashier'), user(4, 'cashier'), 'update', { full_name: 'Kim B.' }, true],
    ['a cashier changes her own password', actor(4, 'cashier'), user(4, 'cashier'), 'password', {}, true],
    ['nobody edits their own permissions', actor(2, 'admin'), user(2, 'admin'), 'permissions', {}, false],
    ['no session', null, user(4, 'cashier'), 'update', {}, false],
  ])('%s', (_label, who, target, action, changes, allowed) => {
    const refusal = checkUserAction({ actor: who, target, action, changes });
    expect(refusal === null).toBe(allowed);
  });
});

describe('through the real handlers', () => {
  let main;
  const S = { superadmin: 1, admin: 2, manager: 3, cashier: 4, grantedManager: 5 };
  const id = {};

  beforeEach(async () => {
    activeSessions.clear();
    activeSessions.now = () => Date.now();
    main = await createTemplateMain();
    registerAuthHandlers(main.ipc, main.auth, main.db);
    id.superadmin = (await main.invoke('create-admin-user', S.superadmin, { username: 'boss', password: 'Secret-123', fullName: 'Boss' })).id;
    id.admin = await main.createUser({ username: 'ada', role: 'admin' });
    id.manager = await main.createUser({ username: 'mia', role: 'manager' });
    id.cashier = await main.createUser({ username: 'kim', role: 'cashier' });
    id.grantedManager = await main.createUser({ username: 'max', role: 'manager', modules: [moduleRow('user-management', { read: 1, create: 1, update: 1, del: 1 })] });
    for (const who of ['admin', 'manager', 'cashier', 'grantedManager']) {
      await main.quietly(() => sessions.startSession(main.db, { sender: { id: S[who] } }, id[who]));
    }
  });
  afterEach(async () => {
    activeSessions.clear();
    await main.close();
  });

  const role = async (userId) => (await main.db.getRow('SELECT role, is_active FROM users WHERE id = ?', [userId]));

  it('the super admin cannot be demoted, deactivated or deleted, by anyone', async () => {
    await expect(main.invoke('update-user', S.admin, id.superadmin, { role: 'admin' })).rejects.toThrow('super administrateur');
    await expect(main.invoke('delete-user', S.admin, id.superadmin)).rejects.toThrow('super administrateur');
    await expect(main.invoke('update-user', S.superadmin, id.superadmin, { is_active: false })).rejects.toThrow('propre');
    await expect(main.invoke('delete-user', S.superadmin, id.superadmin)).rejects.toThrow('propre compte');
    expect(await role(id.superadmin)).toEqual({ role: 'superadmin', is_active: 1 });
  });

  it('a cashier cannot add a user; an admin can add a cashier but not an admin', async () => {
    await expect(main.invoke('add-user', S.cashier, { username: 'new1', password: 'Passw0rd-x', role: 'cashier' })).rejects.toThrow('gestion des utilisateurs');
    await main.invoke('add-user', S.admin, { username: 'new2', password: 'Passw0rd-x', role: 'cashier' });
    await expect(main.invoke('add-user', S.admin, { username: 'new3', password: 'Passw0rd-x', role: 'admin' })).rejects.toThrow('super administrateur');
    await main.invoke('add-user', S.superadmin, { username: 'new4', password: 'Passw0rd-x', role: 'admin' });
    const names = (await main.db.getData('SELECT username FROM users ORDER BY id')).map((r) => r.username);
    expect(names).toEqual(['boss', 'ada', 'mia', 'kim', 'max', 'new2', 'new4']);
  });

  it('a granted manager manages a cashier, never an admin', async () => {
    await main.invoke('update-user', S.grantedManager, id.cashier, { full_name: 'Kim B.' });
    await expect(main.invoke('admin-reset-password', S.grantedManager, id.admin, 'Hijack3d-x')).rejects.toThrow('administrateur');
    await expect(main.invoke('set-user-pin', S.grantedManager, id.admin, '1234', true)).rejects.toThrow('administrateur');
  });

  it('nobody promotes themselves', async () => {
    await expect(main.invoke('update-user', S.cashier, id.cashier, { role: 'manager' })).rejects.toThrow('propre rôle');
    await expect(main.invoke('update-user', S.manager, id.manager, { role: 'admin' })).rejects.toThrow('propre rôle');
    expect(await role(id.cashier)).toEqual({ role: 'cashier', is_active: 1 });
  });

  it('an admin deactivates a cashier, whose open session then ends', async () => {
    await main.invoke('update-user', S.admin, id.cashier, { is_active: false });
    expect((await role(id.cashier)).is_active).toBe(0);
    expect(sessions.getSession({ sender: { id: S.cashier } })).toBeNull();
  });

  it('no session: every user-management channel refuses', async () => {
    for (const [channel, args] of [['add-user', [{ username: 'z', password: 'Passw0rd-x' }]], ['update-user', [id.cashier, {}]], ['delete-user', [id.cashier]], ['admin-reset-password', [id.cashier, 'x']], ['set-user-pin', [id.cashier, '1', true]], ['set-user-modules', [id.cashier, []]]]) {
      await expect(main.invoke(channel, 99, ...args)).rejects.toThrow('Non authentifié');
    }
  });
});
