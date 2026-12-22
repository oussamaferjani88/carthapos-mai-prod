/**
 * Batch numbers and expiry dates (licence module `serial-batch`; pos-template/src/electron/stock/batches.cjs):
 * the first to expire is sold first, an expired one never, and a batch leads to its customers.
 */
const { it, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2 };
const MILK = 1; const PILLS = 2; const HAM = 3;
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const all = (sql, params) => main.db.getData(sql, params);
const stockOf = async (id) => (await all('SELECT stock FROM products WHERE id = ?', [id]))[0].stock;
const day = async (offset) => (await all("SELECT DATE('now', 'localtime', ?) AS day", [`${offset} days`]))[0].day;
const left = async (productId) => (await all('SELECT number, quantity FROM product_batches WHERE product_id = ? ORDER BY id', [productId])).map((row) => `${row.number}:${row.quantity}`);
const pay = (lines, expectedTotalCents, more = {}) => cashier('pos:checkout', { lines, method: 'card', expectedTotalCents, ...more });
const add = async (productId, number, offset, quantity, arrival = false) => admin('pos:batch-save', { productId, number, expiresOn: offset === null ? '' : await day(offset), quantity, arrival });

async function start(options) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, options);
  const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, family, category, stock, unit, manage_stock) VALUES
    (1, 'Lait', 2, 1, 'Frais', 'Frais', 10, 'pièce', 1), (2, 'Doliprane', 3, 2, 'Pharmacie', 'Pharmacie', 0, 'boîte', 1), (3, 'Jambon', 20, 9, 'Frais', 'Frais', 4, 'kg', 1)`);
  await main.db.runQuery("INSERT INTO suppliers (id, name) VALUES (1, 'Labo')");
  await cashier('caisse:open-shift', { opening_float: 100 });
}
afterEach(async () => { await main.close(); });

it('labels what is on the shelf, never more than there is', async () => {
  await start();
  expect(await add(MILK, 'A', 5, 6)).toMatchObject({ ok: true });
  expect(await add(MILK, 'B', 20, 5)).toMatchObject({ ok: false, code: 'too-many', message: "Il n'y a que 4 de « Lait » sans lot en stock" });
  expect(await add(MILK, 'B', 20, 5, true)).toMatchObject({ ok: true });
  expect([await stockOf(MILK), await left(MILK)]).toEqual([15, ['A:6', 'B:5']]);
  expect(await add(MILK, 'a', 5, 2)).toMatchObject({ ok: true }); // the same one
  expect(await left(MILK)).toEqual(['A:8', 'B:5']);
  expect(await admin('pos:batch-save', { productId: MILK, quantity: 1 })).toMatchObject({ code: 'empty' });
  expect(await admin('pos:batch-save', { productId: MILK, number: 'C', expiresOn: '2027-13-45', quantity: 1 })).toMatchObject({ code: 'invalid-date' });
  expect(await admin('pos:batch-save', { productId: MILK, number: 'C', quantity: 0.5 })).toMatchObject({ code: 'invalid-quantity' });
  const { batches, warningDays } = await admin('pos:batches');
  expect([warningDays, batches.map((batch) => [batch.number, batch.daysLeft, batch.quantity])]).toEqual([30, [['A', 5, 8], ['B', 20, 5]]]);
  expect(await admin('pos:batch-warning', 7)).toMatchObject({ warningDays: 7 });
  await expect(cashier('pos:batch-save', { productId: MILK, number: 'D', quantity: 1 })).rejects.toThrow(/refusé/);
});

it('sells the first to expire, never an expired one, and says why', async () => {
  await start();
  await add(MILK, 'LATE', 30, 3);
  await add(MILK, 'SOON', 2, 2);
  await add(MILK, 'OLD', -1, 4);
  // 10 in stock, 4 expired: the till offers 6
  expect((await cashier('pos:catalog')).products.find((product) => product.id === '1').stock).toBe(6);
  await pay([{ productId: MILK, quantity: 3 }], 600);
  expect([await stockOf(MILK), await left(MILK)]).toEqual([7, ['LATE:2', 'SOON:0', 'OLD:4']]);
  const refused = await pay([{ productId: MILK, quantity: 4 }], 800);
  expect(refused).toMatchObject({ ok: false, code: 'expired-stock', details: { available: 3 } });
  expect(refused.message).toContain('« Lait » est périmé (3 encore bons)');
  expect([await stockOf(MILK), (await all('SELECT COUNT(*) AS n FROM sales'))[0].n]).toEqual([7, 1]);
  await pay([{ productId: MILK, quantity: 3 }], 600);
  expect([await stockOf(MILK), await left(MILK)]).toEqual([4, ['LATE:0', 'SOON:0', 'OLD:4']]);
  // Good until its evening
  await add(HAM, 'TODAY', 0, 4);
  expect(await pay([{ productId: HAM, quantity: 0.35 }], 700)).toMatchObject({ ok: true });
  expect(await left(HAM)).toEqual(['TODAY:3.65']);
});

it('expired units leave as a loss; a correction takes what has no batch first', async () => {
  await start();
  await add(MILK, 'OLD', -3, 4);
  const [{ id }] = (await admin('pos:batches')).batches;
  expect(await admin('pos:batch-remove', { id, quantity: 5 })).toMatchObject({ code: 'too-many' });
  await admin('pos:batch-remove', { id, quantity: 4 });
  expect(await stockOf(MILK)).toBe(6);
  expect((await all("SELECT quantity, reason FROM stock_movements WHERE movement_type = 'waste'"))).toEqual([{ quantity: 4, reason: 'Périmé (lot OLD)' }]);
  await add(MILK, 'A', 3, 2);
  await add(MILK, 'B', 9, 2);
  await admin('pos:stock-adjust', { productId: MILK, delta: -2 });
  expect(await left(MILK)).toEqual(['OLD:0', 'A:2', 'B:2']);
  await admin('pos:stock-adjust', { productId: MILK, delta: -3 });
  expect([await stockOf(MILK), await left(MILK)]).toEqual([1, ['OLD:0', 'A:0', 'B:1']]);
});

it('a delivery brings its batches, a recall finds the supplier and the customers, a return goes back', async () => {
  await start();
  await main.db.runQuery("INSERT INTO customers (id, name, phone) VALUES (1, 'Salma', '22123456')");
  const line = (number, offset, quantity) => day(offset).then((expiresOn) => ({ productId: PILLS, quantity, costCents: 200, number, expiresOn }));
  const lines = [await line('L1', 40, 5), await line('L2', 90, 5)];
  expect(await admin('pos:purchase-receive', { supplierId: 1, reference: 'F9', lines: [lines[0], lines[0]] })).toMatchObject({ code: 'duplicate' });
  const { id } = await admin('pos:purchase-receive', { supplierId: 1, reference: 'F9', lines });
  expect([await stockOf(PILLS), await left(PILLS)]).toEqual([10, ['L1:5', 'L2:5']]);
  expect((await admin('pos:purchases'))[0].lines.map((one) => one.batch.number)).toEqual(['L1', 'L2']);
  const { receipt } = await pay([{ productId: PILLS, quantity: 6 }], 1800, { customerId: 1 });
  expect(await left(PILLS)).toEqual(['L1:0', 'L2:4']);
  const { batches: [found] } = await admin('pos:batch-trace', ' l1 ');
  expect(found).toMatchObject({ name: 'Doliprane', received: 5, left: 0, deliveries: [{ supplier: 'Labo', reference: 'F9', quantity: 5 }], sales: [{ receipt: receipt.receiptNumber, customer: 'Salma', phone: '22123456', quantity: 5, returned: 0 }] });
  expect(await admin('pos:batch-trace', 'ZZ')).toMatchObject({ code: 'no-batch' });

  const [item] = (await admin('pos:refund-sale', receipt.saleId)).lines;
  await admin('caisse:open-shift', { opening_float: 100 });
  expect(await admin('pos:refund', { saleId: receipt.saleId, method: 'card', reason: 'other', expectedTotalCents: 600, lines: [{ itemId: item.itemId, quantity: 2, restock: true }] })).toMatchObject({ ok: true });
  expect([await stockOf(PILLS), await left(PILLS)]).toEqual([6, ['L1:1', 'L2:5']]);
  expect(await admin('pos:purchase-cancel', id)).toMatchObject({ ok: false, code: 'already-sold' });
  expect([await stockOf(PILLS), await left(PILLS)]).toEqual([6, ['L1:1', 'L2:5']]);
});

it('a cancelled delivery takes its batches away, a count settles them', async () => {
  await start();
  const { id } = await admin('pos:purchase-receive', { supplierId: 1, lines: [{ productId: PILLS, quantity: 5, costCents: 250, number: 'L1' }, { productId: PILLS, quantity: 3, costCents: 300, number: 'L2' }] });
  await admin('pos:purchase-cancel', id);
  expect([await stockOf(PILLS), await left(PILLS), (await all('SELECT cost_price FROM products WHERE id = 2'))[0].cost_price]).toEqual([0, ['L1:0', 'L2:0'], 2]);
  await add(MILK, 'A', 3, 9);
  await admin('pos:count-start', 'Frais');
  await admin('pos:count-set', { productId: MILK, quantity: 5 });
  await admin('pos:count-close', {});
  expect([await stockOf(MILK), await left(MILK)]).toEqual([5, ['A:5']]);
});

it('nothing of it without the module', async () => {
  await start({ licensedModules: ['pos-core', 'suppliers'] });
  await main.db.runQuery("INSERT INTO product_batches (product_id, number, expires_on, quantity) VALUES (1, 'OLD', '2020-01-01', 10)");
  expect((await cashier('pos:catalog')).products.find((product) => product.id === '1').stock).toBe(10);
  expect(await pay([{ productId: MILK, quantity: 2 }], 400)).toMatchObject({ ok: true });
  expect(await left(MILK)).toEqual(['OLD:8']); // still never more than the stock
  await admin('pos:purchase-receive', { supplierId: 1, lines: [{ productId: PILLS, quantity: 5, costCents: 250, number: 'L1' }] });
  expect(await left(PILLS)).toEqual([]);
  await expect(admin('pos:batches')).rejects.toThrow();
});
