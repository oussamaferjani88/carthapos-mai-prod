/**
 * M7 item 4: the data-changing handlers check the session's permission
 * (pos-template/src/electron/security/channelRules.cjs wraps the REAL handlers of
 * ipc-sales / ipc-cash-register / ipc-stock / ipc-database / ipc-customer /
 * ipc-reports). Per channel: refused with no session, refused without the
 * permission, and an allowed caller reaches the original handler unchanged.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const H = (name) => require(path.join(ELECTRON, 'handlers', name));
const { RULES, installIpcGuard } = require(path.join(ELECTRON, 'security', 'channelRules.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, manager: 2, cashier: 3, salesless: 4, stockClerk: 5 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  const ipc = installIpcGuard(main.ipc);
  H('ipc-sales-handlers.cjs').registerSalesHandlers(ipc, main.db);
  H('ipc-cash-register-handlers.cjs').registerCaisseHandlers(ipc, main.db);
  H('ipc-stock-handlers.cjs').registerStockHandlers(ipc, main.db);
  H('ipc-customer-handlers.cjs').registerCustomerHandlers(ipc, main.db);
  H('ipc-reports-handlers.cjs').registerReportsHandlers(ipc, main.db);
  H('ipc-printing-handlers.cjs').registerPrintingHandlers(ipc, main.db, { hasModule: async () => true });
  H('ipc-database-handlers.cjs').registerDatabaseHandlers(() => main.db.db, ipc, main.db);

  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.manager = await main.createUser({ username: 'mia', role: 'manager' }); // no rows: everything but user-management
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' }); // no rows: sales (all) + reports (read)
  ids.salesless = await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('dashboard')] }); // configured: no sales
  ids.stockClerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('sales', { read: 1, create: 1, update: 1, del: 1 }), moduleRow('inventory', { read: 1, create: 1, update: 1 })] });
  for (const [who, sender] of Object.entries(SENDER)) {
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: sender } }, ids[who]));
  }
  await main.db.runQuery("INSERT INTO products (id, name, price, cost_price, stock, min_stock) VALUES (1, 'Café', 2.5, 0.8, 10, 2)");
  await main.db.runQuery("INSERT INTO customers (id, name) VALUES (1, 'Amel')");
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const ACCESS = /Non authentifié|Accès refusé: permission/;

/** Who lacks the permission for each module (by the template's model). */
const REFUSED_SENDER = { sales: SENDER.salesless, inventory: SENDER.cashier, customers: SENDER.cashier };

// The channels of the handler files registered above (M7 item 4).
const M7_CHANNELS = Object.entries(RULES)
  .filter(([, rule]) => rule.anyOf.length === 1 && ['sales', 'inventory', 'customers'].includes(rule.anyOf[0][0]))
  // hardware and the designed Sales page (pos:*, tests/unit/posSales.test.js) are other handler files
  .filter(([channel]) => !channel.startsWith('hardware:') && !channel.startsWith('pos:') && channel !== 'log-cash-drawer-event')
  .map(([channel, rule]) => [channel, rule.anyOf[0]]);

describe.each(M7_CHANNELS)('%s', (channel, [module, action]) => {
  it('is refused with no session', async () => {
    await expect(main.invoke(channel, 99, {})).rejects.toThrow('Non authentifié');
  });

  it(`is refused without « ${module} » ${action}`, async () => {
    await expect(main.invoke(channel, REFUSED_SENDER[module], {})).rejects.toThrow(`Accès refusé: permission « ${module} »`);
  });

  it('lets an allowed user reach the original handler', async () => {
    // The manager (role defaults) may do all of these; the handler then runs with the
    // same arguments as before: it may resolve, or fail on its own validation, but never
    // on access.
    const outcome = await main.invoke(channel, SENDER.manager, {}).then(() => 'resolved', (error) => error.message);
    expect(String(outcome)).not.toMatch(ACCESS);
  });
});

describe('allowed calls keep their success behaviour', () => {
  it('add-sale by a cashier (sales Écriture by role default) records the sale and moves stock', async () => {
    const result = await main.invoke('add-sale', SENDER.cashier, {
      items: [{ id: 1, name: 'Café', quantity: 2, price: 2.5 }], subtotal: 4.17, total: 5, tax: 0.83, payment_method: 'cash', user_id: ids.cashier,
    });
    expect(result).toBeTruthy();
    expect(await main.db.getRow('SELECT COUNT(*) AS n, SUM(total) AS t FROM sales')).toEqual({ n: 1, t: 5 });
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 8 });
  });

  it('stock:adjust: refused for the cashier, done by a clerk granted inventory Écriture', async () => {
    await expect(main.invoke('stock:adjust', SENDER.cashier, { product_id: 1, new_stock: 3 })).rejects.toThrow('Accès refusé: permission « inventory »');
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 10 });
    await main.invoke('stock:adjust', SENDER.stockClerk, { product_id: 1, new_stock: 3, reason: 'inventaire' });
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 3 });
  });

  it('add-product / add-customer by the admin', async () => {
    await main.invoke('add-product', SENDER.admin, { name: 'Thé', price: 3, category: 'Boissons', stock: 5 });
    await main.invoke('add-customer', SENDER.admin, { name: 'Karim', phone: '+216 20 000 000' });
    expect(await main.db.getRow("SELECT COUNT(*) AS n FROM products WHERE name = 'Thé'")).toEqual({ n: 1 });
    expect(await main.db.getRow("SELECT COUNT(*) AS n FROM customers WHERE name = 'Karim'")).toEqual({ n: 1 });
  });

  it('caisse:open-shift by a cashier opens the till', async () => {
    await main.invoke('caisse:open-shift', SENDER.cashier, { user_id: ids.cashier, user_name: 'kim', opening_float: 150 });
    expect(await main.db.getRow("SELECT COUNT(*) AS n, opening_float AS f FROM shifts WHERE status = 'open'")).toEqual({ n: 1, f: 150 });
  });

  it('a renderer-sent "perms" can no longer stand in for the session', async () => {
    // The old check allowed any call that omitted `perms`; the session guard comes first.
    await expect(main.invoke('delete-customer', SENDER.cashier, 1)).rejects.toThrow('Accès refusé');
    await expect(main.invoke('delete-customer', SENDER.cashier, 1, { canDelete: true })).rejects.toThrow('Accès refusé');
    expect(await main.db.getRow('SELECT COUNT(*) AS n FROM customers WHERE id = 1')).toEqual({ n: 1 });
  });
});
