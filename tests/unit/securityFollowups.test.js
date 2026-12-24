/**
 * M6 item 4, the M7b follow-ups this task touches:
 *  (a) `add-sale` (the template's own sale screens) checks its lines and money against
 *      the database: DB prices only, totals consistent with them, no paid sale beyond
 *      the stock of a managed product (pos-template/src/electron/sales/legacySaleCheck.cjs);
 *  (b) the Sales, Inventory, Customers and Reports reads need the module's Lecture
 *      (security/channelRules.cjs READ_RULES), and get-user-modules /
 *      check-user-permission answer about another user only to an admin or to user
 *      management.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, cashier: 2, clerk: 3, rh: 4, nobody: 99 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' }); // sales (all) + reports (Lecture)
  ids.clerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('inventory', { read: 1, create: 1, update: 1 })] });
  ids.rh = await main.createUser({ username: 'rh', role: 'cashier', modules: [moduleRow('user-management')] });
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery("INSERT INTO products (id, name, price, stock, min_stock, manage_stock) VALUES (1, 'Café', 2.5, 3, 1, 1), (2, 'Eau', 1.1, 0, 0, 0)");
  await main.db.runQuery("INSERT INTO customers (id, name) VALUES (1, 'Amel')");
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const outcome = (channel, sender, ...args) => main.invoke(channel, sender, ...args).then((value) => ({ value }), (error) => ({ thrown: error.message }));
const count = async (sql) => (await main.db.getRow(sql)).n;

describe('(a) add-sale checks the screen against the database', () => {
  it('the template Sales page\'s payload (subtotal = gross, total = gross − discount, VAT inside) is accepted', async () => {
    const result = await main.invoke('add-sale', SENDER.cashier, {
      items: [{ id: 1, name: 'Café', quantity: 2, price: 2.5, vat_rate: 19, vat_amount: 0.8 }],
      subtotal: 5, discount: 0.5, tax: 0.72, total: 4.5, payment_method: 'cash',
    });
    expect(result.receipt_number).toBe('R000001');
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 1 });
  });

  it('QuickService\'s payload ({ product_id, unit_price }, VAT inside the total) is accepted and its line now names the product', async () => {
    await main.invoke('add-sale', SENDER.cashier, { items: [{ product_id: 1, quantity: 1, unit_price: 2.5, total_price: 2.5 }], total: 2.5, tax: 0.4, payment_method: 'card' });
    expect(await main.db.getRow('SELECT product_id, quantity, price FROM sale_items')).toEqual({ product_id: 1, quantity: 1, price: 2.5 });
  });

  it('a lowered price is refused and nothing is written', async () => {
    const tampered = await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 1, price: 0.01 }], subtotal: 0.01, total: 0.01, tax: 0, payment_method: 'cash' });
    expect(tampered.thrown).toMatch('Vente refusée: prix de « Café » différent du prix enregistré');
    expect(await count('SELECT COUNT(*) AS n FROM sales')).toBe(0);
  });

  it('VAT added on top of prices that already include it (the old double charge) is refused', async () => {
    const doubled = await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 2, price: 2.5 }], subtotal: 5, discount: 0, tax: 0.95, total: 5.95, payment_method: 'cash' });
    expect(doubled.thrown).toMatch('le total ne correspond pas aux articles');
  });

  it('a total that does not match the database prices is refused', async () => {
    const tampered = await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 2, price: 2.5 }], subtotal: 5, total: 1, tax: 0, payment_method: 'cash' });
    expect(tampered.thrown).toMatch('le total ne correspond pas aux articles');
    expect((await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 1, price: 2.5 }], total: 2.5, tax: 0, discount: 9, payment_method: 'cash' })).thrown).toMatch('remise invalide');
    expect(await count('SELECT COUNT(*) AS n FROM sales')).toBe(0);
  });

  it('a paid sale beyond the stock is refused (it used to go below zero); an unmanaged product sells', async () => {
    const short = await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 4, price: 2.5 }], subtotal: 10, total: 10, tax: 0, payment_method: 'cash' });
    expect(short.thrown).toMatch('stock insuffisant pour « Café » (3)');
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 3 });
    expect(await count('SELECT COUNT(*) AS n FROM sales')).toBe(0);
    expect((await outcome('add-sale', SENDER.cashier, { items: [{ id: 2, quantity: 5, price: 1.1 }], total: 5.5, tax: 0, payment_method: 'cash' })).value).toEqual(expect.objectContaining({ receipt_number: 'R000001' }));
  });

  it('a pending sale (to pay later) moves no stock, so it is not stock-checked', async () => {
    const pending = await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 4, price: 2.5 }], total: 10, tax: 0, status: 'pending' });
    expect(pending.value).toEqual(expect.objectContaining({ id: 1 }));
    expect(await main.db.getRow('SELECT stock FROM products WHERE id = 1')).toEqual({ stock: 3 });
  });

  it('an unknown product or a fractional quantity is refused', async () => {
    expect((await outcome('add-sale', SENDER.cashier, { items: [{ id: 9, quantity: 1, price: 1 }], total: 1, tax: 0 })).thrown).toMatch('article #9 introuvable');
    expect((await outcome('add-sale', SENDER.cashier, { items: [{ id: 1, quantity: 0.5, price: 2.5 }], total: 1.25, tax: 0 })).thrown).toMatch('quantité invalide');
  });
});

describe('(b) module Lecture on the reads', () => {
  const allowed = async (channel, sender, ...args) => !(await outcome(channel, sender, ...args)).thrown;

  it('no session: refused', async () => {
    for (const channel of ['get-products', 'get-customers', 'stock:get-summary', 'report:dashboard', 'get-sales-history', 'caisse:get-active-shift']) {
      expect([channel, (await outcome(channel, SENDER.nobody)).thrown]).toEqual([channel, expect.stringContaining('Non authentifié')]);
    }
  });

  it('a cashier (sales, tables, kitchen): the till\'s reads; not the reports, stock or customer files', async () => {
    for (const channel of ['get-products', 'get-families', 'get-vat-rates', 'get-customers', 'get-held-orders', 'caisse:get-active-shift', 'get-tables', 'get-active-kitchen-orders']) {
      expect([channel, await allowed(channel, SENDER.cashier, {})]).toEqual([channel, true]);
    }
    for (const channel of ['stock:get-summary', 'stock:get-movements', 'get-customer-stats', 'get-customer-purchases', 'report:dashboard', 'report:transactions']) {
      expect([channel, (await outcome(channel, SENDER.cashier, 1)).thrown]).toEqual([channel, expect.stringContaining('Accès refusé: permission')]);
    }
  });

  it('a stock clerk (inventory only): products and stock; not the sales, customers or reports', async () => {
    for (const channel of ['get-products', 'get-families', 'stock:get-summary', 'stock:alerts', 'stock:inventory-value']) {
      expect([channel, await allowed(channel, SENDER.clerk, {})]).toEqual([channel, true]);
    }
    for (const channel of ['get-sales-history', 'get-customers', 'report:dashboard', 'caisse:get-shift-history']) {
      expect([channel, (await outcome(channel, SENDER.clerk, {})).thrown]).toEqual([channel, expect.stringContaining('Accès refusé: permission')]);
    }
  });
});

describe('(b) get-user-modules / check-user-permission answer only about yourself', () => {
  it('a cashier: herself yes, another user no', async () => {
    expect(await main.invoke('get-user-modules', SENDER.cashier, ids.cashier)).toEqual(expect.any(Object));
    expect((await outcome('get-user-modules', SENDER.cashier, ids.clerk)).thrown).toMatch('Accès refusé: vous ne pouvez consulter que vos propres permissions');
    expect((await outcome('check-user-permission', SENDER.cashier, ids.clerk, 'inventory', 'read')).thrown).toMatch('Accès refusé');
    // answered (the template's own checkUserPermission decides the value, unchanged)
    expect((await outcome('check-user-permission', SENDER.cashier, ids.cashier, 'sales', 'create')).thrown).toBeUndefined();
  });

  it('an admin and a user-management user may ask about others', async () => {
    const rows = await main.invoke('get-user-modules', SENDER.admin, ids.clerk);
    expect(rows.map((r) => r.module_name)).toContain('inventory');
    expect((await main.invoke('get-user-modules', SENDER.rh, ids.clerk)).map((r) => r.module_name)).toContain('inventory');
    expect(await main.invoke('check-user-permission', SENDER.admin, ids.clerk, 'inventory', 'update')).toBe(true);
  });

  it('no session: refused', async () => {
    expect((await outcome('get-user-modules', SENDER.nobody, ids.cashier)).thrown).toMatch('Non authentifié');
  });
});
