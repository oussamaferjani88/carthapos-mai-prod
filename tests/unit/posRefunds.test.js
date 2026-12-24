/**
 * Returns (pos-template/src/electron/sales/refundSale.cjs) through the app's guarded IPC, on
 * the template's real schema: what can be given back, the exact amount, the stock, the till,
 * the reports, and who may do it.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { share, partOf } = require(path.join(ELECTRON, 'sales', 'refundSale.cjs'));

const SENDER = { admin: 1, cashier: 2, readOnlySales: 3 };
const ids = {};
let main;
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);
const sell = async (lines, totalCents, { method = 'cash', discount = null, who = 'cashier', customerId } = {}) => {
  const result = await main.invoke('pos:checkout', SENDER[who], { lines: lines.map(([productId, quantity]) => ({ productId, quantity })), method, discount, customerId, expectedTotalCents: totalCents });
  expect(result).toEqual(expect.objectContaining({ ok: true }));
  return result.receipt.saleId;
};
const look = (saleId, who = 'cashier') => main.invoke('pos:refund-sale', SENDER[who], saleId);
/** Gives back [lineIndex, quantity, restock] of a sale. */
const giveBack = async (saleId, picks, extra = {}) => {
  const sale = await look(saleId);
  const lines = picks.map(([index, quantity, restock = true]) => ({ itemId: sale.lines[index].itemId, quantity, restock }));
  const expectedTotalCents = picks.reduce((sum, [index, quantity]) => sum + partOf(sale.lines[index].paidCents, sale.lines[index].quantity, sale.lines[index].returned, quantity), 0);
  return main.invoke('pos:refund', SENDER.cashier, { saleId, lines, method: 'cash', reason: 'changed-mind', expectedTotalCents, ...extra });
};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' });
  ids.readOnlySales = await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('sales')] });
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (1, 'TVA 19', 19, 1), (2, 'TVA 7', 7, 1)");
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, stock, vat_rate_id, price_type, manage_stock, requires_kitchen) VALUES
    (1, 'Roman', 10, 6, 'Livres', 10, 1, 'ttc', 1, 0),
    (2, 'Cahier', 2, 1, 'Papeterie', 10, 2, 'ht', 1, 0),
    (3, 'Sandwich', 5, 2, 'Cuisine', 10, NULL, 'ttc', 1, 1),
    (4, 'Photocopie', 0.1, 0, 'Services', 0, NULL, 'ttc', 0, 0)`);
  await main.invoke('caisse:open-shift', SENDER.cashier, { opening_float: 100 });
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

describe('the amount', () => {
  it('shares whole cents that add up', () => {
    expect(share(100, [1, 1, 1])).toEqual([33, 34, 33]);
    expect(share(0, [5, 5])).toEqual([0, 0]);
    expect([0, 1, 2].map((returned) => partOf(1000, 3, returned, 1))).toEqual([333, 334, 333]);
  });

  it('gives back what was paid, the ticket discount included, to the last cent in several returns', async () => {
    // 3 romans 3000 + 2 cahiers 400 HT + 28 TVA = 3428, minus 10 % = 3085
    const saleId = await sell([[1, 3], [2, 2]], 3085, { discount: { type: 'percent', value: 10 } });
    let total = 0;
    for (const picks of [[[0, 1]], [[0, 1], [1, 1]], [[0, 1], [1, 1]]]) {
      const result = await giveBack(saleId, picks);
      expect(result.ok).toBe(true);
      total += result.receipt.totalCents;
    }
    expect(total).toBe(3085);
    const sums = await row('SELECT ROUND(SUM(total), 2) AS total, ROUND(SUM(tax), 2) AS tax, ROUND(SUM(discount), 2) AS discount, ROUND(SUM(subtotal), 2) AS subtotal FROM sales');
    expect(Object.values(sums).map(Math.abs)).toEqual([0, 0, 0, 0]);
    expect((await look(saleId)).lines.every((line) => line.remaining === 0)).toBe(true);
  });

  it("uses the price of the day of the sale, not today's", async () => {
    const saleId = await sell([[1, 1]], 1000);
    await main.db.runQuery('UPDATE products SET price = 99 WHERE id = 1');
    expect((await giveBack(saleId, [[0, 1]])).receipt.totalCents).toBe(1000);
  });
});

describe('what it records', () => {
  it('a linked ticket with negative amounts; the original is untouched', async () => {
    const saleId = await sell([[1, 2]], 2000);
    const before = await row('SELECT * FROM sales WHERE id = ?', [saleId]);
    const { receipt } = await giveBack(saleId, [[0, 1]], { reason: 'defective', note: 'page déchirée' });
    expect(receipt).toEqual(expect.objectContaining({ refundOf: 'R000001', receiptNumber: 'A000002', totalCents: 1000, cashier: 'kim', method: 'cash' }));
    expect(await row('SELECT * FROM sales WHERE id = ?', [saleId])).toEqual(before);
    expect(await row('SELECT total, status, refund_of, user_id, notes FROM sales WHERE id = ?', [receipt.saleId]))
      .toEqual({ total: -10, status: 'refund', refund_of: saleId, user_id: ids.cashier, notes: 'Produit abîmé — page déchirée' });
    expect(await row('SELECT quantity, price FROM sale_items WHERE sale_id = ?', [receipt.saleId])).toEqual({ quantity: -1, price: 10 });
    expect((await row("SELECT COUNT(*) AS n FROM audit_logs WHERE action_type = 'SALE_REFUND'")).n).toBe(1);
  });

  it('stock: back on the shelf only when asked, never for an unmanaged product, not proposed for a dish', async () => {
    const saleId = await sell([[1, 2], [3, 1], [4, 5]], 2550);
    expect((await look(saleId)).lines.map((line) => line.restockByDefault)).toEqual([true, false, false]);
    await giveBack(saleId, [[0, 1, true], [1, 1, false], [2, 5, true]]);
    await giveBack(saleId, [[0, 1, false]]);
    expect((await all('SELECT stock FROM products ORDER BY id')).map((p) => p.stock)).toEqual([9, 10, 9, 0]);
    expect(await all("SELECT product_id, quantity, stock_before, stock_after FROM stock_movements WHERE movement_type = 'return'"))
      .toEqual([{ product_id: 1, quantity: 1, stock_before: 8, stock_after: 9 }]);
  });

  it("the money leaves the till open now, by the chosen means, even for another day's card sale", async () => {
    const saleId = await sell([[1, 1]], 1000, { method: 'card' });
    await main.invoke('caisse:close-shift', SENDER.cashier, { shift_id: 1, closing_expected: 100, closing_actual: 100, card_sales: 10 });
    expect((await giveBack(saleId, [[0, 1]])).code).toBe('register-closed');
    await main.invoke('caisse:open-shift', SENDER.cashier, { opening_float: 50 });
    expect((await giveBack(saleId, [[0, 1]], { method: 'cash' })).ok).toBe(true);
    expect(await all('SELECT cash_sales, card_sales FROM shifts ORDER BY id')).toEqual([{ cash_sales: 0, card_sales: 10 }, { cash_sales: -10, card_sales: 0 }]);
    expect(await main.invoke('caisse:get-active-shift', SENDER.cashier)).toEqual(expect.objectContaining({ refund_total: 10, refund_count: 1 }));
    expect((await look(saleId)).drawerCents).toBe(4000);
  });

  it("the till on screen is the user's own first; another user's is marked as not theirs", async () => {
    expect(await main.invoke('caisse:get-active-shift', SENDER.admin)).toEqual(expect.objectContaining({ user_id: ids.cashier, mine: false }));
    await main.invoke('caisse:open-shift', SENDER.admin, { opening_float: 20 });
    expect(await main.invoke('caisse:get-active-shift', SENDER.admin)).toEqual(expect.objectContaining({ opening_float: 20, mine: true }));
    expect(await main.invoke('caisse:get-active-shift', SENDER.cashier)).toEqual(expect.objectContaining({ user_id: ids.cashier, mine: true }));
  });

  it('the customer gives the money and its points back, not the visit', async () => {
    await main.db.runQuery("INSERT INTO customers (id, name) VALUES (1, 'Ines')");
    const saleId = await sell([[1, 2]], 2000, { customerId: 1 });
    await giveBack(saleId, [[0, 1]]);
    expect(await row('SELECT total_spent, loyalty_points, visit_count FROM customers')).toEqual({ total_spent: 10, loyalty_points: 10, visit_count: 1 });
    expect(await main.invoke('get-customer-stats', SENDER.admin, 1)).toEqual(expect.objectContaining({ visit_count: 1, total_spent: 10, average_ticket: 10 }));
  });

  it('a whole ticket given back stops its kitchen order; a part does not', async () => {
    const saleId = await sell([[3, 2]], 1000);
    const status = async () => (await row('SELECT status FROM kitchen_orders WHERE sale_id = ?', [saleId])).status;
    await giveBack(saleId, [[0, 1, false]]);
    expect(await status()).toBe('pending');
    await giveBack(saleId, [[0, 1, false]]);
    expect(await status()).toBe('cancelled');
  });
});

describe('refusals change nothing', () => {
  it('too many, twice, a wrong total, no reason, a return of a return, an unknown or unpaid ticket', async () => {
    const saleId = await sell([[1, 2]], 2000);
    const { lines: [{ itemId }] } = await look(saleId);
    const ask = (extra) => main.invoke('pos:refund', SENDER.cashier, { saleId, lines: [{ itemId, quantity: 1 }], method: 'cash', reason: 'other', expectedTotalCents: 1000, ...extra });
    expect((await ask({ lines: [{ itemId, quantity: 3 }], expectedTotalCents: 3000 })).code).toBe('already-returned');
    expect((await ask({ lines: [{ itemId, quantity: 1 }, { itemId, quantity: 2 }] })).code).toBe('invalid-line');
    expect((await ask({ lines: [{ itemId, quantity: -1 }] })).code).toBe('invalid-line');
    expect((await ask({ lines: [{ itemId: 999, quantity: 1 }] })).code).toBe('invalid-line');
    expect((await ask({ lines: [] })).code).toBe('empty-cart');
    expect((await ask({ expectedTotalCents: 1 })).code).toBe('total-mismatch');
    expect((await ask({ reason: '' })).code).toBe('no-reason');
    expect((await ask({ method: 'gold' })).code).toBe('invalid-method');
    expect((await ask({ saleId: 999 })).code).toBe('no-sale');
    expect((await row('SELECT COUNT(*) AS n FROM sales')).n).toBe(1);
    const back = await ask({ lines: [{ itemId, quantity: 2 }], expectedTotalCents: 2000 });
    expect(back.ok).toBe(true);
    expect((await ask({})).code).toBe('already-returned');
    expect((await look(back.receipt.saleId)).code).toBe('not-refundable');
    await main.db.runQuery("INSERT INTO sales (total, status, user_id) VALUES (5, 'pending', 1)");
    expect((await look(back.receipt.saleId + 1)).code).toBe('not-refundable');
  });

  it('sales Lecture is not enough; a paid ticket cannot be erased through cancel-sale', async () => {
    const saleId = await sell([[1, 1]], 1000);
    for (const channel of ['pos:refund', 'pos:refund-sale', 'pos:refund-search']) {
      await expect(main.invoke(channel, SENDER.readOnlySales, saleId)).rejects.toThrow('Accès refusé');
    }
    await expect(main.invoke('cancel-sale', SENDER.cashier, saleId)).rejects.toThrow('faites un retour');
  });
});

describe('finding the ticket', () => {
  it('by number however it is typed, by product, the latest first, returns never listed', async () => {
    await sell([[1, 1]], 1000);
    const second = await sell([[2, 2]], 428);
    await giveBack(second, [[0, 1]]);
    const find = async (query) => (await main.invoke('pos:refund-search', SENDER.cashier, query)).map((s) => [s.receiptNumber, s.returned]);
    expect(await find('')).toEqual([['R000002', 'part'], ['R000001', 'none']]);
    for (const query of ['1', 'R000001', '#1', 'r1']) expect(await find(query)).toEqual([['R000001', 'none']]);
    expect(await find('cah')).toEqual([['R000002', 'part']]);
    expect(await find('%')).toEqual([]);
    await giveBack(second, [[0, 1]]);
    expect(await find('2')).toEqual([['R000002', 'all']]);
  });
});

describe('every figure is net, the number of sales is not', () => {
  it('dashboard, reports, X and Z', async () => {
    await sell([[1, 1]], 1000);
    const saleId = await sell([[1, 2]], 2000, { method: 'card' });
    await giveBack(saleId, [[0, 1]], { method: 'cash' });

    // 20.00 less 3.19 of VAT, less two books bought 6.00
    expect(await main.invoke('dashboard:kpis', SENDER.admin)).toEqual(expect.objectContaining({ revenueCents: 2000, orders: 2, averageTicketCents: 1000, profitCents: 481 }));
    expect(await main.invoke('dashboard:best-sellers', SENDER.admin, 5)).toEqual([{ id: '1', name: 'Roman', sold: 2, revenueCents: 2000 }]);

    const today = { period: 'today' };
    expect((await main.invoke('report:dashboard', SENDER.admin, today)).current).toEqual(expect.objectContaining({ totalSales: 2, totalRevenue: 20, avgSale: 10 }));
    expect((await main.invoke('report:top-products', SENDER.admin, today)).data[0]).toEqual(expect.objectContaining({ salesCount: 2, totalQuantity: 2, totalRevenue: 20 }));
    expect((await main.invoke('report:payment-methods', SENDER.admin, today)).data).toEqual([{ method: 'card', count: 1, revenue: 20 }, { method: 'cash', count: 1, revenue: 0 }]);
    expect((await main.invoke('report:cashiers', SENDER.admin, today)).data[0]).toEqual(expect.objectContaining({ salesCount: 2, totalRevenue: 20, avgSale: 10 }));
    const { data } = await main.invoke('report:transactions', SENDER.admin, today);
    expect(data.map((t) => [t.receiptNumber, t.status, t.refund_of_receipt, t.refunded_total]).sort()).toEqual([
      ['A000003', 'refund', 'R000002', 0], ['R000001', 'paid', null, 0], ['R000002', 'paid', null, 10]]);

    const x = (await main.invoke('report:x-report', SENDER.admin)).data;
    expect(x).toEqual(expect.objectContaining({ totalSales: 2, totalRevenue: 20, cashTotal: 0, cardTotal: 20, refundCount: 1, refundTotal: 10, closingExpected: 100, itemsSold: 2 }));
    const z = (await main.invoke('report:z-report', SENDER.admin, { closing_actual: 100 })).data;
    expect(z).toEqual(expect.objectContaining({ total_sales: 2, total_revenue: 20, refund_count: 1, refund_total: 10, closing_expected: 100, difference: 0 }));
  });
});
