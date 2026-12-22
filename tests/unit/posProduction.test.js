/**
 * Recipes and production (licence module `production`; pos-template/src/electron/production/recipes.cjs):
 * a dish takes its ingredients when it is sold, bread when it is baked, and costs what they cost.
 */
const { it, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2 };
const PIZZA = 1; const BREAD = 2; const WATER = 3;
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const all = (sql, params) => main.db.getData(sql, params);
const product = async (id) => (await all('SELECT stock, cost_price, manage_stock FROM products WHERE id = ?', [id]))[0];
const stockOf = async (...ids) => Promise.all(ids.map(async (id) => (await product(id)).stock));
const pay = (lines, expectedTotalCents, more = {}) => cashier('pos:checkout', { lines, method: 'card', expectedTotalCents, ...more });
const ingredient = async (name, unit, costCents, stock) => (await admin('production:ingredient-save', { name, unit, costCents, stock })).id;
const recipe = (productId, mode, made, items) => admin('production:recipe-save', { productId, mode, made, items: items.map(([id, quantity]) => ({ productId: id, quantity })) });

async function start(options) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, options);
  const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, family, category, stock, unit, manage_stock) VALUES
    (1, 'Pizza', 12, 0, 'Plats', 'Plats', 5, 'pièce', 1), (2, 'Pain', 1, 0, 'Pains', 'Pains', 0, 'pièce', 1), (3, 'Eau', 1, 0.4, 'Boissons', 'Boissons', 10, 'pièce', 1)`);
  await cashier('caisse:open-shift', { opening_float: 100 });
}
afterEach(async () => { await main.close(); });

it('a dish made on order takes its ingredients when it is sold, a sauce made the same way too', async () => {
  await start();
  const flour = await ingredient('Farine', 'kg', 200, 2);
  const tomato = await ingredient('Tomate', 'kg', 300, 1);
  const sauce = await ingredient('Sauce', 'L', 0, 0);
  expect(await recipe(sauce, 'sale', 2, [[tomato, 1]])).toMatchObject({ ok: true });
  await recipe(PIZZA, 'sale', 1, [[flour, 0.25], [sauce, 0.2]]);
  // 0.25 kg at 2.00 + 0.1 kg of tomato at 3.00
  expect(await product(PIZZA)).toMatchObject({ cost_price: 0.8, manage_stock: 0 });
  const page = await admin('production:list');
  expect(page.products.find((one) => one.id === PIZZA).recipe).toMatchObject({ mode: 'sale', possible: 8 });
  expect((await admin('pos:stock-list')).map((one) => one.name)).toEqual(['Eau', 'Farine', 'Pain', 'Tomate']);

  const { receipt } = await pay([{ productId: PIZZA, quantity: 2 }], 2400);
  expect(await stockOf(PIZZA, flour, tomato)).toEqual([5, 1.5, 0.8]);
  expect((await all("SELECT product_name, quantity, reason FROM stock_movements WHERE movement_type = 'out' ORDER BY id"))).toEqual([
    { product_name: 'Farine', quantity: 0.5, reason: `Ingrédients de la vente #${receipt.saleId}` }, { product_name: 'Tomate', quantity: 0.2, reason: `Ingrédients de la vente #${receipt.saleId}` }]);
  // Never stops a sale
  expect(await pay([{ productId: PIZZA, quantity: 7 }], 8400)).toMatchObject({ ok: true });
  expect((await stockOf(flour))[0]).toBe(-0.25);
});

it('nobody can buy an ingredient, the stock and the counts know it', async () => {
  await start();
  const flour = await ingredient('Farine', 'kg', 200, 2);
  expect((await cashier('pos:catalog')).products.map((one) => one.name).sort()).toEqual(['Eau', 'Pain', 'Pizza']);
  expect((await cashier('pos:find-products', 'farine')).products).toEqual([]);
  expect((await admin('pos:stock-list')).map((one) => one.name)).toContain('Farine');
  await admin('pos:count-start', 'Ingrédients');
  expect((await admin('pos:count-current')).products.map((one) => one.id)).toEqual([String(flour)]);
  expect(await admin('production:ingredient-save', { name: 'farine', unit: 'kg', costCents: 0 })).toMatchObject({ code: 'duplicate' });
  await recipe(PIZZA, 'sale', 1, [[flour, 0.25]]);
  expect(await admin('production:ingredient-save', { id: flour, name: 'Farine T55', unit: 'pièce', costCents: 200 })).toMatchObject({ code: 'unit-used' });
  expect(await admin('production:ingredient-save', { id: flour, name: 'Farine T55', unit: 'kg', costCents: 400, threshold: 1 })).toMatchObject({ ok: true });
  expect((await product(PIZZA)).cost_price).toBe(1);
  await main.db.runQuery('DELETE FROM stock_movements');
  await expect(admin('delete-product', flour, { canDelete: true })).rejects.toThrow('recette de Pizza');
  await admin('production:recipe-delete', PIZZA);
  expect(await admin('delete-product', flour, { canDelete: true })).toMatchObject({ success: true });
});

