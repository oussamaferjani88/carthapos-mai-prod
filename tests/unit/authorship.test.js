/**
 * M7b item 4: the author of a record is the main-process session user. A user_id (or
 * user name) sent by the screen is ignored; when it names someone else the main process
 * logs it ("[SECURITY] <channel>: user_id … ignored"). add-sale, caisse:open-shift,
 * stock:adjust / stock:add-movement, add-customer / update-customer audit entries,
 * log-audit-event and log-cash-drawer-event.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
let warnings;
const SENDER = { admin: 1, cashier: 2, clerk: 3 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' });
  ids.clerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('sales', { read: 1, create: 1, update: 1, del: 1 }), moduleRow('inventory', { read: 1, create: 1, update: 1 }), moduleRow('customers', { read: 1, create: 1, update: 1 })] });
  for (const who of Object.keys(ids)) {
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  }
  await main.db.runQuery("INSERT INTO products (id, name, price, cost_price, stock, min_stock) VALUES (1, 'Café', 2.5, 0.8, 10, 2)");
  warnings = [];
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

/** Calls a channel and keeps the [SECURITY] warnings it printed (other output silenced). */
async function call(channel, sender, ...args) {
  const saved = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  console.log = console.error = console.info = () => {};
  console.warn = (...parts) => { const line = parts.join(' '); if (line.includes('[SECURITY]')) warnings.push(line); };
  try {
    return await main.handlers[channel]({ sender: { id: sender } }, ...args);
  } finally {
    Object.assign(console, saved);
  }
}

describe('a screen cannot record another user as the author', () => {
  it('add-sale: a cashier sending the admin id records the sale under her own id', async () => {
    await call('add-sale', SENDER.cashier, { items: [{ id: 1, name: 'Café', quantity: 1, price: 2.5 }], subtotal: 2.08, total: 2.5, tax: 0.42, payment_method: 'cash', user_id: ids.admin });
    expect(await main.db.getRow('SELECT user_id FROM sales')).toEqual({ user_id: ids.cashier });
    expect(warnings).toEqual([`[SECURITY] add-sale: user_id ${ids.admin} sent by the renderer ignored; recorded as session user ${ids.cashier}`]);
  });

  it('add-sale without a user_id is recorded under the session user (no warning)', async () => {
    await call('add-sale', SENDER.cashier, { items: [{ id: 1, name: 'Café', quantity: 1, price: 2.5 }], subtotal: 2.08, total: 2.5, tax: 0.42, payment_method: 'cash' });
    expect(await main.db.getRow('SELECT user_id FROM sales')).toEqual({ user_id: ids.cashier });
    expect(warnings).toEqual([]);
  });

  it('caisse:open-shift: the till is opened for the session user, under her name', async () => {
    await call('caisse:open-shift', SENDER.cashier, { user_id: ids.admin, user_name: 'boss', opening_float: 100 });
    expect(await main.db.getRow("SELECT user_id, user_name FROM shifts WHERE status = 'open'")).toEqual({ user_id: ids.cashier, user_name: 'kim' });
    expect(warnings).toHaveLength(1);
    // and her sale then joins her own shift
    await call('add-sale', SENDER.cashier, { items: [{ id: 1, name: 'Café', quantity: 1, price: 2.5 }], subtotal: 2.08, total: 2.5, tax: 0.42, payment_method: 'cash', user_id: ids.cashier });
    expect((await main.db.getRow('SELECT shift_id FROM sales')).shift_id).toEqual((await main.db.getRow("SELECT id FROM shifts WHERE status = 'open'")).id);
  });

  it('stock:adjust and stock:add-movement carry the session user name', async () => {
    await call('stock:adjust', SENDER.clerk, { product_id: 1, new_stock: 12, reason: 'inventaire', user_id: ids.admin, user_name: 'boss' });
    await call('stock:add-movement', SENDER.clerk, { product_id: 1, product_name: 'Café', movement_type: 'in', quantity: 1, user_name: 'boss' });
    const names = (await main.db.getData('SELECT user_name FROM stock_movements ORDER BY id')).map((row) => row.user_name);
    expect(names).toEqual(['sam', 'sam']);
    expect(warnings).toHaveLength(1);
  });

  it('add-customer: the audit entry names the session user', async () => {
    await call('add-customer', SENDER.clerk, { name: 'Karim', created_by: ids.admin, created_by_name: 'boss' });
    expect(await main.db.getRow("SELECT user_id, user_name FROM audit_logs WHERE action_type = 'CUSTOMER_CREATE'")).toEqual({ user_id: ids.clerk, user_name: 'sam' });
  });

  it('log-audit-event and log-cash-drawer-event are the session user\'s', async () => {
    await call('log-audit-event', SENDER.cashier, { user_id: ids.admin, user_name: 'boss', action_type: 'DISCOUNT' });
    await call('log-cash-drawer-event', SENDER.cashier, { user_id: ids.admin, user_name: 'boss', action: 'drawer_open' });
    expect(await main.db.getRow("SELECT user_id, user_name FROM audit_logs WHERE action_type = 'DISCOUNT'")).toEqual({ user_id: ids.cashier, user_name: 'kim' });
    expect(await main.db.getRow("SELECT user_id, user_name FROM cash_drawer_events WHERE action = 'drawer_open'")).toEqual({ user_id: ids.cashier, user_name: 'kim' });
    expect(warnings).toHaveLength(2);
  });
});
