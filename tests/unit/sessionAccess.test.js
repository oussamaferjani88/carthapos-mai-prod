/**
 * M6: `session:access` (pos-template/src/electron/handlers/ipc-auth-handlers.cjs) — what
 * the caller's SESSION may do per module, decided by the main process (the design
 * chrome's page list and landing page come from it). No session: refused.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, cashier: 2, clerk: 3, manager: 4 };

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier' }),
    clerk: await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('inventory', { read: 1, create: 1, update: 1 }), moduleRow('dashboard')] }),
    manager: await main.createUser({ username: 'mia', role: 'manager' }),
  };
  for (const [who, id] of Object.entries(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, id));
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const reads = (access) => Object.entries(access.modules).filter(([, rights]) => rights.read).map(([module]) => module);

describe('session:access', () => {
  it('no session: refused', async () => {
    await expect(main.invoke('session:access', 99)).rejects.toThrow('Non authentifié');
  });

  it('an admin may do everything', async () => {
    const access = await main.invoke('session:access', SENDER.admin);
    expect(access.isAdmin).toBe(true);
    expect(Object.values(access.modules).every((rights) => rights.read && rights.create && rights.update && rights.delete)).toBe(true);
  });

  it('a cashier with no rows: the role defaults (sales all, tables Lecture, kitchen Lecture and update)', async () => {
    const access = await main.invoke('session:access', SENDER.cashier);
    expect(access).toEqual(expect.objectContaining({ role: 'cashier', isAdmin: false }));
    expect(reads(access).sort()).toEqual(['kitchen', 'sales', 'tables']);
    expect(access.modules.sales).toEqual({ read: true, create: true, update: true, delete: true });
    expect(access.modules.reports.read).toBe(false);
    expect(access.modules.tables).toEqual({ read: true, create: false, update: false, delete: false });
    expect(access.modules.kitchen).toEqual({ read: true, create: false, update: true, delete: false });
  });

  it('a user with rows: exactly the rows', async () => {
    const access = await main.invoke('session:access', SENDER.clerk);
    expect(reads(access)).toEqual(['dashboard', 'inventory']);
    expect(access.modules.inventory).toEqual({ read: true, create: true, update: true, delete: false });
  });

  it('a manager: everything but user-management', async () => {
    const access = await main.invoke('session:access', SENDER.manager);
    expect(access.modules['user-management'].read).toBe(false);
    expect(access.modules.settings.read && access.modules.dashboard.read).toBe(true);
  });
});
