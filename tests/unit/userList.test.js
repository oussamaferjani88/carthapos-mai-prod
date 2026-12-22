/**
 * M7b item 3: get-users. Its screens (pos-template/src): UserManagementAdvanced.jsx
 * (needs every field; the page itself needs user-management) and Tables.jsx (server
 * pickers: id, full_name / username, is_server). Only a session with the user-management
 * permission gets e-mails, phones and badge ids; everyone else gets the picker fields;
 * no session gets nothing.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, cashier: 2, manager: 3, userManager: 4 };
const CONTACT = ['email', 'phone', 'badge_id', 'use_pin', 'last_login'];

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier' }),
    manager: await main.createUser({ username: 'mia', role: 'manager' }), // defaults: no user-management
    userManager: await main.createUser({ username: 'rh', role: 'cashier', modules: [moduleRow('user-management')] }),
  };
  await main.db.runQuery("UPDATE users SET email = 'kim@cafe.tn', phone = '+216 20 111 222', badge_id = 'B-77', is_server = 1 WHERE username = 'kim'");
  for (const [who, id] of Object.entries(ids)) {
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, id));
  }
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const kim = (users) => users.find((u) => u.username === 'kim');

describe('get-users', () => {
  it('a cashier gets the picker fields only: no e-mail, phone or badge', async () => {
    const users = await main.invoke('get-users', SENDER.cashier);
    expect(users.length).toBe(4);
    for (const user of users) {
      for (const field of CONTACT) expect([user.username, field, field in user]).toEqual([user.username, field, false]);
    }
    expect(kim(users)).toEqual({ id: expect.any(Number), username: 'kim', full_name: 'kim', role: 'cashier', is_active: 1, is_server: 1, avatar_url: null });
  });

  it('a manager without user-management gets the same minimum', async () => {
    const users = await main.invoke('get-users', SENDER.manager);
    expect(Object.keys(kim(users)).sort()).toEqual(['avatar_url', 'full_name', 'id', 'is_active', 'is_server', 'role', 'username']);
  });

  it('an admin and a user granted user-management get the contact details', async () => {
    for (const sender of [SENDER.admin, SENDER.userManager]) {
      const users = await main.invoke('get-users', sender);
      expect(kim(users)).toEqual(expect.objectContaining({ email: 'kim@cafe.tn', phone: '+216 20 111 222', badge_id: 'B-77', is_server: 1 }));
    }
  });

  it('no session: refused', async () => {
    await expect(main.invoke('get-users', 99)).rejects.toThrow('Non authentifié');
  });

  it('the login list never carries contact details', async () => {
    const users = await main.invoke('get-active-users-for-login', 99);
    for (const field of ['email', 'phone', 'badge_id', 'password_hash', 'pin_hash']) expect(field in kim(users)).toBe(false);
  });
});
