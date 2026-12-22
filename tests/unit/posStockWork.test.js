/**
 * Supplier deliveries, what the shop owes (stock/purchases.cjs, licence module `suppliers`)
 * and counting the shop (stock/stockCounts.cjs, every licence), over the template's handlers.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ALL_LICENCE_MODULES, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2 };
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);
const stockOf = async (id) => (await row('SELECT stock FROM products WHERE id = ?', [id])).stock;

async function start(options) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, options);
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier', modules: [moduleRow('sales', { create: 1 })] }),
  };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, family, stock, price_type, manage_stock, barcode) VALUES
    (1, 'Café', 10, 4, 'Épicerie', 'Épicerie', 10, 'ttc', 1, '611'),
    (2, 'Lait', 3, 1, 'Frais', 'Frais', 5, 'ttc', 1, '612'),
    (3, 'Sucre', 2, 0, 'Épicerie', 'Épicerie', 0, 'ttc', 1, NULL),
    (4, 'Menu midi', 15, 0, 'Menus', 'Menus', 0, 'ttc', 0, NULL)`);
  await main.db.runQuery("INSERT INTO suppliers (id, name) VALUES (1, 'Bondin'), (2, 'Centrale')");
}
beforeEach(() => start());
afterEach(async () => { await main.close?.(); });

const delivery = (extra = {}) => ({
  supplierId: 1, reference: 'F-88', lines: [{ productId: 1, quantity: 20, costCents: 500 }, { productId: 2, quantity: 10, costCents: 120 }], ...extra,
});

describe('supplier deliveries', () => {
  it('puts the units on the shelf, updates the cost and owes the rest', async () => {
    const result = await admin('pos:purchase-receive', delivery({ paidCents: 3000, method: 'cash' }));
    expect(result).toMatchObject({ ok: true, totalCents: 11200 });
    expect([await stockOf(1), await stockOf(2)]).toEqual([30, 15]);
    expect(await all('SELECT cost_price, supplier FROM products WHERE id IN (1, 2) ORDER BY id')).toEqual([{ cost_price: 5, supplier: 'Bondin' }, { cost_price: 1.2, supplier: 'Bondin' }]);
    expect(await all("SELECT movement_type, quantity, stock_after, user_name FROM stock_movements WHERE reference = ? ORDER BY id", [`ACHAT-${result.id}`]))
      .toEqual([{ movement_type: 'purchase', quantity: 20, stock_after: 30, user_name: 'boss' }, { movement_type: 'purchase', quantity: 10, stock_after: 15, user_name: 'boss' }]);
    expect((await admin('pos:supplier-accounts'))[1]).toMatchObject({ owedCents: 8200, boughtCents: 11200, deliveries: 1 });
    const [listed] = await admin('pos:purchases');
    expect(listed).toMatchObject({ supplierName: 'Bondin', reference: 'F-88', dueCents: 8200, cancelled: false });
    expect(listed.lines).toHaveLength(2);
  });

  it('refuses what is wrong and changes nothing', async () => {
    const code = async (extra) => (await admin('pos:purchase-receive', delivery(extra))).code;
    expect(await code({ lines: [] })).toBe('empty');
    expect(await code({ supplierId: 99 })).toBe('unknown-supplier');
    expect(await code({ lines: [{ productId: 1, quantity: 1.5, costCents: 1 }] })).toBe('invalid-quantity');
    expect(await code({ lines: [{ productId: 1, quantity: 2, costCents: -1 }] })).toBe('invalid-amount');
    expect(await code({ lines: [{ productId: 1, quantity: 2, costCents: 1 }, { productId: 1, quantity: 2, costCents: 1 }] })).toBe('duplicate');
    expect(await code({ lines: [{ productId: 1, quantity: 2, costCents: 1 }, { productId: 77, quantity: 2, costCents: 1 }] })).toBe('unknown-product');
    expect(await code({ paidCents: 999999, method: 'cash' })).toBe('too-much');
    expect(await code({ paidCents: 100 })).toBe('invalid-method');
    expect(await code({ date: '2999-01-01' })).toBe('invalid-date');
    expect(await stockOf(1)).toBe(10);
    expect((await row('SELECT COUNT(*) AS n FROM purchases')).n).toBe(0);
  });

  it('a free unit keeps the cost; a product not followed in stock moves nothing', async () => {
    await admin('pos:purchase-receive', delivery({ lines: [{ productId: 1, quantity: 2, costCents: 0 }, { productId: 4, quantity: 2, costCents: 700 }] }));
    expect((await row('SELECT cost_price FROM products WHERE id = 1')).cost_price).toBe(4);
    expect([await stockOf(1), await stockOf(4)]).toEqual([12, 0]);
  });

  it('pays the oldest delivery first, never more than what is owed', async () => {
    const first = await admin('pos:purchase-receive', delivery());
    const second = await admin('pos:purchase-receive', delivery());
    expect((await admin('pos:supplier-pay', { supplierId: 1, amountCents: 22401, method: 'cash' })).code).toBe('too-much');
    expect((await admin('pos:supplier-pay', { supplierId: 1, amountCents: 0, method: 'cash' })).code).toBe('invalid-amount');
    expect(await admin('pos:supplier-pay', { supplierId: 1, amountCents: 12000, method: 'cheque' })).toEqual({ ok: true, owedCents: 10400 });
    const due = Object.fromEntries((await admin('pos:purchases', 1)).map((d) => [d.id, d.dueCents]));
    expect(due).toEqual({ [first.id]: 0, [second.id]: 10400 });
    expect((await admin('pos:supplier-accounts'))[1].owedCents).toBe(10400);
  });

  it('a payment from the till leaves the drawer, and the Z report still balances', async () => {
    const paid = { paidCents: 4000, method: 'till' };
    expect((await admin('pos:purchase-receive', delivery(paid))).code).toBe('register-closed');
    expect(await stockOf(1)).toBe(10);
    const shift = await admin('caisse:open-shift', { opening_float: 50 });
    expect((await admin('pos:purchase-receive', delivery({ paidCents: 5001, method: 'till' }))).code).toBe('drawer-short');
    expect((await admin('pos:purchase-receive', delivery(paid))).ok).toBe(true);
    expect((await row('SELECT paid_out FROM shifts WHERE id = ?', [shift.id])).paid_out).toBe(40);
    expect((await admin('caisse:get-active-shift')).paid_out).toBe(40);
    const z = await admin('report:z-report', { shift_id: shift.id, closing_actual: 10 });
    expect(z.data).toMatchObject({ closing_expected: 10, difference: 0 });
  });

  it('cancelling takes the units back, restores the cost and keeps the money as a credit', async () => {
    const wrong = await admin('pos:purchase-receive', delivery({ paidCents: 1000, method: 'cash' }));
    expect((await admin('pos:purchase-cancel', wrong.id)).ok).toBe(true);
    expect([await stockOf(1), await stockOf(2)]).toEqual([10, 5]);
    expect((await row('SELECT cost_price FROM products WHERE id = 1')).cost_price).toBe(4);
    expect((await admin('pos:supplier-accounts'))[1].owedCents).toBe(-1000);
    expect((await admin('pos:purchase-cancel', wrong.id)).code).toBe('cancelled');
    const right = await admin('pos:purchase-receive', delivery());
    expect((await admin('pos:purchases', 1)).find((d) => d.id === right.id).dueCents).toBe(10200);
    expect(await admin('pos:supplier-pay', { supplierId: 1, amountCents: 10200, method: 'cash' })).toEqual({ ok: true, owedCents: 0 });
    expect((await admin('pos:supplier-accounts'))[1].owedCents).toBe(0);
  });

  it('refuses to cancel once units are gone', async () => {
    const { id } = await admin('pos:purchase-receive', delivery());
    await main.db.runQuery('UPDATE products SET stock = 3 WHERE id = 2');
    expect((await admin('pos:purchase-cancel', id)).code).toBe('already-sold');
    expect(await stockOf(1)).toBe(30);
  });

  it('a supplier with deliveries cannot be deleted; one without can', async () => {
    await admin('pos:purchase-receive', delivery());
    expect(await admin('delete-supplier', 1)).toMatchObject({ success: false });
    expect(await admin('delete-supplier', 2)).toEqual({ success: true });
    expect((await all('SELECT id FROM suppliers')).map((s) => s.id)).toContain(1);
  });

  it('a cashier without the Stock right records nothing', async () => {
    await expect(cashier('pos:purchase-receive', delivery())).rejects.toThrow('Accès refusé');
    await expect(cashier('pos:count-start')).rejects.toThrow('Accès refusé');
  });

  it('nothing about suppliers answers without the module; counting does', async () => {
    await main.close?.();
    await start({ licensedModules: ALL_LICENCE_MODULES.filter((name) => name !== 'suppliers') });
    for (const [channel, arg] of [['get-suppliers'], ['add-supplier', { name: 'X' }], ['pos:purchases'], ['pos:supplier-accounts'], ['pos:purchase-receive', delivery()], ['pos:purchase-cancel', 1], ['pos:supplier-pay', {}]]) {
      await expect(admin(channel, arg)).rejects.toThrow(/suppliers/);
    }
    expect((await admin('pos:count-start')).ok).toBe(true);
  });
});

describe('counting the shop', () => {
  const set = (productId, quantity) => admin('pos:count-set', { productId, quantity });
  const scan = (productId) => admin('pos:count-set', { productId, add: 1 });

  it('shows the differences, then corrects the stock once', async () => {
    expect(await admin('pos:count-current')).toBeNull();
    await admin('pos:count-start');
    expect((await admin('pos:count-start')).code).toBe('count-open');
    expect(await set(1, 8)).toEqual({ ok: true, productId: '1', counted: 8, expected: 10 });
    for (let n = 0; n < 6; n += 1) await scan(2);
    const open = await admin('pos:count-current');
    expect(open.products.map((p) => [p.name, p.expected, p.counted])).toEqual([['Café', 10, 8], ['Sucre', 0, null], ['Lait', 5, 6]].sort((a, b) => open.products.findIndex((p) => p.name === a[0]) - open.products.findIndex((p) => p.name === b[0])));
    expect(await stockOf(1)).toBe(10);
    expect(await admin('pos:count-close')).toMatchObject({ ok: true, counted: 2, missing: 2, surplus: 1, valueCents: -700 });
    expect([await stockOf(1), await stockOf(2), await stockOf(3)]).toEqual([8, 6, 0]);
    expect(await admin('pos:count-current')).toBeNull();
    const [done] = await admin('pos:count-history');
    expect(done).toMatchObject({ by: 'boss', missing: 2, valueCents: -700 });
    expect(done.differences.map((d) => d.name)).toEqual(['Café', 'Lait']);
  });

  it('what is sold during the count stays sold', async () => {
    await admin('pos:count-start');
    await set(1, 9);
    await admin('pos:stock-adjust', { productId: 1, delta: -3 });
    await admin('pos:count-close');
    expect(await stockOf(1)).toBe(6);
  });

  it('leaves what was not counted alone, or puts it at zero when asked, in the family only', async () => {
    await admin('pos:count-start', 'Épicerie');
    expect((await set(2, 1)).code).toBe('not-in-count');
    expect((await set(4, 1)).code).toBe('not-in-count');
    await set(3, 4);
    await admin('pos:count-close', { zeroMissing: true });
    expect([await stockOf(1), await stockOf(2), await stockOf(3)]).toEqual([0, 5, 4]);
  });

  it('a figure can be taken back; an abandoned count changes nothing', async () => {
    await admin('pos:count-start');
    await set(1, 3);
    expect((await set(1, null)).counted).toBeNull();
    expect((await admin('pos:count-close')).code).toBe('empty');
    expect((await set(1, -1)).code).toBe('invalid-quantity');
    await set(1, 3);
    expect((await admin('pos:count-cancel')).ok).toBe(true);
    expect(await stockOf(1)).toBe(10);
    expect((await admin('pos:count-cancel')).code).toBe('no-count');
  });
});
