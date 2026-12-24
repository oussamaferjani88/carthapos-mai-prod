/**
 * M5: the designed Sales page's IPC (pos-template/src/electron/handlers/ipc-pos-sales-handlers.cjs),
 * registered through the access guard exactly as electron-modular.cjs does, on the
 * template's real schema. Prices come from the database, the total is re-computed and
 * checked, the register and the stock are checked, the sale is recorded by the same
 * function as add-sale (numbering, stock movements, shift takings, kitchen orders) and
 * under the session user.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { ticketTotals } = require(path.join(ELECTRON, 'sales', 'pricing.cjs'));

let main;
const SENDER = { admin: 1, cashier: 2, reportsOnly: 3, stockClerk: 4, readOnlySales: 5, nobody: 99 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' }); // defaults: sales (all)
  ids.reportsOnly = await main.createUser({ username: 'rita', role: 'cashier', modules: [moduleRow('reports')] });
  ids.stockClerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('inventory')] });
  ids.readOnlySales = await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('sales')] }); // Lecture only
  for (const who of Object.keys(ids)) {
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  }
  const run = (sql, params) => main.db.runQuery(sql, params);
  await run("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (1, 'TVA 19', 19, 1), (2, 'TVA 7', 7, 1), (3, 'Ancienne', 13, 0)");
  await run("INSERT INTO categories (name) VALUES ('Boissons'), ('Pâtisserie')");
  await run(`INSERT INTO products (id, name, price, cost_price, category, barcode, stock, min_stock, vat_rate_id, price_type, manage_stock, requires_kitchen) VALUES
    (1, 'Café', 2.5, 0.8, 'Boissons', '6191234500017', 10, 2, 1, 'ttc', 1, 0),
    (2, 'Thé à la menthe', 2, 0.5, 'Boissons', '6191234500024', 3, 2, 2, 'ht', 1, 0),
    (3, 'Croissant', 1.2, 0.4, 'Pâtisserie', NULL, 1, 0, NULL, 'ttc', 1, 1),
    (4, 'Eau', 1.1, 0.3, 'Boissons', NULL, 0, 0, 3, 'ttc', 0, 0)`);
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const outcome = (channel, sender, ...args) => main.invoke(channel, sender, ...args).then((value) => value, (error) => ({ thrown: error.message }));
const openShift = (sender, float = 100) => main.invoke('caisse:open-shift', sender, { opening_float: float });
const lines = (...pairs) => pairs.map(([productId, quantity]) => ({ productId, quantity }));
const row = (sql, params) => main.db.getRow(sql, params);

/** What the screen would show for these lines: the shared pricing rule on the catalogue's prices. */
async function shownTotal(cartLines, discount = null) {
  const { products } = await main.invoke('pos:catalog', SENDER.cashier);
  const priced = cartLines.map(({ productId, quantity }) => {
    const p = products.find((product) => product.id === String(productId));
    return { unitPriceCents: p.priceCents, quantity, vatRate: p.vatRate, priceType: p.priceType };
  });
  return ticketTotals(priced, discount).totalCents;
}

describe('access', () => {
  const READS = ['pos:catalog', 'pos:product-images', 'pos:find-products', 'pos:register', 'pos:held-tickets'];
  const WRITES = ['pos:hold-ticket', 'pos:recall-ticket', 'pos:table-order', 'pos:checkout'];

  it('every channel is refused with no session', async () => {
    for (const channel of [...READS, ...WRITES]) {
      expect([channel, (await outcome(channel, SENDER.nobody, {})).thrown]).toEqual([channel, expect.stringContaining('Non authentifié')]);
    }
  });

  it('every channel is refused without the sales permission', async () => {
    for (const channel of [...READS, ...WRITES]) {
      expect([channel, (await outcome(channel, SENDER.reportsOnly, {})).thrown]).toEqual([channel, expect.stringContaining('Accès refusé: permission')]);
    }
  });

  it('the catalogue is readable with inventory Lecture (a stock clerk), the till is not', async () => {
    expect((await main.invoke('pos:catalog', SENDER.stockClerk)).products).toHaveLength(4);
    expect((await outcome('pos:register', SENDER.stockClerk)).thrown).toMatch('Accès refusé: permission « sales »');
  });

  it('sales Lecture reads but cannot pay or park', async () => {
    expect((await main.invoke('pos:catalog', SENDER.readOnlySales)).products).toHaveLength(4);
    expect((await outcome('pos:checkout', SENDER.readOnlySales, { lines: lines([1, 1]), method: 'cash', expectedTotalCents: 250 })).thrown).toMatch('Accès refusé: permission « sales » (Écriture)');
    expect((await outcome('pos:hold-ticket', SENDER.readOnlySales, { lines: lines([1, 1]) })).thrown).toMatch('Accès refusé: permission « sales » (Écriture)');
    expect((await row('SELECT COUNT(*) AS n FROM sales')).n).toBe(0);
  });
});

