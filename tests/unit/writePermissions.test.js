/**
 * M7b item 2: the remaining data-changing channels check the session's permission
 * (pos-template/src/electron/security/channelRules.cjs): settings changes (admin only),
 * tables / zones / reservations, kitchen, suppliers, appointments, services, customers,
 * bi:export and the cash drawer. The whole app is registered as electron-modular.cjs
 * does. Per channel: refused with no session, refused without the permission, and an
 * allowed caller reaches the original handler; per group, a real call and its effect.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const { RULES, ADMIN_CHANNELS } = require(path.join(ELECTRON, 'security', 'channelRules.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, manager: 2, cashier: 3, reportsOnly: 4, cook: 5, stockClerk: 6, nobody: 99 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.manager = await main.createUser({ username: 'mia', role: 'manager' }); // defaults: all but user-management
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' }); // defaults: sales (all), tables (read), kitchen (read, update)
  ids.reportsOnly = await main.createUser({ username: 'rita', role: 'cashier', modules: [moduleRow('reports')] });
  ids.cook = await main.createUser({ username: 'chef', role: 'cashier', modules: [moduleRow('kitchen', { read: 1, create: 1, update: 1, del: 1 })] });
  ids.stockClerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('inventory', { read: 1, create: 1, update: 1, del: 1 })] });
  for (const who of Object.keys(ids)) {
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  }
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const outcome = (channel, sender, ...args) => main.invoke(channel, sender, ...args).then(() => 'resolved', (error) => error.message);
const count = async (sql) => (await main.db.getRow(sql)).n;
const ACCESS = /Non authentifié|Accès refusé: (permission|réservé)/;

// Arguments that let a handler finish (bulk-add-tables never resolves on an empty range).
const ARGS = { 'bulk-add-tables': [{ prefix: 'B', start: 1, end: 1 }] };
const argsOf = (channel) => ARGS[channel] || [{}];

describe('every guarded channel', () => {
  it('a permission channel is refused with no session and without the permission', async () => {
    for (const channel of Object.keys(RULES)) {
      expect([channel, await outcome(channel, SENDER.nobody, ...argsOf(channel))]).toEqual([channel, expect.stringContaining('Non authentifié')]);
      expect([channel, await outcome(channel, SENDER.reportsOnly, ...argsOf(channel))]).toEqual([channel, expect.stringContaining('Accès refusé: permission')]);
    }
  });

  it('an allowed user reaches the handler of every permission channel', async () => {
    // The manager's role defaults allow every module but user-management. The handler
    // then runs as before: it may resolve or fail its own validation, never on access.
    for (const channel of Object.keys(RULES)) {
      expect([channel, await outcome(channel, SENDER.manager, ...argsOf(channel))]).toEqual([channel, expect.not.stringMatching(ACCESS)]);
    }
  });

  it('an admin-only channel is refused with no session, for a manager and a cashier; an admin reaches it', async () => {
    for (const channel of ADMIN_CHANNELS) {
      expect([channel, await outcome(channel, SENDER.nobody, 'businessName', 'X')]).toEqual([channel, expect.stringContaining('Non authentifié')]);
      for (const sender of [SENDER.manager, SENDER.cashier]) {
        expect([channel, await outcome(channel, sender, 'businessName', 'X')]).toEqual([channel, expect.stringContaining('Accès refusé: réservé aux administrateurs')]);
      }
      expect([channel, await outcome(channel, SENDER.admin, 'businessName', 'X')]).toEqual([channel, expect.not.stringMatching(ACCESS)]);
    }
  });
});

describe('settings changes (admin only)', () => {
  it('the admin changes a setting; manager, cashier and no session cannot', async () => {
    expect(await main.invoke('settings:set', SENDER.admin, 'businessName', 'Café Tuiles')).toEqual({ success: true });
    for (const sender of [SENDER.manager, SENDER.cashier, SENDER.nobody]) {
      expect(await outcome('settings:set', sender, 'businessName', 'Pirate')).toMatch(ACCESS);
      expect(await outcome('settings:import', sender, JSON.stringify({ settings: { businessName: 'Pirate' } }))).toMatch(ACCESS);
    }
    expect(await main.db.getRow("SELECT value FROM settings WHERE key = 'businessName'")).toEqual({ value: 'Café Tuiles' });
  });

  it('VAT rates: admin adds, manager refused', async () => {
    await main.invoke('add-vat-rate', SENDER.admin, { name: 'TVA 19', rate: 19 });
    expect(await outcome('add-vat-rate', SENDER.manager, { name: 'TVA 0', rate: 0 })).toMatch('réservé aux administrateurs');
    expect(await count("SELECT COUNT(*) AS n FROM vat_rates WHERE name LIKE 'TVA %'")).toBe(1);
  });
});

describe('tables, zones and reservations', () => {
  it('a manager adds a table, a zone and a reservation; the cashier cannot', async () => {
    const before = await count('SELECT COUNT(*) AS n FROM restaurant_tables');
    await main.invoke('add-table', SENDER.manager, { table_number: 'T42', capacity: 4 });
    await main.invoke('add-zone', SENDER.manager, { name: 'Terrasse' });
    expect(await outcome('add-table', SENDER.cashier, { table_number: 'T43', capacity: 2 })).toMatch('Accès refusé: permission « tables »');
    expect(await outcome('add-zone', SENDER.cashier, { name: 'Cave' })).toMatch('Accès refusé: permission « tables »');
    expect(await outcome('add-table', SENDER.nobody, { table_number: 'T44', capacity: 2 })).toMatch('Non authentifié');
    expect(await count('SELECT COUNT(*) AS n FROM restaurant_tables')).toBe(before + 1);
    const table = await main.db.getRow("SELECT id FROM restaurant_tables WHERE table_number = 'T42'");
    await main.invoke('add-reservation', SENDER.manager, { table_id: table.id, customer_name: 'Amel', guests: 2, reservation_date: '2026-10-28', reservation_time: '20:00' });
    expect(await outcome('add-reservation', SENDER.cashier, { table_id: table.id, customer_name: 'X', guests: 2, reservation_date: '2026-10-28', reservation_time: '21:00' })).toMatch('Accès refusé');
    expect(await count('SELECT COUNT(*) AS n FROM table_reservations')).toBe(1);
  });

  it('the till (sales Écriture) may occupy a table; a user with neither tables nor sales cannot', async () => {
    await main.invoke('add-table', SENDER.manager, { table_number: 'T7', capacity: 4 });
    const { id } = await main.db.getRow("SELECT id FROM restaurant_tables WHERE table_number = 'T7'");
    await main.invoke('update-table-status', SENDER.cashier, id, 'occupied');
    expect(await main.db.getRow('SELECT status FROM restaurant_tables WHERE id = ?', [id])).toEqual({ status: 'occupied' });
    expect(await outcome('update-table-status', SENDER.reportsOnly, id, 'available')).toMatch('Accès refusé: permission');
    expect(await outcome('update-table-status', SENDER.nobody, id, 'available')).toMatch('Non authentifié');
    expect(await main.db.getRow('SELECT status FROM restaurant_tables WHERE id = ?', [id])).toEqual({ status: 'occupied' });
  });
});

describe('kitchen', () => {
  const order = { table_number: '5', items: [{ name: 'Couscous', quantity: 1 }] };

  it('the till sends an order; the cashier and the cook move it, somebody without the kitchen cannot', async () => {
    const created = await main.invoke('add-kitchen-order', SENDER.cashier, order);
    const orderId = created?.id ?? (await main.db.getRow('SELECT id FROM kitchen_orders ORDER BY id DESC LIMIT 1')).id;
    expect(await outcome('update-kitchen-order-status', SENDER.reportsOnly, orderId, 'preparing')).toMatch('Accès refusé: permission « kitchen »');
    expect(await outcome('update-kitchen-order-status', SENDER.cashier, orderId, 'preparing')).not.toMatch(ACCESS);
    expect(await outcome('kitchen:delete-order', SENDER.cashier, orderId)).toMatch('Accès refusé: permission « kitchen »');
    expect(await outcome('update-kitchen-order-status', SENDER.nobody, orderId, 'preparing')).toMatch('Non authentifié');
    expect(await outcome('update-kitchen-order-status', SENDER.cook, orderId, 'preparing')).not.toMatch(ACCESS);
    expect(await outcome('add-kitchen-order', SENDER.reportsOnly, order)).toMatch('Accès refusé: permission');
  });

  it('departments: the cook adds one, the cashier cannot', async () => {
    const before = await count('SELECT COUNT(*) AS n FROM kitchen_departments');
    await main.invoke('add-kitchen-department', SENDER.cook, { name: 'Crêperie' });
    expect(await outcome('add-kitchen-department', SENDER.cashier, { name: 'Bar' })).toMatch('Accès refusé: permission « kitchen »');
    expect(await count('SELECT COUNT(*) AS n FROM kitchen_departments')).toBe(before + 1);
  });
});

describe('suppliers', () => {
  it('a stock clerk (inventory Écriture) adds a supplier; the cashier cannot', async () => {
    await main.invoke('add-supplier', SENDER.stockClerk, { name: 'Moulin du Sahel' });
    expect(await outcome('add-supplier', SENDER.cashier, { name: 'Faux' })).toMatch('Accès refusé: permission « suppliers »');
    expect(await outcome('add-supplier', SENDER.nobody, { name: 'Faux' })).toMatch('Non authentifié');
    expect(await count('SELECT COUNT(*) AS n FROM suppliers')).toBe(1);
  });
});

describe('appointments and services', () => {
  it('a manager adds a service and an appointment; the cashier cannot', async () => {
    await main.invoke('add-service', SENDER.manager, { name: 'Coupe', price: 20, duration: 30 });
    await main.invoke('add-appointment', SENDER.manager, { customerName: 'Amel', appointmentDate: '2026-10-28 10:00' });
    expect(await outcome('add-service', SENDER.cashier, { name: 'Faux', price: 1, duration: 5 })).toMatch('Accès refusé: permission « services »');
    expect(await outcome('add-appointment', SENDER.cashier, { customerName: 'X', appointmentDate: '2026-10-28 11:00' })).toMatch('Accès refusé: permission « appointments »');
    expect(await outcome('add-appointment', SENDER.nobody, { customerName: 'X', appointmentDate: '2026-10-28 11:00' })).toMatch('Non authentifié');
    expect(await count('SELECT COUNT(*) AS n FROM services')).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM appointments')).toBe(1);
  });
});

describe('customers', () => {
  it('a manager adds a customer; the cashier and no session cannot', async () => {
    await main.invoke('add-customer', SENDER.manager, { name: 'Karim' });
    expect(await outcome('add-customer', SENDER.cashier, { name: 'Faux' })).toMatch('Accès refusé: permission « customers »');
    expect(await outcome('add-customer', SENDER.nobody, { name: 'Faux' })).toMatch('Non authentifié');
    expect(await count("SELECT COUNT(*) AS n FROM customers WHERE name IN ('Karim', 'Faux')")).toBe(1);
  });
});

describe('bi:export', () => {
  it('needs Écriture on the reports: the cashier (Lecture) and no session are refused, the manager passes', async () => {
    expect(await outcome('bi:export', SENDER.cashier, {})).toMatch('Accès refusé: permission « reports » (Écriture)');
    expect(await outcome('bi:export', SENDER.nobody, {})).toMatch('Non authentifié');
    expect(await outcome('bi:export', SENDER.manager, {})).not.toMatch(ACCESS);
  });
});

describe('cash drawer', () => {
  it('the cashier opens it from the till; a user without sales and no session cannot', async () => {
    expect(await main.invoke('hardware:openCashDrawer', SENDER.cashier)).toEqual(expect.objectContaining({ success: true }));
    expect(await outcome('hardware:openCashDrawer', SENDER.reportsOnly)).toMatch('Accès refusé: permission « sales »');
    expect(await outcome('hardware:openCashDrawer', SENDER.nobody)).toMatch('Non authentifié');
    expect(await count("SELECT COUNT(*) AS n FROM cash_drawer_events WHERE action = 'drawer_open'")).toBe(1);
    expect(await outcome('hardware:testCashDrawer', SENDER.cashier)).toMatch('Accès refusé: permission « settings »');
  });
});
