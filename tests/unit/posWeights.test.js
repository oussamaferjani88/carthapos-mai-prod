/**
 * Selling by weight (pos-template/src/electron/stock/units.cjs): the product's unit says
 * whether 0.350 of it can be sold. Prices, stock, kitchen, returns, deliveries, counts and
 * imports follow; what is sold by the piece still refuses a fraction.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { measureOf, fitsUnit, quantityText } = require(path.join(ELECTRON, 'stock', 'units.cjs'));

const SENDER = { admin: 1, cashier: 2 };
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const all = (sql, params) => main.db.getData(sql, params);
const stockOf = async (id) => (await all('SELECT stock FROM products WHERE id = ?', [id]))[0].stock;
const pay = (lines, expectedTotalCents, more = {}) => cashier('pos:checkout', { lines, method: 'card', expectedTotalCents, ...more });
const TOMATO = 1; const COLA = 2; const HAM = 3; const SPICE = 4;

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, family, category, stock, min_stock, unit, requires_kitchen) VALUES
    (1, 'Tomates', 2.85, 1.5, 'Légumes', 'Légumes', 10, 2, 'kg', 0), (2, 'Cola', 3, 1, 'Boissons', 'Boissons', 9, 0, 'pièce', 0),
    (3, 'Côte de boeuf', 60, 30, 'Viandes', 'Viandes', 5, 1, 'Kilo', 1), (4, 'Cumin', 0.05, 0.02, 'Épices', 'Épices', 900, 0, 'g', 0)`);
  await cashier('caisse:open-shift', { opening_float: 100 });
});
afterEach(async () => { await main.close(); });

describe('selling by weight', () => {
  it('knows what is measured, however the unit is written', () => {
    expect(['kg', 'Kilo', 'L', 'mètre', 'g', 'pièce', 'pack', '', null].map((unit) => measureOf(unit)?.unit ?? null)).toEqual(['kg', 'kg', 'L', 'm', 'g', null, null, null, null]);
    expect([fitsUnit(0.35, 'kg'), fitsUnit(0.3505, 'kg'), fitsUnit(0.35, 'g'), fitsUnit(0.35, 'pièce'), fitsUnit(2, 'pièce')]).toEqual([true, false, false, false, true]);
    expect([quantityText(0.35, 'kilo'), quantityText(250, 'g'), quantityText(3, 'pièce')]).toEqual(['0.350 kg', '250 g', '3']);
  });

  it('sells 0.350 kg at the price per kilo, one article, and takes it off the stock', async () => {
    // 2.85 × 0.350 = 0.9975
    const { receipt } = await pay([{ productId: TOMATO, quantity: 0.35 }, { productId: COLA, quantity: 2 }], 100 + 600);
    expect(receipt).toMatchObject({ itemCount: 3, totalCents: 700, lines: [{ quantity: 0.35, unit: 'kg', lineTotalCents: 100 }, { quantity: 2, lineTotalCents: 600 }] });
    expect(receipt.lines[1]).not.toHaveProperty('unit');
    expect([await stockOf(TOMATO), await stockOf(COLA)]).toEqual([9.65, 7]);
    expect(await all("SELECT quantity, stock_before, stock_after FROM stock_movements WHERE product_id = 1 AND movement_type = 'sale'")).toEqual([{ quantity: 0.35, stock_before: 10, stock_after: 9.65 }]);
    expect((await cashier('pos:register')).recentSales[0].items).toBe(3);
    expect((await cashier('pos:catalog')).products.find((product) => product.name === 'Tomates').unit).toBe('kg');
  });

  it('leaves no dust in the stock after many small sales', async () => {
    for (let sale = 0; sale < 7; sale += 1) await pay([{ productId: TOMATO, quantity: 0.1 }], 29);
    expect(await stockOf(TOMATO)).toBe(9.3);
  });

  it('refuses a fraction of a piece, too fine a weight, and more than there is', async () => {
    expect(await pay([{ productId: COLA, quantity: 0.5 }], 150)).toMatchObject({ ok: false, code: 'invalid-quantity' });
    expect(await pay([{ productId: SPICE, quantity: 12.5 }], 63)).toMatchObject({ ok: false, code: 'invalid-quantity' });
    expect(await pay([{ productId: TOMATO, quantity: 0.3505 }], 100)).toMatchObject({ ok: false, code: 'invalid-quantity' });
    expect(await pay([{ productId: TOMATO, quantity: 10.001 }], 2850)).toMatchObject({ ok: false, code: 'insufficient-stock' });
    expect(await pay([{ productId: SPICE, quantity: 250 }], 1250)).toMatchObject({ ok: true });
  });

  it('gives a weight back whole, never a part of it', async () => {
    const { receipt } = await pay([{ productId: TOMATO, quantity: 1.275 }, { productId: COLA, quantity: 2 }], 363 + 600);
    const sale = await admin('pos:refund-sale', receipt.saleId);
    const [tomato, cola] = sale.lines;
    expect(tomato).toMatchObject({ quantity: 1.275, remaining: 1.275, unit: 'kg', paidCents: 363 });
    await admin('caisse:open-shift', { opening_float: 100 });
    const back = (lines, expectedTotalCents) => admin('pos:refund', { saleId: receipt.saleId, lines, method: 'card', reason: 'other', expectedTotalCents });
    expect(await back([{ itemId: tomato.itemId, quantity: 0.5 }], 142)).toMatchObject({ ok: false, code: 'invalid-line' });
    expect(await back([{ itemId: cola.itemId, quantity: 0.5 }], 150)).toMatchObject({ ok: false, code: 'invalid-line' });
    expect(await back([{ itemId: tomato.itemId, quantity: 1.275, restock: true }], 363)).toMatchObject({ ok: true });
    expect(await stockOf(TOMATO)).toBe(10);
    expect((await admin('pos:refund-search', ''))[0]).toMatchObject({ returned: 'part', content: '1.275 kg × Tomates, 2 × Cola' });
    expect(await back([{ itemId: cola.itemId, quantity: 2, restock: true }], 600)).toMatchObject({ ok: true });
    expect((await admin('pos:refund-search', '')).find((row) => row.saleId === receipt.saleId).returned).toBe('all');
  });

  it('sends a weighed dish once, then only what was added', async () => {
    const send = (quantity, more = {}) => cashier('pos:hold-ticket', { lines: [{ productId: HAM, quantity }], tableNumber: 'T9', send: true, ...more });
    expect(await send(0.8)).toMatchObject({ ok: true, sent: 1 });
    expect(await send(1.1, { openedTable: 'T9' })).toMatchObject({ ok: true, sent: 1 });
    expect((await all('SELECT items FROM kitchen_orders ORDER BY id')).map((ticket) => JSON.parse(ticket.items)[0])).toMatchObject([{ quantity: 0.8, unit: 'kg' }, { quantity: 0.3, unit: 'kg' }]);
    const [ticket] = await cashier('pos:held-tickets');
    expect(ticket).toMatchObject({ toSend: 0, totalCents: 6600, lines: [{ quantity: 1.1, unit: 'kg' }] });
  });

  it('receives, counts and adjusts a weight; a piece stays whole', async () => {
    const { id: supplierId } = await admin('add-supplier', { name: 'Marché' });
    const receive = (productId, quantity) => admin('pos:purchase-receive', { supplierId, lines: [{ productId, quantity, costCents: 155 }] });
    expect(await receive(TOMATO, 12.5)).toMatchObject({ ok: true, totalCents: 1938 });
    expect(await receive(COLA, 1.5)).toMatchObject({ ok: false, code: 'invalid-quantity' });
    expect((await admin('pos:purchases'))[0].lines).toMatchObject([{ quantity: 12.5, unit: 'kg' }]);
    await admin('pos:count-start', 'Légumes');
    expect(await admin('pos:count-set', { productId: TOMATO, quantity: 22.2 })).toMatchObject({ counted: 22.2, expected: 22.5 });
    expect(await admin('pos:count-close', {})).toMatchObject({ missing: 0.3, surplus: 0, valueCents: -46 });
    expect(await stockOf(TOMATO)).toBe(22.2);
    expect(await admin('pos:stock-adjust', { productId: TOMATO, delta: -0.2 })).toMatchObject({ ok: true, product: { stock: 22, unit: 'kg' } });
    expect(await admin('pos:stock-adjust', { productId: COLA, delta: 0.5 })).toMatchObject({ ok: false });
    expect(await admin('pos:stock-set-threshold', { productId: TOMATO, threshold: 2.5 })).toMatchObject({ ok: true, product: { threshold: 2.5 } });
  });

  it('imports decimals for a weight only', async () => {
    const report = await admin('pos:catalogue-import', { rows: [
      { line: 2, name: 'Oignons', family: 'Légumes', unit: 'kg', priceCents: 120, stock: 14.25 },
      { line: 3, name: 'Eau', family: 'Boissons', priceCents: 80, stock: 2.5 },
      { line: 4, name: 'Tomates', priceCents: 290, stock: 7.4 },
    ], updateExisting: true, updateStock: true });
    expect(report).toMatchObject({ created: 1, updated: 1, problems: [{ line: 3, reason: expect.stringContaining('kg') }] });
    expect(await all("SELECT stock FROM products WHERE name IN ('Oignons', 'Tomates') ORDER BY name")).toEqual([{ stock: 14.25 }, { stock: 7.4 }]);
  });
});