describe('reads', () => {
  it('pos:catalog: cents, live stock, categories in table order, VAT only from an active rate', async () => {
    const { products, categories, taxEnabled } = await main.invoke('pos:catalog', SENDER.cashier);
    expect(taxEnabled).toBe(true);
    expect(categories).toEqual(['Boissons', 'Pâtisserie']);
    const cafe = products.find((p) => p.name === 'Café');
    expect(cafe).toEqual({ id: '1', name: 'Café', category: 'Boissons', priceCents: 250, stock: 10, lowStockThreshold: 2, manageStock: true, barcode: '6191234500017', vatRate: 19, priceType: 'ttc', kitchenUnsaid: true });
    expect(products.find((p) => p.name === 'Eau')).toEqual(expect.objectContaining({ vatRate: 0, manageStock: false, stock: 0 }));
  });

  it('pos:product-images: only the products with a photo, with their framing; a broken framing is ignored', async () => {
    await main.db.runQuery("UPDATE products SET image = 'data:image/png;base64,AA', image_settings = ? WHERE id = 1", [JSON.stringify({ fit: 'contain', zoom: 1.5, posX: 40, posY: 'x' })]);
    await main.db.runQuery("UPDATE products SET image = 'data:image/png;base64,BB', image_settings = 'not json' WHERE id = 2");
    const { images } = await main.invoke('pos:product-images', SENDER.cashier);
    expect(Object.keys(images)).toEqual(['1', '2']);
    expect(images[1]).toEqual({ src: 'data:image/png;base64,AA', fit: 'contain', zoom: 1.5, posX: 40, posY: undefined });
    expect(images[2]).toEqual(expect.objectContaining({ src: 'data:image/png;base64,BB', fit: 'cover' }));
  });

  it('pos:catalog with taxEnabled off: every rate is 0', async () => {
    await main.db.runQuery("INSERT INTO settings (key, value) VALUES ('taxEnabled', 'false')");
    const { products, taxEnabled } = await main.invoke('pos:catalog', SENDER.cashier);
    expect(taxEnabled).toBe(false);
    expect(products.every((p) => p.vatRate === 0)).toBe(true);
  });

  it('pos:find-products: an exact barcode first, else the name with accents folded', async () => {
    expect(await main.invoke('pos:find-products', SENDER.cashier, '6191234500024')).toEqual({ match: 'barcode', products: [expect.objectContaining({ id: '2' })] });
    const byName = await main.invoke('pos:find-products', SENDER.cashier, 'the a la');
    expect(byName.match).toBe('name');
    expect(byName.products.map((p) => p.name)).toEqual(['Thé à la menthe']);
    expect(await main.invoke('pos:find-products', SENDER.cashier, '   ')).toEqual({ match: 'none', products: [] });
    expect(await main.invoke('pos:find-products', SENDER.cashier, "x' OR 1=1 --")).toEqual({ match: 'name', products: [] });
  });

  it('pos:register: the session user\'s own shift', async () => {
    expect(await main.invoke('pos:register', SENDER.cashier)).toEqual(expect.objectContaining({ status: 'closed', shiftId: null }));
    await openShift(SENDER.admin, 50); // someone else's till does not open hers
    expect((await main.invoke('pos:register', SENDER.cashier)).status).toBe('closed');
    await openShift(SENDER.cashier, 150);
    expect(await main.invoke('pos:register', SENDER.cashier)).toEqual(expect.objectContaining({ status: 'open', openingFloatCents: 15000, cashCents: 0, nextReceiptNumber: 1, recentSales: [] }));
    await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 2]), method: 'card', expectedTotalCents: 500 });
    await main.invoke('pos:checkout', SENDER.admin, { lines: lines([1, 1]), method: 'card', expectedTotalCents: 250 }); // his till (opened above) takes this one
    const after = await main.invoke('pos:register', SENDER.cashier);
    expect(after).toEqual(expect.objectContaining({ cardCents: 500, nextReceiptNumber: 3 }));
    // her own paid sales only (not the admin's R000002)
    expect(after.recentSales).toEqual([expect.objectContaining({ id: 'R000001', items: 2, payment: 'card', amountCents: 500 })]);
  });
});

