/**
 * Supplements, set menus and takeaway (pos-template/src/electron/sales/productOptions.cjs,
 * takeaway.cjs) through the app's guarded IPC, on the template's real schema.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { parseLineId, lineId } = require(path.join(ELECTRON, 'sales', 'productOptions.cjs'));

const SENDER = { admin: 1, cashier: 2, reader: 3 };
let main;
const as = (who) => (channel, ...args) => main.invoke(channel, SENDER[who], ...args);
const admin = as('admin');
const cashier = as('cashier');
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);
const stock = async (id) => (await row('SELECT stock FROM products WHERE id = ?', [id])).stock;

/** Burger (1) with supplements; a set menu (burger + drink). Returns the ids. */
async function setUp() {
  const extras = await admin('pos:options-save', {
    name: 'Suppléments', min: 0, max: 2, productIds: [1],
    options: [{ name: 'Fromage', priceCents: 150 }, { name: 'Sans oignon', priceCents: 0 }, { name: 'Bacon', priceCents: 200 }],
  });
  const menu = await admin('pos:menu-save', {
    name: 'Menu midi', family: 'Menus', priceCents: 1500,
    steps: [
      { name: 'Plat', options: [{ productId: 1, priceCents: 0 }] },
      { name: 'Boisson', options: [{ productId: 2, priceCents: 0 }, { productId: 3, priceCents: 100 }] },
    ],
  });
  expect([extras.ok, menu.ok]).toEqual([true, true]);
  const setup = await admin('pos:options-setup');
  const group = setup.groups[0];
  const steps = setup.menus[0].steps;
  return {
    menuId: menu.productId, groupId: extras.id, setup,
    cheese: group.options[0].id, noOnion: group.options[1].id, bacon: group.options[2].id,
    burgerStep: steps[0].options[0].id, cola: steps[1].options[0].id, juice: steps[1].options[1].id,
  };
}
const pay = (lines, expectedTotalCents, extra = {}) => cashier('pos:checkout', { lines, method: 'cash', expectedTotalCents, ...extra });

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  const ids = {
    admin: await main.createUser({ username: 'boss', role: 'admin' }),
    cashier: await main.createUser({ username: 'kim', role: 'cashier' }),
    reader: await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('sales')] }),
  };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, family, stock, price_type, manage_stock, requires_kitchen, preparation_department) VALUES
    (1, 'Burger', 10, 4, 'Plats', 'Plats', 10, 'ttc', 1, 1, 'Grill'),
    (2, 'Cola', 3, 1, 'Boissons', 'Boissons', 5, 'ttc', 1, 0, NULL),
    (3, 'Jus', 5, 2, 'Boissons', 'Boissons', 1, 'ttc', 1, 0, NULL)`);
  await cashier('caisse:open-shift', { opening_float: 100 });
});
afterEach(async () => { await main.close?.(); });

describe('a line is its product and its choices', () => {
  it('reads and writes line ids', () => {
    expect(parseLineId('12~7.3')).toEqual({ productId: 12, optionIds: [3, 7] });
    expect(parseLineId(12)).toEqual({ productId: 12, optionIds: [] });
    expect([parseLineId('12~'), parseLineId('a'), parseLineId('0'), parseLineId('1~2;3')]).toEqual([null, null, null, null]);
    expect([lineId('12'), lineId(12, [7, 3])]).toEqual([12, '12~3.7']);
  });
});

describe('supplements', () => {
  it('are offered with the product and priced by the main process', async () => {
    const { cheese, noOnion } = await setUp();
    const burger = (await cashier('pos:catalog')).products.find((product) => product.id === '1');
    expect(burger.optionGroups).toEqual([expect.objectContaining({ name: 'Suppléments', min: 0, max: 2 })]);
    const lines = [{ productId: 1, quantity: 1 }, { productId: lineId(1, [cheese, noOnion]), quantity: 2 }];
    expect(await pay(lines, 3000)).toEqual(expect.objectContaining({ ok: false, code: 'total-mismatch' }));
    const { receipt } = await pay(lines, 3300);
    expect(receipt.lines.map((line) => [line.name, line.detail, line.unitPriceCents])).toEqual([['Burger', undefined, 1000], ['Burger', 'Fromage, Sans oignon', 1150]]);
    expect(await stock(1)).toBe(7);
    const order = await row('SELECT items, department FROM kitchen_orders');
    expect(JSON.parse(order.items).map((item) => item.special_instructions)).toEqual([undefined, 'Fromage, Sans oignon']);
  });

  it('keep to their number, and to their own product', async () => {
    const { cheese, noOnion, bacon } = await setUp();
    expect(await pay([{ productId: lineId(1, [cheese, noOnion, bacon]), quantity: 1 }], 1350)).toEqual(expect.objectContaining({ code: 'options-invalid' }));
    expect(await pay([{ productId: lineId(2, [cheese]), quantity: 1 }], 450)).toEqual(expect.objectContaining({ code: 'options-invalid' }));
  });

  it('the stock counts every line of the product together', async () => {
    const { cheese } = await setUp();
    const result = await pay([{ productId: 1, quantity: 6 }, { productId: lineId(1, [cheese]), quantity: 5 }], 6000 + 5750);
    expect(result).toEqual(expect.objectContaining({ code: 'insufficient-stock', details: { products: [{ productId: '1', name: 'Burger', available: 10, requested: 11 }] } }));
  });

  it('removing a choice never breaks an order already waiting', async () => {
    const { cheese, groupId, setup } = await setUp();
    const held = await cashier('pos:hold-ticket', { lines: [{ productId: lineId(1, [cheese]), quantity: 1 }], tableNumber: '4' });
    expect(held.ok).toBe(true);
    const group = setup.groups[0];
    await admin('pos:options-save', { ...group, id: groupId, options: group.options.slice(1) });
    expect((await admin('pos:options-setup')).groups[0].options.map((option) => option.name)).toEqual(['Sans oignon', 'Bacon']);
    const [ticket] = await cashier('pos:held-tickets');
    expect(ticket.lines[0]).toEqual(expect.objectContaining({ productId: `1~${cheese}`, detail: 'Fromage', unitPriceCents: 1150 }));
    expect(await pay([{ productId: ticket.lines[0].productId, quantity: 1 }], 1150, { openedTable: '4' })).toEqual(expect.objectContaining({ ok: true }));
    expect(await cashier('pos:held-tickets')).toEqual([]);
  });
});

describe('set menus', () => {
  it('need every step, and sell the products chosen', async () => {
    const { menuId, burgerStep, cola, juice } = await setUp();
    expect(await pay([{ productId: menuId, quantity: 1 }], 1500)).toEqual(expect.objectContaining({ code: 'options-missing' }));
    expect(await pay([{ productId: lineId(menuId, [burgerStep, cola, juice]), quantity: 1 }], 1600)).toEqual(expect.objectContaining({ code: 'options-invalid' }));
    const { receipt } = await pay([{ productId: lineId(menuId, [burgerStep, juice]), quantity: 1 }], 1600);
    expect(receipt.lines[0]).toEqual(expect.objectContaining({ name: 'Menu midi', detail: 'Burger, Jus', unitPriceCents: 1600 }));
    expect([await stock(1), await stock(2), await stock(3)]).toEqual([9, 5, 0]);
    const orders = await all('SELECT items, department FROM kitchen_orders');
    expect(orders).toHaveLength(1);
    expect(orders[0].department).toBe('Grill');
    expect(JSON.parse(orders[0].items)).toEqual([expect.objectContaining({ name: 'Burger', quantity: 1, special_instructions: 'Menu midi' })]);
    expect(await row('SELECT cost_price, manage_stock FROM products WHERE id = ?', [menuId])).toEqual({ cost_price: 5.5, manage_stock: 0 });
  });

  it('a sold-out choice is shown sold out and refused', async () => {
    const { menuId, burgerStep, juice } = await setUp();
    await main.db.runQuery('UPDATE products SET stock = 0 WHERE id = 3');
    const menu = (await cashier('pos:catalog')).products.find((product) => product.id === String(menuId));
    expect(menu.optionGroups[1].options.map((option) => option.soldOut)).toEqual([false, true]);
    expect(await pay([{ productId: lineId(menuId, [burgerStep, juice]), quantity: 1 }], 1600)).toEqual(expect.objectContaining({ code: 'insufficient-stock' }));
  });

  it('a returned menu puts its products back, not the menu', async () => {
    const { menuId, burgerStep, cola } = await setUp();
    const { receipt } = await pay([{ productId: lineId(menuId, [burgerStep, cola]), quantity: 2 }], 3000);
    const sale = await cashier('pos:refund-sale', receipt.saleId);
    expect(sale.lines[0]).toEqual(expect.objectContaining({ name: 'Menu midi (Burger, Cola)', managesStock: true, restockByDefault: false }));
    const result = await cashier('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: sale.lines[0].itemId, quantity: 1, restock: true }], method: 'cash', reason: 'other', expectedTotalCents: 1500 });
    expect(result.ok).toBe(true);
    expect([await stock(1), await stock(2)]).toEqual([9, 4]);
  });

  it('are edited in place and can leave the till', async () => {
    const { menuId, setup } = await setUp();
    const menu = setup.menus[0];
    const saved = await admin('pos:menu-save', { ...menu, productId: menuId, priceCents: 1700, steps: [menu.steps[1]] });
    expect(saved).toEqual({ ok: true, productId: menuId });
    const after = (await admin('pos:options-setup')).menus;
    expect(after).toEqual([expect.objectContaining({ id: menuId, priceCents: 1700, steps: [expect.objectContaining({ name: 'Boisson', options: menu.steps[1].options })] })]);
    expect((await row('SELECT COUNT(*) AS n FROM option_groups')).n).toBe(2);
    await admin('pos:menu-on-sale', menuId, false);
    expect((await cashier('pos:catalog')).products.map((product) => product.name)).toEqual(['Burger', 'Cola', 'Jus']);
    await admin('pos:menu-on-sale', 1, false);
    expect((await cashier('pos:catalog')).products.map((product) => product.name)).toContain('Burger');
  });

  it('refuses an empty step, a menu inside a menu, and a screen that cannot ask', async () => {
    const { menuId } = await setUp();
    expect((await admin('pos:menu-save', { name: 'X', family: 'Menus', priceCents: 100, steps: [{ name: 'Plat', options: [] }] })).message).toMatch(/Choisissez au moins un produit/);
    expect((await admin('pos:menu-save', { name: 'X', family: 'Menus', priceCents: 100, steps: [{ name: 'Plat', options: [{ productId: menuId }] }] })).message).toMatch(/déjà un menu/);
    await expect(cashier('add-sale', { items: [{ id: menuId, quantity: 1, price: 15 }], total: 15, payment_method: 'cash' })).rejects.toThrow(/se vend avec un choix/);
  });

  it('belong to whoever manages the products', async () => {
    await expect(cashier('pos:options-setup')).rejects.toThrow(/Accès refusé/);
    await expect(cashier('pos:menu-save', {})).rejects.toThrow(/Accès refusé/);
    await expect(as('reader')('pos:takeaway-handover', 1, true)).rejects.toThrow(/Accès refusé/);
  });
});

describe('takeaway and delivery', () => {
  const contact = { type: 'delivery', name: 'Mariem', phone: '22 123 456', address: '4 rue de Carthage' };

  it('a phone order waits, is paid, prepared and handed over', async () => {
    const held = await cashier('pos:hold-ticket', { lines: [{ productId: 1, quantity: 1 }], order: contact });
    expect(await cashier('pos:takeaway-orders')).toEqual([expect.objectContaining({ ...contact, id: held.id, paid: false, state: 'unpaid', totalCents: 1000 })]);
    // Opened on the till it stays saved, and is updated in place.
    const opened = await cashier('pos:recall-ticket', held.id);
    expect(opened).toEqual(expect.objectContaining({ heldId: held.id, order: contact }));
    expect((await cashier('pos:hold-ticket', { lines: [{ productId: 1, quantity: 2 }], order: contact, openedHeld: held.id })).id).toBe(held.id);
    const { receipt } = await pay([{ productId: 1, quantity: 2 }], 2000, { order: contact, openedHeld: held.id });
    expect(receipt.order).toEqual(contact);
    expect(await all('SELECT id FROM held_orders')).toEqual([]);
    expect(await row('SELECT table_number, customer_name FROM kitchen_orders')).toEqual({ table_number: 'Livraison', customer_name: 'Mariem' });
    // Just ordered is not late: the stored UTC time is never read as local time.
    const ticket = [].concat(await as('admin')('get-kitchen-orders')).flat()[0];
    expect([ticket.elapsed, ticket.priority]).toEqual([0, 'normal']);
    const state = async () => (await cashier('pos:takeaway-orders')).map((order) => order.state);
    expect(await state()).toEqual(['preparing']);
    await main.db.runQuery("UPDATE kitchen_orders SET status = 'ready'");
    expect(await state()).toEqual(['ready']);
    await cashier('pos:takeaway-handover', receipt.saleId, true);
    expect(await state()).toEqual(['done']);
    expect((await row('SELECT status FROM kitchen_orders')).status).toBe('served');
    await cashier('pos:takeaway-handover', receipt.saleId, false);
    expect(await state()).toEqual(['ready']);
  });

  it('a refunded order leaves the list; an eat-in sale never enters it', async () => {
    await pay([{ productId: 2, quantity: 1 }], 300, { order: { type: 'dine_in', name: 'ignored' } });
    const { receipt } = await pay([{ productId: 2, quantity: 1 }], 300, { order: { type: 'takeaway' } });
    expect((await cashier('pos:takeaway-orders')).map((order) => order.id)).toEqual([receipt.saleId]);
    const sale = await cashier('pos:refund-sale', receipt.saleId);
    await cashier('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: sale.lines[0].itemId, quantity: 1, restock: true }], method: 'cash', reason: 'other', expectedTotalCents: 300 });
    expect(await cashier('pos:takeaway-orders')).toEqual([]);
    expect((await row('SELECT contact_name FROM sales ORDER BY id LIMIT 1')).contact_name).toBeNull();
  });
});
