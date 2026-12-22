/**
 * Sizes and colours (stock/variants.cjs, licence module `variants`) and importing a product
 * list (stock/catalogueImport.cjs, every licence), over the template's handlers.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ALL_LICENCE_MODULES, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2, adder: 3 };
let main;
const as = (who) => (channel, ...args) => main.invoke(channel, SENDER[who], ...args);
const admin = as('admin');
const cashier = as('cashier');
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);

async function start(options) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, options);
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier', modules: [moduleRow('sales', { create: 1 })] }),
    adder: await main.createUser({ username: 'ana', role: 'cashier', modules: [moduleRow('inventory', { create: 1 })] }),
  };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, family, stock, price_type, manage_stock, barcode) VALUES
    (1, 'T-shirt', 35, 18, 'Hauts', 'Hauts', 7, 'ttc', 1, '600'),
    (2, 'Ceinture', 20, 8, 'Accessoires', 'Accessoires', 5, 'ttc', 1, '601')`);
}
beforeEach(() => start());
afterEach(async () => { await main.close?.(); });

const M = { size: 'M', color: 'Noir', priceCents: 3500, costCents: 1800, stock: 4, barcode: '701' };
const L = { size: 'L', color: 'Noir', priceCents: 3900, costCents: 1800, stock: 2, barcode: '702' };
const save = (variants, productId = 1) => admin('pos:variants-save', { productId, variants });
const sizes = () => all('SELECT id, name, size, color, price, stock, barcode, on_sale FROM products WHERE parent_id = 1 ORDER BY variant_position, id');
const sell = (lines, expectedTotalCents) => admin('pos:checkout', { lines, discount: null, method: 'card', expectedTotalCents });

describe('sizes and colours', () => {
  it('each is a product with its own stock, price and barcode; the item keeps no stock', async () => {
    expect(await save([M, L])).toMatchObject({ ok: true, count: 2 });
    expect(await sizes()).toMatchObject([{ name: 'T-shirt - M / Noir', price: 35, stock: 4, barcode: '701' }, { name: 'T-shirt - L / Noir', price: 39, stock: 2, barcode: '702' }]);
    expect(await row('SELECT stock, manage_stock FROM products WHERE id = 1')).toEqual({ stock: 0, manage_stock: 0 });
    expect(await all("SELECT movement_type, quantity, user_name FROM stock_movements WHERE reference = 'TAILLES' ORDER BY id")).toEqual([
      { movement_type: 'in', quantity: 4, user_name: 'boss' }, { movement_type: 'in', quantity: 2, user_name: 'boss' }, { movement_type: 'out', quantity: 7, user_name: 'boss' }]);
  });

  it('the till groups them, sells the one chosen and refuses the item alone', async () => {
    await save([L, M]);
    const { products } = await admin('pos:catalog');
    expect(products.find((product) => product.id === '1')).toMatchObject({ hasVariants: true });
    expect(products.filter((product) => product.parentId === '1').map((product) => product.size)).toEqual(['L', 'M']);
    const [large] = await sizes();
    await admin('caisse:open-shift', { opening_float: 0 });
    expect(await sell([{ productId: '1', quantity: 1 }], 3500)).toMatchObject({ ok: false, code: 'options-missing' });
    expect(await sell([{ productId: String(large.id), quantity: 2 }], 7800)).toMatchObject({ ok: true, receipt: { totalCents: 7800 } });
    expect((await sizes())[0].stock).toBe(0);
    expect(await sell([{ productId: String(large.id), quantity: 1 }], 3900)).toMatchObject({ ok: false, code: 'insufficient-stock' });
  });

  it('shelves, counts and figures see the sizes, not the item', async () => {
    await save([M, L]);
    expect((await admin('pos:stock-list')).map((product) => product.name)).toEqual(['Ceinture', 'T-shirt - L / Noir', 'T-shirt - M / Noir']);
    await admin('pos:count-start', 'Hauts');
    expect((await admin('pos:count-current')).products.map((product) => product.expected).sort()).toEqual([2, 4]);
    expect((await admin('pos:options-setup')).products.map((product) => product.name)).toEqual(['Ceinture', 'T-shirt - L / Noir', 'T-shirt - M / Noir']);
  });

  it('keeps the stock unless a figure is sent, and lets two barcodes change places', async () => {
    await save([M, L]);
    const { stock, ...rest } = M;
    expect(await save([{ ...rest, barcode: '702' }, { ...L, stock: 9, barcode: '701' }])).toMatchObject({ ok: true });
    expect((await sizes()).map((size) => [size.stock, size.barcode])).toEqual([[4, '702'], [9, '701']]);
    expect(stock).toBe(4);
  });

  it('a size taken away leaves the shelf and comes back as the same product', async () => {
    await save([M, L]);
    const before = await sizes();
    await save([M]);
    expect((await sizes()).find((size) => size.size === 'L')).toMatchObject({ on_sale: 0, stock: 0, barcode: null });
    expect((await admin('pos:catalog')).products.some((product) => product.size === 'L')).toBe(false);
    await save([M, { ...L, size: 'l', stock: 3 }]);
    expect((await sizes()).map((size) => size.id)).toEqual(before.map((size) => size.id));
    expect(await save([])).toMatchObject({ ok: true, count: 0 });
    expect((await row('SELECT manage_stock FROM products WHERE id = 1')).manage_stock).toBe(1);
  });

  it('refuses what is wrong and changes nothing', async () => {
    const code = async (variants, id) => (await save(variants, id)).code;
    expect(await code([M, { ...L, size: 'm' }])).toBe('duplicate');
    expect(await code([M, { ...L, barcode: '701' }])).toBe('barcode-used');
    expect(await code([{ ...M, barcode: '601' }])).toBe('barcode-used');
    expect(await code([{ ...M, barcode: '600' }])).toBe('barcode-used');
    expect(await code([{ ...M, priceCents: 0 }])).toBe('invalid-amount');
    expect(await code([{ ...M, stock: -1 }])).toBe('invalid-quantity');
    expect(await code([{ ...M, size: ' ', color: '' }])).toBe('invalid');
    expect(await code([M], 99)).toBe('unknown-product');
    expect(await sizes()).toEqual([]);
    await save([M]);
    expect(await code([L], (await sizes())[0].id)).toBe('invalid');
  });

  it('they follow the item: its name, its family, and its price when theirs was the same', async () => {
    await save([M, L]);
    const item = await row('SELECT * FROM products WHERE id = 1');
    await main.quietly(() => admin('update-product', 1, { ...item, name: 'Tee', price: 40, family: 'Été', category: 'Été', manage_stock: true, stock: 50 }));
    expect((await sizes()).map((size) => [size.name, size.price])).toEqual([['Tee - M / Noir', 40], ['Tee - L / Noir', 39]]);
    expect(await row('SELECT stock, manage_stock FROM products WHERE id = 1')).toEqual({ stock: 0, manage_stock: 0 });
  });

  it('only with the module, and only for who may change products', async () => {
    await expect(cashier('pos:variants-save', { productId: 1, variants: [M] })).rejects.toThrow(/inventory/);
    await main.close?.();
    await start({ licensedModules: ALL_LICENCE_MODULES.filter((name) => name !== 'variants') });
    await expect(save([M])).rejects.toThrow(/licence/);
  });
});

describe('importing a product list', () => {
  const rows = [
    { line: 2, name: 'Jean', family: 'hauts', priceCents: 8900, costCents: 4000, stock: 6, barcode: '801' },
    { line: 3, name: 'Écharpe', family: 'Hiver', priceCents: 2500, costCents: null, stock: null },
    { line: 4, name: 'ceinture', priceCents: 2200, stock: 50 },
    { line: 5, name: '', priceCents: 100 },
    { line: 6, name: 'Gants', priceCents: null },
    { line: 7, name: 'Bonnet', priceCents: 900, problem: 'Stock illisible' },
    { line: 8, name: 'jean', priceCents: 1 },
  ];
  const load = (extra = {}) => admin('pos:catalogue-import', { rows, ...extra });

  it('says what will happen and writes nothing before it is confirmed', async () => {
    const before = await all('SELECT * FROM products');
    const preview = await load({ preview: true });
    expect(preview).toMatchObject({ ok: true, created: 2, updated: 0, skipped: 1, families: ['Hiver'] });
    expect(preview.problems.map((problem) => [problem.line, problem.reason])).toEqual([[5, 'Pas de nom'], [6, 'Pas de prix'], [7, 'Stock illisible'], [8, 'Deux fois dans le fichier']]);
    expect(await all('SELECT * FROM products')).toEqual(before);
    expect(await row("SELECT 1 AS yes FROM product_families WHERE name = 'Hiver'")).toBeFalsy();
    expect(await load()).toMatchObject({ created: 2, skipped: 1 });
    expect(await row("SELECT price, cost_price, stock, family, barcode FROM products WHERE name = 'Jean'")).toMatchObject({ price: 89, cost_price: 40, stock: 6, barcode: '801' });
    expect(await row("SELECT quantity, user_name FROM stock_movements WHERE reference = 'IMPORT'")).toEqual({ quantity: 6, user_name: 'boss' });
  });

  it('updates what is there only when asked, its stock only when asked too, and empties nothing', async () => {
    await load({ updateExisting: true });
    expect(await row('SELECT name, price, cost_price, stock, family FROM products WHERE id = 2')).toEqual({ name: 'Ceinture', price: 22, cost_price: 8, stock: 5, family: 'Accessoires' });
    await load({ updateExisting: true, updateStock: true });
    expect((await row('SELECT stock FROM products WHERE id = 2')).stock).toBe(50);
  });

  it('lines with sizes make one item and its sizes; a refused line leaves nothing behind', async () => {
    const line = (n, size, extra = {}) => ({ line: n, name: 'Robe', family: 'Robes', size, color: 'Rouge', priceCents: 12000, stock: 3, barcode: `90${n}`, ...extra });
    const report = await admin('pos:catalogue-import', { rows: [line(2, 'S'), line(3, 'M'), line(4, 'L', { barcode: '601' }), line(5, 'S', { name: 'Jupe', family: 'Jupes', barcode: '600' })] });
    expect(report).toMatchObject({ created: 2, families: ['Robes'] });
    expect(report.problems.map((problem) => problem.line)).toEqual([4, 5]);
    expect(await all("SELECT name, stock, manage_stock FROM products WHERE name LIKE 'Robe%' ORDER BY id")).toEqual([
      { name: 'Robe', stock: 0, manage_stock: 0 }, { name: 'Robe - S / Rouge', stock: 3, manage_stock: 1 }, { name: 'Robe - M / Rouge', stock: 3, manage_stock: 1 }]);
    expect(await all("SELECT name FROM products WHERE name LIKE 'Jupe%'")).toEqual([]);
    expect(await admin('pos:catalogue-import', { rows: [line(2, 'S', { priceCents: 9900 })], updateExisting: true })).toMatchObject({ updated: 1 });
    expect((await row("SELECT price FROM products WHERE name = 'Robe - S / Rouge'")).price).toBe(99);
  });

  it('adding needs the right to add, updating the right to change', async () => {
    await expect(cashier('pos:catalogue-import', { rows })).rejects.toThrow(/inventory/);
    expect(await as('adder')('pos:catalogue-import', { rows, preview: true })).toMatchObject({ ok: true });
    await expect(as('adder')('pos:catalogue-import', { rows, updateExisting: true })).rejects.toThrow(/inventory/);
    expect(await admin('pos:catalogue-import', { rows: [] })).toMatchObject({ ok: false });
  });
});