describe('pos:checkout', () => {
  beforeEach(() => openShift(SENDER.cashier, 100));

  it('records the sale under the session user, priced from the database, and moves the stock', async () => {
    const cart = lines([1, 2], [2, 1], [3, 1]);
    const expected = await shownTotal(cart);
    // Café 2×250 TTC (19 %), Thé 200 HT + 7 % = 214, Croissant 120 (no VAT): 834
    expect(expected).toBe(834);
    const result = await main.invoke('pos:checkout', SENDER.cashier, { lines: cart, method: 'cash', receivedCents: 1000, expectedTotalCents: expected, user_id: ids.admin, unitPriceCents: 1 });
    expect(result.ok).toBe(true);
    expect(result.receipt).toEqual(expect.objectContaining({
      receiptNumber: 'R000001', method: 'cash', totalCents: 834, receivedCents: 1000, changeCents: 166, itemCount: 4, discountCents: 0, cashier: 'kim',
    }));
    // VAT: Café round(500×19/119)=80, Thé round(200×7/100)=14, Croissant 0
    expect(result.receipt.taxCents).toBe(94);
    expect(result.receipt.subtotalCents).toBe(740);
    expect(await row('SELECT user_id, total, tax, subtotal, payment_method, status, receipt_number FROM sales')).toEqual({ user_id: ids.cashier, total: 8.34, tax: 0.94, subtotal: 7.4, payment_method: 'cash', status: 'paid', receipt_number: 'R000001' });
    expect((await main.db.getData('SELECT product_id, quantity, price FROM sale_items ORDER BY product_id')).map((r) => [r.product_id, r.quantity, r.price])).toEqual([[1, 2, 2.5], [2, 1, 2], [3, 1, 1.2]]);
    expect((await main.db.getData('SELECT id, stock FROM products ORDER BY id')).map((r) => r.stock)).toEqual([8, 2, 0, 0]);
    expect((await row("SELECT COUNT(*) AS n FROM stock_movements WHERE movement_type = 'sale'")).n).toBe(3);
    expect(await row("SELECT cash_sales FROM shifts WHERE status = 'open'")).toEqual({ cash_sales: 8.34 });
    // the croissant needs the kitchen: one kitchen ticket, as add-sale makes
    expect((await row('SELECT COUNT(*) AS n FROM kitchen_orders')).n).toBe(1);
  });

  it('numbers receipts in sequence with add-sale (one numbering)', async () => {
    const first = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1]), method: 'card', expectedTotalCents: 250 });
    await main.invoke('add-sale', SENDER.cashier, { items: [{ id: 1, name: 'Café', quantity: 1, price: 2.5 }], subtotal: 2.5, total: 2.5, tax: 0, payment_method: 'cash' });
    const third = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1]), method: 'other', expectedTotalCents: 250 });
    expect([first.receipt.receiptNumber, third.receipt.receiptNumber]).toEqual(['R000001', 'R000003']);
    expect(await row("SELECT card_sales, other_sales FROM shifts WHERE status = 'open'")).toEqual({ card_sales: 2.5, other_sales: 2.5 });
  });

  it('refuses a total that does not match the lines and the stored prices; nothing is written', async () => {
    const tampered = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 2]), method: 'cash', expectedTotalCents: 100 });
    expect(tampered).toEqual(expect.objectContaining({ ok: false, code: 'total-mismatch', details: { totalCents: 500 } }));
    const missing = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 2]), method: 'cash' });
    expect(missing.code).toBe('total-mismatch');
    expect((await row('SELECT COUNT(*) AS n FROM sales')).n).toBe(0);
    expect((await row('SELECT stock FROM products WHERE id = 1')).stock).toBe(10);
  });

  it('refuses insufficient stock for a managed product, with nothing written; an unmanaged one sells', async () => {
    const short = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1], [2, 4]), method: 'card', expectedTotalCents: await shownTotal(lines([1, 1], [2, 4])) });
    expect(short).toEqual(expect.objectContaining({ ok: false, code: 'insufficient-stock', details: { products: [{ productId: '2', name: 'Thé à la menthe', available: 3, requested: 4 }] } }));
    expect((await row('SELECT COUNT(*) AS n FROM sales')).n).toBe(0);
    expect((await main.db.getData('SELECT stock FROM products ORDER BY id')).map((r) => r.stock)).toEqual([10, 3, 1, 0]);
    const water = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([4, 3]), method: 'card', expectedTotalCents: 330 });
    expect(water.ok).toBe(true);
  });

  it('refuses when the cashier\'s register is closed', async () => {
    const before = await main.invoke('pos:checkout', SENDER.admin, { lines: lines([1, 1]), method: 'cash', expectedTotalCents: 250 });
    expect(before).toEqual(expect.objectContaining({ ok: false, code: 'register-closed' }));
  });

  it('refuses a cash payment below the total, an unknown method, bad lines and an unknown product', async () => {
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1]), method: 'cash', receivedCents: 200, expectedTotalCents: 250 })).code).toBe('insufficient-payment');
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1]), method: 'bitcoin', expectedTotalCents: 250 })).code).toBe('invalid-method');
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: [], method: 'cash', expectedTotalCents: 0 })).code).toBe('empty-cart');
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 0]), method: 'cash', expectedTotalCents: 0 })).code).toBe('invalid-quantity');
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1.5]), method: 'cash', expectedTotalCents: 250 })).code).toBe('invalid-quantity');
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([777, 1]), method: 'cash', expectedTotalCents: 250 })).code).toBe('unknown-product');
    expect((await row('SELECT COUNT(*) AS n FROM sales')).n).toBe(0);
  });

  it('discounts: a percent of the gross or an amount capped at it; VAT shrinks in proportion', async () => {
    const cart = lines([1, 4]); // 1000 TTC, VAT 160
    const tenPercent = await main.invoke('pos:checkout', SENDER.cashier, { lines: cart, discount: { type: 'percent', value: 10 }, method: 'card', expectedTotalCents: 900 });
    expect(tenPercent.receipt).toEqual(expect.objectContaining({ grossCents: 1000, discountCents: 100, totalCents: 900, taxCents: 144 }));
    const capped = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1]), discount: { type: 'amount', value: 99999 }, method: 'card', expectedTotalCents: 0 });
    expect(capped.receipt).toEqual(expect.objectContaining({ discountCents: 250, totalCents: 0, taxCents: 0 }));
    expect((await main.invoke('pos:checkout', SENDER.cashier, { lines: cart, discount: { type: 'percent', value: 150 }, method: 'card', expectedTotalCents: 0 })).code).toBe('invalid-discount');
  });

  it('merges duplicate lines of one product', async () => {
    const result = await main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, 1], [1, 2]), method: 'card', expectedTotalCents: 750 });
    expect(result.receipt.lines).toEqual([expect.objectContaining({ productId: '1', quantity: 3, lineTotalCents: 750 })]);
  });
});

