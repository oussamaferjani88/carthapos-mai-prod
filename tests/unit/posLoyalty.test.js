/**
 * The ticket's customer, points and rewards (pos-template/src/electron/sales/loyalty.cjs)
 * through the app's guarded IPC on the template's real schema.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON, ALL_LICENCE_MODULES } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2, stock: 3 };
let main;
const as = (who) => (channel, ...args) => main.invoke(channel, SENDER[who], ...args);
const admin = as('admin');
const cashier = as('cashier');
const row = (sql, params) => main.db.getRow(sql, params);
const points = async (id = 1) => (await row('SELECT loyalty_points FROM customers WHERE id = ?', [id])).loyalty_points;
const count = async (table) => (await row(`SELECT COUNT(*) AS n FROM ${table}`)).n;
const setPoints = (n) => admin('pos:loyalty-adjust', { customerId: 1, points: n, reason: 'Cadeau' });
const pay = (lines, expectedTotalCents, extra = {}) => cashier('pos:checkout', {
  lines: lines.map(([productId, quantity]) => ({ productId, quantity })), method: 'cash', expectedTotalCents, customerId: 1, ...extra });
const reward = async (values) => (await admin('pos:loyalty-reward-save', { name: 'Cadeau', cost: 50, ...values })).id;
const giveBack = async (saleId, quantities) => {
  const sale = await cashier('pos:refund-sale', saleId);
  const lines = sale.lines.map((line, i) => ({ itemId: line.itemId, quantity: quantities[i] })).filter((line) => line.quantity > 0);
  const ask = (expectedTotalCents) => cashier('pos:refund', { saleId, lines, method: 'cash', reason: 'defective', expectedTotalCents });
  const first = await ask(-1); // the till says the amount
  const { totalCents } = first.details;
  return (await ask(totalCents)).receipt;
};

async function start(licensedModules = ALL_LICENCE_MODULES) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, { licensedModules });
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier' }),
    stock: await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('inventory')] }),
  };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (1, 'TVA 19', 19, 1)");
  await main.db.runQuery(`INSERT INTO products (id, name, price, category, stock, vat_rate_id, price_type, manage_stock) VALUES
    (1, 'Café', 3, 'Boissons', 50, NULL, 'ttc', 1), (2, 'Livre', 20, 'Livres', 50, 1, 'ttc', 1), (3, 'Cahier', 10, 'Livres', 50, 1, 'ht', 1)`);
  await main.db.runQuery("INSERT INTO customers (id, name, phone, email) VALUES (1, 'Salma Béji', '+216 22 123 456', 'salma@example.com'), (2, 'Ali', '98 000 111', NULL), (3, 'Partie', '', NULL)");
  await main.db.runQuery('UPDATE customers SET is_active = 0 WHERE id = 3');
  await cashier('caisse:open-shift', { opening_float: 100 });
}
beforeEach(() => start());
afterEach(async () => { activeSessions.clear(); await main.close(); });

describe('the customer of a ticket', () => {
  it('is found by name or phone, without accents or spaces; never the e-mail', async () => {
    const names = async (query) => (await cashier('pos:sale-customers', query)).map((customer) => customer.name);
    expect(await names('beji')).toEqual(['Salma Béji']);
    expect(await names('22123')).toEqual(['Salma Béji']);
    expect(await names('98 000')).toEqual(['Ali']);
    expect(await names('')).toEqual(['Ali', 'Salma Béji']);
    expect(JSON.stringify(await cashier('pos:sale-customers', ''))).not.toContain('example.com');
    await expect(as('stock')('pos:sale-customers', '')).rejects.toThrow(/Accès refusé/);
  });

  it('is on the sale, which earns the points of the paid total', async () => {
    const { receipt } = await pay([[1, 1], [2, 1]], 2070, { discount: { type: 'percent', value: 10 } });
    expect(receipt).toEqual(expect.objectContaining({ customer: 'Salma Béji', loyalty: { gained: 20, used: 0, balance: 20 } }));
    expect(await row('SELECT customer_id FROM sales')).toEqual({ customer_id: 1 });
    expect(await row('SELECT visit_count, total_spent, loyalty_points FROM customers WHERE id = 1')).toEqual({ visit_count: 1, total_spent: 20.7, loyalty_points: 20 });
    expect((await pay([[1, 1]], 300, { customerId: 99 })).code).toBe('no-customer');
    expect((await pay([[1, 1]], 300, { customerId: undefined })).receipt.loyalty).toBeUndefined();
  });

  it('stays with a saved order, and with a table others add to', async () => {
    const { id } = await cashier('pos:hold-ticket', { lines: [{ productId: 1, quantity: 1 }], customerId: 1 });
    expect((await cashier('pos:held-tickets'))[0].customerName).toBe('Salma Béji');
    expect((await cashier('pos:recall-ticket', id)).customer).toEqual(expect.objectContaining({ id: 1, name: 'Salma Béji' }));
    const lines = [{ productId: 1, quantity: 1 }];
    const table = await cashier('pos:hold-ticket', { lines, tableNumber: '4', customerId: 1 });
    await cashier('pos:hold-ticket', { lines, tableNumber: '4' });
    expect((await cashier('pos:recall-ticket', table.id)).customer.id).toBe(1);
    await cashier('pos:hold-ticket', { lines, tableNumber: '4', openedTable: '4' }); // taken off on screen
    expect((await cashier('pos:recall-ticket', table.id)).customer).toBeNull();
  });
});

describe('the rule', () => {
  it('is the owner’s, and only theirs to change', async () => {
    expect((await admin('pos:loyalty-save', { points: 1, perCents: 1000 })).program).toEqual(expect.objectContaining({ points: 1, perCents: 1000 }));
    expect((await pay([[2, 1]], 2000)).receipt.loyalty.gained).toBe(2);
    expect((await pay([[1, 3]], 900)).receipt.loyalty.gained).toBe(0);
    expect((await admin('pos:loyalty-save', { points: 0, perCents: 100 })).code).toBe('invalid-rule');
    await expect(cashier('pos:loyalty-save', { points: 9, perCents: 1 })).rejects.toThrow(/Accès refusé/);
    const { program } = await admin('pos:loyalty-save', { levels: [{ name: 'Ami', min: 5 }, { name: 'VIP', min: 100 }, { name: '', min: 3 }] });
    expect(program).toEqual({ points: 1, perCents: 1000, levels: [{ name: 'VIP', min: 100 }, { name: 'Ami', min: 0 }] });
  });

  it('a correction is journaled and never goes below zero', async () => {
    expect((await setPoints(30)).balance).toBe(30);
    expect((await setPoints(-31)).code).toBe('invalid-points');
    await admin('update-customer', 1, { name: 'Salma', loyalty_points: 12 });
    await admin('update-customer', 1, { name: 'Salma' }); // a screen that says nothing of points
    expect(await points()).toBe(12);
    expect((await admin('pos:loyalty-history', 1)).movements.map((move) => [move.kind, move.points, move.user])).toEqual([['adjust', -18, 'boss'], ['adjust', 30, 'boss']]);
  });
});

describe('rewards', () => {
  it('an amount, a percentage or a free product; the points leave with the sale', async () => {
    await setPoints(200);
    const amount = await reward({ type: 'amount', value: 500 });
    const percent = await reward({ type: 'percent', value: 10 });
    const coffee = await reward({ type: 'product', productId: 1, name: 'Café offert' });
    const paid = await pay([[2, 1]], 1500, { rewardId: amount });
    expect(paid.receipt).toEqual(expect.objectContaining({ discountCents: 500, reward: { name: 'Cadeau', cents: 500 }, loyalty: { gained: 15, used: -50, balance: 165 } }));
    expect(await row('SELECT total, discount FROM sales')).toEqual({ total: 15, discount: 5 });
    // 40.00 - 10 % = 36.00, then 10 % of what is left
    expect((await pay([[2, 2]], 3240, { rewardId: percent, discount: { type: 'percent', value: 10 } })).ok).toBe(true);
    // two coffees: one is free
    expect((await pay([[1, 2]], 300, { rewardId: coffee })).receipt.loyalty.gained).toBe(3);
    expect(await points()).toBe(200 - 150 + 15 + 32 + 3);
  });

  it('a price before tax: the free unit is worth its price with tax', async () => {
    await setPoints(50);
    const id = await reward({ type: 'product', productId: 3 });
    expect((await pay([[3, 2]], 1190, { rewardId: id })).ok).toBe(true);
  });

  it('one size of the item is free, its supplements stay paid', async () => {
    await setPoints(100);
    await main.db.runQuery("INSERT INTO products (id, name, price, stock, parent_id, size, price_type, manage_stock) VALUES (10, 'T-shirt', 30, 0, NULL, NULL, 'ttc', 1), (11, 'T-shirt', 35, 5, 10, 'L', 'ttc', 1)");
    expect((await pay([[11, 1]], 0, { rewardId: await reward({ type: 'product', productId: 10 }) })).ok).toBe(true);
    await admin('pos:options-save', { name: 'Suppléments', min: 0, max: 1, productIds: [1], options: [{ name: 'Lait', priceCents: 50 }] });
    const option = (await admin('pos:options-setup')).groups[0].options[0].id;
    expect((await pay([[`1~${option}`, 1]], 50, { rewardId: await reward({ type: 'product', productId: 1 }) })).ok).toBe(true);
  });

  it('is refused, with nothing recorded, when it cannot be given', async () => {
    const id = await reward({ type: 'product', productId: 1 });
    expect((await pay([[1, 1]], 0, { rewardId: id })).code).toBe('not-enough-points');
    await setPoints(50);
    expect((await pay([[1, 1]], 0, { rewardId: id, customerId: undefined })).code).toBe('no-customer');
    expect((await pay([[2, 1]], 2000, { rewardId: id })).code).toBe('reward-unused');
    expect((await pay([[1, 1]], 100, { rewardId: id })).code).toBe('total-mismatch');
    await admin('pos:loyalty-reward-save', { id, name: 'Cadeau', cost: 50, type: 'product', productId: 1, active: false });
    expect((await pay([[1, 1]], 0, { rewardId: id })).code).toBe('no-reward');
    expect([await count('sales'), await points()]).toEqual([0, 50]);
    expect((await admin('pos:loyalty-reward-save', { name: 'X', cost: 5, type: 'percent', value: 101 })).code).toBe('invalid-value');
    await expect(cashier('pos:loyalty-reward-save', { name: 'X', cost: 1, type: 'percent', value: 100 })).rejects.toThrow(/Accès refusé/);
  });

  it('using one does not lower the level', async () => {
    await setPoints(210);
    await pay([[2, 1]], 1500, { rewardId: await reward({ type: 'amount', value: 500 }) });
    const salma = (await admin('get-customers')).find((customer) => customer.id === 1);
    expect([salma.loyalty_points, salma.loyalty_used]).toEqual([175, 50]);
  });
});

describe('a return', () => {
  it('takes the points of the money back, part by part, and gives the reward back at the end', async () => {
    await setPoints(50);
    const { receipt } = await pay([[2, 2]], 3500, { rewardId: await reward({ type: 'amount', value: 500 }) });
    expect(await points()).toBe(35);
    const first = await giveBack(receipt.saleId, [1]);
    expect(first.loyalty).toEqual({ gained: -18, used: 0, balance: 17 });
    const second = await giveBack(receipt.saleId, [1]);
    expect(first.totalCents + second.totalCents).toBe(3500);
    expect(second.loyalty).toEqual({ gained: -17, used: 50, balance: 50 });
  });

  it('a sale that earned nothing takes nothing', async () => {
    await admin('pos:loyalty-save', { points: 1, perCents: 10000 });
    await setPoints(10);
    const { receipt } = await pay([[2, 1]], 2000);
    await giveBack(receipt.saleId, [1]);
    expect(await points()).toBe(10);
  });
});

describe('the licence decides', () => {
  it('customers without loyalty: the visit counts, no point moves, no reward', async () => {
    await main.close();
    await start(['customer-management']);
    const { receipt } = await pay([[2, 1]], 2000);
    expect([receipt.customer, receipt.loyalty, await points()]).toEqual(['Salma Béji', undefined, 0]);
    expect((await pay([[2, 1]], 2000, { rewardId: 1 })).code).toBe('no-customer');
    await expect(admin('pos:loyalty')).rejects.toThrow(/Module non inclus/);
  });

  it('neither: the ticket has no customer', async () => {
    await main.close();
    await start([]);
    expect((await pay([[2, 1]], 2000)).receipt.customer).toBeUndefined();
    await expect(cashier('pos:sale-customers', '')).rejects.toThrow(/Module non inclus/);
  });
});