it('bread is baked first: ingredients out, bread in, then only bread is sold', async () => {
  await start();
  const flour = await ingredient('Farine', 'kg', 200, 3);
  await recipe(BREAD, 'batch', 10, [[flour, 2.5]]);
  expect(await product(BREAD)).toMatchObject({ cost_price: 0.5, manage_stock: 1 });
  const { id, costCents } = await admin('production:make', { productId: BREAD, quantity: 10 });
  expect([costCents, await stockOf(BREAD, flour)]).toEqual([500, [10, 0.5]]);
  await pay([{ productId: BREAD, quantity: 4 }], 400);
  expect(await stockOf(BREAD, flour)).toEqual([6, 0.5]);
  expect(await admin('production:cancel', id)).toMatchObject({ code: 'already-sold' });

  const short = await admin('production:make', { productId: BREAD, quantity: 10 });
  expect(short).toMatchObject({ ok: false, code: 'short', short: ['Farine : il faut 2.500 kg, il reste 0.500 kg'] });
  const forced = await admin('production:make', { productId: BREAD, quantity: 10, force: true });
  expect(await stockOf(BREAD, flour)).toEqual([16, 0]);
  expect(await admin('production:cancel', forced.id)).toMatchObject({ ok: true });
  expect(await stockOf(BREAD, flour)).toEqual([6, 0.5]); // only what was really taken
  expect(await admin('production:cancel', forced.id)).toMatchObject({ code: 'cancelled' });

  expect(await admin('production:loss', { productId: BREAD, quantity: 7 })).toMatchObject({ code: 'too-many' });
  await admin('production:loss', { productId: BREAD, quantity: 6, reason: 'Invendu' });
  const page = await admin('production:list');
  expect([page.losses[0], page.productions.map((row) => row.cancelled)]).toEqual([expect.objectContaining({ name: 'Pain', quantity: 6, reason: 'Invendu', costCents: 300, today: true }), [true, false]]);
});

it('refuses a recipe that turns in circles or says nothing', async () => {
  await start();
  const dough = await ingredient('Pâte', 'kg', 0, 0);
  const flour = await ingredient('Farine', 'kg', 200, 3);
  await recipe(dough, 'batch', 1, [[flour, 0.6]]);
  await recipe(PIZZA, 'sale', 1, [[dough, 0.25]]);
  expect((await product(PIZZA)).cost_price).toBe(0.3);
  expect(await recipe(dough, 'batch', 1, [[PIZZA, 1]])).toMatchObject({ code: 'loop' });
  expect(await recipe(PIZZA, 'sale', 1, [[PIZZA, 1]])).toMatchObject({ code: 'loop' });
  expect(await recipe(PIZZA, 'sale', 1, [])).toMatchObject({ code: 'empty' });
  expect(await recipe(PIZZA, 'sale', 0, [[dough, 1]])).toMatchObject({ code: 'invalid-quantity' });
  expect(await recipe(PIZZA, 'sale', 1, [[dough, 0]])).toMatchObject({ code: 'invalid-quantity' });
  expect(await admin('production:make', { productId: PIZZA, quantity: 1 })).toMatchObject({ code: 'no-recipe' });
  await admin('production:recipe-delete', PIZZA);
  await pay([{ productId: PIZZA, quantity: 1 }], 1200);
  expect(await stockOf(dough)).toEqual([0]);
  await expect(cashier('production:recipe-save', {})).rejects.toThrow(/refusé/);
});

it('a delivery changes the cost price; a dish inside a set menu takes its ingredients', async () => {
  await start();
  await main.db.runQuery("INSERT INTO suppliers (id, name) VALUES (1, 'Moulin')");
  const flour = await ingredient('Farine', 'kg', 200, 3);
  await recipe(PIZZA, 'sale', 1, [[flour, 0.5]]);
  const { id } = await admin('pos:purchase-receive', { supplierId: 1, lines: [{ productId: flour, quantity: 5, costCents: 300 }] });
  expect((await product(PIZZA)).cost_price).toBe(1.5);
  await admin('pos:purchase-cancel', id);
  expect((await product(PIZZA)).cost_price).toBe(1);
  const menu = await admin('pos:menu-save', { name: 'Menu', priceCents: 1300, family: 'Plats', steps: [{ name: 'Plat', options: [{ productId: PIZZA, priceCents: 0 }] }] });
  const row = (await cashier('pos:catalog')).products.find((one) => one.name === 'Menu');
  expect([menu.ok, Boolean(row)]).toEqual([true, true]);
  expect(await pay([{ productId: `${row.id}~${row.optionGroups[0].options[0].id}`, quantity: 2 }], 2600)).toMatchObject({ ok: true });
  expect(await stockOf(flour)).toEqual([2]);
});

it('batches: what is made carries its date, ingredients leave the first to expire first', async () => {
  await start();
  const flour = await ingredient('Farine', 'kg', 200, 4);
  await recipe(BREAD, 'batch', 1, [[flour, 0.5]]);
  await admin('pos:batch-save', { productId: flour, number: 'F2', expiresOn: '2099-02-01', quantity: 2 });
  await admin('pos:batch-save', { productId: flour, number: 'F1', expiresOn: '2099-01-01', quantity: 2 });
  await admin('production:make', { productId: BREAD, quantity: 5, number: 'P1', expiresOn: '2099-01-02' });
  expect((await all('SELECT number, quantity FROM product_batches ORDER BY id'))).toEqual([{ number: 'F2', quantity: 1.5 }, { number: 'F1', quantity: 0 }, { number: 'P1', quantity: 5 }]);
});

it('nothing of it without the module', async () => {
  await start({ licensedModules: ['pos-core'] });
  await main.db.runQuery("INSERT INTO recipes (product_id, made, mode) VALUES (1, 1, 'sale')");
  await main.db.runQuery('INSERT INTO recipe_items (product_id, ingredient_id, quantity) VALUES (1, 3, 1)');
  await pay([{ productId: PIZZA, quantity: 1 }], 1200);
  expect(await stockOf(PIZZA, WATER)).toEqual([4, 10]);
  await expect(admin('production:list')).rejects.toThrow();
});