describe('a table and its open order', () => {
  const orders = () => main.invoke('pos:held-tickets', SENDER.cashier).then((tickets) => tickets.filter((ticket) => ticket.tableNumber));
  const status = async (name) => (await main.db.getRow('SELECT status FROM restaurant_tables WHERE table_number = ?', [name])).status;
  const hold = (ticket) => main.invoke('pos:hold-ticket', SENDER.cashier, ticket);
  const change = (value) => main.invoke('pos:table-order', SENDER.admin, value);

  beforeEach(async () => {
    await main.db.runQuery('DELETE FROM held_orders');
    for (const name of ['T7', 'T8', 'T9']) await main.db.runQuery("INSERT OR REPLACE INTO restaurant_tables (table_number, capacity, status) VALUES (?, 4, 'available')", [name]);
  });

  test('saving a ticket on a table occupies it, under the number typed or its name', async () => {
    expect(await hold({ lines: lines([1, 2]), tableNumber: 7, guests: 3 })).toEqual(expect.objectContaining({ ok: true }));
    expect(await orders()).toEqual([expect.objectContaining({ tableNumber: 'T7', guests: 3, billRequested: false, lines: [expect.objectContaining({ productId: '1', quantity: 2 })] })]);
    expect(await status('T7')).toBe('occupied');
  });

  test('a table has one order: opened it is replaced, from another ticket it is completed', async () => {
    await hold({ lines: lines([1, 2]), tableNumber: 'T7' });
    const [first] = await orders();
    expect((await main.invoke('pos:recall-ticket', SENDER.cashier, first.id)).tableNumber).toBe('T7');
    expect(await orders()).toHaveLength(1); // still saved while it is on screen
    await hold({ lines: lines([1, 1]), tableNumber: 'T7', openedTable: 'T7' });
    expect((await orders())[0].lines.map((line) => line.quantity)).toEqual([1]);
    await hold({ lines: lines([1, 1], [3, 1]), tableNumber: 'T7' });
    const after = await orders();
    expect(after).toHaveLength(1);
    expect(after[0].lines.map((line) => [line.productId, line.quantity])).toEqual([['1', 2], ['3', 1]]);
  });

  test('emptying an opened order frees the table', async () => {
    await hold({ lines: lines([1, 1]), tableNumber: 'T7' });
    await hold({ lines: [], openedTable: 'T7', tableNumber: 'T7' });
    expect(await orders()).toEqual([]);
    expect(await status('T7')).toBe('available');
  });

  test('an order moves to a free table only', async () => {
    await hold({ lines: lines([1, 1]), tableNumber: 'T7' });
    await hold({ lines: lines([3, 1]), tableNumber: 'T8' });
    expect(await change({ tableNumber: 'T7', action: 'move', value: 'T8' })).toEqual(expect.objectContaining({ ok: false, code: 'table-busy' }));
    expect(await change({ tableNumber: 'T7', action: 'move', value: 'T9' })).toEqual({ ok: true });
    expect((await orders()).map((order) => order.tableNumber).sort()).toEqual(['T8', 'T9']);
    expect([await status('T7'), await status('T9')]).toEqual(['available', 'occupied']);
  });

  test('a split bill leaves the rest on the table; paying the rest frees it', async () => {
    await hold({ lines: lines([1, 2]), tableNumber: 'T7' });
    const pay = async (quantity, split) => main.invoke('pos:checkout', SENDER.cashier, { lines: lines([1, quantity]), method: 'card', expectedTotalCents: 250 * quantity, tableNumber: 'T7', openedTable: 'T7', split });
    await openShift(SENDER.cashier);
    expect((await pay(1, true)).ok).toBe(true);
    expect((await orders())[0].lines.map((line) => line.quantity)).toEqual([1]);
    expect(await status('T7')).toBe('occupied');
    expect((await pay(1)).ok).toBe(true);
    expect(await orders()).toEqual([]);
    expect(await status('T7')).toBe('available');
  });

  test('the bill request and the guest count are kept on the order', async () => {
    await hold({ lines: lines([1, 1]), tableNumber: 'T7' });
    await change({ tableNumber: 'T7', action: 'bill', value: true });
    await change({ tableNumber: 'T7', action: 'guests', value: 5 });
    expect((await orders())[0]).toEqual(expect.objectContaining({ billRequested: true, guests: 5 }));
    expect((await change({ tableNumber: 'T8', action: 'bill', value: true })).code).toBe('no-order');
  });
});

describe('how many orders may wait to be paid', () => {
  const hold = (tableNumber) => main.invoke('pos:hold-ticket', SENDER.cashier, { lines: lines([1, 1]), tableNumber });
  const setLimit = (value) => main.invoke('settings:set', SENDER.admin, 'maxOpenOrders', value);
  const fill = (n) => main.db.runQuery(`WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < ${n}) INSERT INTO held_orders (items, total, table_number) SELECT '[]', 1, 'X' || i FROM c`);

  it('20 until the shop chooses, then its own number, up to 100; all of them are listed', async () => {
    await fill(20);
    const refused = await hold('T1');
    expect([refused.code, refused.message]).toEqual(['hold-limit', expect.stringContaining('maximum : 20')]);
    expect((await setLimit(100)).success).toBe(true);
    await fill(79);
    expect((await hold('T1')).ok).toBe(true);
    expect(await main.invoke('pos:held-tickets', SENDER.cashier)).toHaveLength(100);
    expect((await hold('T2')).code).toBe('hold-limit');
    expect((await hold('T1')).ok).toBe(true); // an order already saved still takes more dishes
  });

  it('a lower number hides no order; one out of 1 to 100 is refused', async () => {
    await fill(5);
    expect((await setLimit(3)).success).toBe(true);
    expect(await main.invoke('pos:held-tickets', SENDER.cashier)).toHaveLength(5);
    for (const wrong of [0, 101, -1, '', 'abc', 2.5]) expect([wrong, (await setLimit(wrong)).success]).toEqual([wrong, false]);
    expect((await hold('T1')).message).toContain('maximum : 3');
    // the template's own Sales page follows it too
    expect(await main.invoke('hold-order', SENDER.cashier, { items: [], total: 1 })).toEqual(expect.objectContaining({ ok: false, code: 'hold-limit' }));
    expect(await main.invoke('pos:held-tickets', SENDER.cashier)).toHaveLength(5);
  });
});

describe('hold and recall', () => {
  it('parks a ticket priced from the database and gives its lines back once', async () => {
    const held = await main.invoke('pos:hold-ticket', SENDER.cashier, { lines: lines([1, 2], [3, 1]), discount: { type: 'percent', value: 10 } });
    expect(held.ok).toBe(true);
    const list = await main.invoke('pos:held-tickets', SENDER.cashier);
    expect(list).toEqual([expect.objectContaining({ id: held.id, totalCents: 558, lines: [{ productId: '1', name: 'Café', quantity: 2, unitPriceCents: 250 }, { productId: '3', name: 'Croissant', quantity: 1, unitPriceCents: 120 }] })]);
    // the template's own Sales page can read it: items keep its { id, name, quantity, price } shape
    const legacy = await main.invoke('get-held-orders', SENDER.cashier);
    expect(legacy[0].items).toEqual([{ id: 1, name: 'Café', quantity: 2, price: 2.5 }, { id: 3, name: 'Croissant', quantity: 1, price: 1.2 }]);
    const recalled = await main.invoke('pos:recall-ticket', SENDER.cashier, held.id);
    expect(recalled).toEqual({ ok: true, tableNumber: null, heldId: null, order: { type: null, name: '', phone: '', address: '' }, customer: null, guests: 0, lines: [{ productId: '1', name: 'Café', quantity: 2 }, { productId: '3', name: 'Croissant', quantity: 1 }], discount: { type: 'percent', value: 10 } });
    expect(await main.invoke('pos:recall-ticket', SENDER.cashier, held.id)).toEqual(expect.objectContaining({ ok: false, code: 'no-held' }));
    // parking moves no stock
    expect((await row('SELECT stock FROM products WHERE id = 1')).stock).toBe(10);
  });
});

describe('report:categories', () => {
  it('groups the sales by family, not by product', async () => {
    const run = (sql, params) => main.db.runQuery(sql, params);
    await run("INSERT INTO sales (id, total, status, created_at) VALUES (900, 4.5, 'completed', datetime('now'))");
    await run('INSERT INTO sale_items (sale_id, product_id, quantity, price) VALUES (900, 1, 1, 2.5), (900, 2, 1, 2)');
    const { data } = await main.invoke('report:categories', SENDER.admin, { period: 'today' });
    expect(data.map((family) => family.name)).toEqual(['Boissons']);
    expect(data[0]).toMatchObject({ count: 2, totalRevenue: 4.5 });
  });
});
