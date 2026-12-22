/**
 * Sending an order to the kitchen before it is paid (pos-template/src/electron/sales/
 * kitchenTickets.cjs): only what is new goes, once, and payment sends nothing twice.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { lineId } = require(path.join(ELECTRON, 'sales', 'productOptions.cjs'));

const SENDER = { admin: 1, cashier: 2, reader: 3 };
let main;
const as = (who) => (channel, ...args) => main.invoke(channel, SENDER[who], ...args);
const admin = as('admin');
const cashier = as('cashier');
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);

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

const hold = (lines, extra = {}) => cashier('pos:hold-ticket', { lines, ...extra });
const send = (lines, extra = {}) => hold(lines, { send: true, ...extra });
/** The live kitchen tickets, as [department, place, status, 'quantity name', ...]. */
const tickets = async () => (await all("SELECT * FROM kitchen_orders WHERE status <> 'cancelled' ORDER BY id"))
  .map((ticket) => [ticket.table_number, ...JSON.parse(ticket.items).map((item) => `${item.quantity} ${item.name}`)]);
const burgers = (quantity, extra = {}) => ({ productId: 1, quantity, ...extra });

describe('send to the kitchen before payment', () => {
  it('sends a table order, then only what is added, and nothing at payment', async () => {
    expect(await send([burgers(2), { productId: 2, quantity: 1 }], { tableNumber: '4' })).toEqual(expect.objectContaining({ ok: true, sent: 2 }));
    expect(await tickets()).toEqual([['4', '2 Burger']]);
    expect((await cashier('pos:held-tickets'))[0]).toEqual(expect.objectContaining({ kitchen: 'preparing', toSend: 0 }));

    expect((await hold([burgers(3), { productId: 2, quantity: 1 }], { tableNumber: '4', openedTable: '4' })).toSend).toBe(1);
    expect(await tickets()).toHaveLength(1);
    expect((await cashier('pos:held-tickets'))[0].toSend).toBe(1);
    expect((await send([burgers(3), { productId: 2, quantity: 1 }], { tableNumber: '4', openedTable: '4' })).sent).toBe(1);
    expect((await send([burgers(3), { productId: 2, quantity: 1 }], { tableNumber: '4', openedTable: '4' })).sent).toBe(0);
    expect(await tickets()).toEqual([['4', '2 Burger'], ['4', '1 Burger']]);

    const paid = await pay([burgers(3), { productId: 2, quantity: 1 }], 3300, { tableNumber: '4', openedTable: '4' });
    expect(paid.ok).toBe(true);
    expect(await all('SELECT sale_id, held_order_id FROM kitchen_orders')).toEqual([1, 2].map(() => ({ sale_id: paid.receipt.saleId, held_order_id: null })));
    expect(await cashier('pos:held-tickets')).toEqual([]);
  });

  it('a dish added just before paying goes at payment', async () => {
    await send([burgers(1)], { tableNumber: '4' });
    await pay([burgers(2)], 2000, { tableNumber: '4', openedTable: '4' });
    expect((await tickets()).map((ticket) => ticket[1])).toEqual(['1 Burger', '1 Burger']);
  });

  it('a shop that takes payment first sees no change', async () => {
    await pay([burgers(2)], 2000);
    expect(await tickets()).toEqual([['Comptoir', '2 Burger']]);
  });

  it('a phone order is cooked before it is paid, and followed after', async () => {
    const order = { type: 'takeaway', name: 'Ali' };
    const { id } = await send([burgers(1)], { order });
    await main.quietly(() => admin('update-kitchen-order-status', 1, 'preparing'));
    await main.quietly(() => admin('update-kitchen-order-status', 1, 'ready'));
    expect((await cashier('pos:takeaway-orders')).find((row) => !row.paid)).toEqual(expect.objectContaining({ state: 'unpaid', kitchen: 'ready', toSend: 0 }));
    expect((await cashier('pos:recall-ticket', id)).lines).toEqual([expect.objectContaining({ quantity: 1, sent: 1 })]);
    const paid = await pay([burgers(1)], 1000, { openedHeld: id, order });
    expect(await tickets()).toEqual([['À emporter', '1 Burger']]);
    expect((await cashier('pos:takeaway-orders'))[0].state).toBe('ready');
    expect((await row('SELECT kitchen_status FROM sales WHERE id = ?', [paid.receipt.saleId])).kitchen_status).toBe('ready');
  });

  it('a counter order the kitchen has stays saved when it is recalled', async () => {
    const { id } = await send([burgers(1)]);
    expect((await cashier('pos:recall-ticket', id)).heldId).toBe(id);
    await pay([burgers(1)], 1000, { openedHeld: id });
    expect([await tickets(), await cashier('pos:held-tickets')]).toEqual([[['Comptoir', '1 Burger']], []]);
  });

  it('a dish taken off leaves the waiting ticket; one being cooked is named', async () => {
    await send([burgers(3)], { tableNumber: '4' });
    expect((await hold([burgers(1), { productId: 2, quantity: 1 }], { tableNumber: '4', openedTable: '4' })).cooking).toBeUndefined();
    expect(await tickets()).toEqual([['4', '1 Burger']]);
    await main.quietly(() => admin('update-kitchen-order-status', 1, 'preparing'));
    expect((await hold([{ productId: 2, quantity: 1 }], { tableNumber: '4', openedTable: '4' })).cooking).toEqual(['Burger']);
    // Emptied before anyone started: the kitchen forgets it.
    await send([burgers(1)], { tableNumber: '5' });
    await hold([], { openedTable: '5' });
    expect(await tickets()).toEqual([['4', '1 Burger']]);
  });

  it('a set menu sends each dish chosen, even the same one twice', async () => {
    const menu = await admin('pos:menu-save', { name: 'Duo', family: 'Menus', priceCents: 1800,
      steps: ['Premier', 'Second'].map((name) => ({ name, options: [{ productId: 1, priceCents: 0 }] })) });
    const steps = (await admin('pos:options-setup')).menus[0].steps;
    const line = { productId: lineId(menu.productId, steps.map((step) => step.options[0].id)), quantity: 1 };
    expect((await send([line, burgers(1)], { tableNumber: '4' })).sent).toBe(2);
    expect(await tickets()).toEqual([['4', '1 Burger', '1 Burger', '1 Burger']]);
    await hold([burgers(1)], { tableNumber: '4', openedTable: '4' });
    expect(await tickets()).toEqual([['4', '1 Burger']]);
  });

  it('a split bill sends nothing again, for either part', async () => {
    await send([burgers(3)], { tableNumber: '4' });
    await pay([burgers(1)], 1000, { tableNumber: '4', openedTable: '4', split: true });
    expect((await cashier('pos:held-tickets'))[0]).toEqual(expect.objectContaining({ toSend: 0, totalCents: 2000 }));
    const rest = await pay([burgers(2)], 2000, { tableNumber: '4', openedTable: '4' });
    expect(await tickets()).toEqual([['4', '3 Burger']]);
    expect((await row('SELECT sale_id FROM kitchen_orders')).sale_id).toBe(rest.receipt.saleId);
  });

  it('an order that changes table takes its tickets along', async () => {
    await send([burgers(1)], { tableNumber: '4' });
    await hold([burgers(1)], { tableNumber: '5', openedTable: '4' });
    expect([await tickets(), (await cashier('pos:held-tickets')).map((ticket) => [ticket.tableNumber, ticket.toSend])]).toEqual([[['5', '1 Burger']], [['5', 0]]]);
    await main.db.runQuery("INSERT INTO restaurant_tables (table_number, capacity, status) VALUES ('5', 4, 'occupied'), ('7', 4, 'available')");
    expect(await cashier('pos:table-order', { tableNumber: '5', action: 'move', value: '7' })).toEqual(expect.objectContaining({ ok: true }));
    expect(await tickets()).toEqual([['7', '1 Burger']]);
    // Joining another table's order: nothing is sent again.
    await send([burgers(2)], { tableNumber: '6' });
    await send([burgers(1)], { tableNumber: '6', openedTable: '7' });
    expect(await tickets()).toEqual([['6', '1 Burger'], ['6', '2 Burger']]);
  });

  it('tells the kitchen the note of a dish', async () => {
    const { id } = await send([burgers(1, { note: 'Sans sel' })]);
    expect(JSON.parse((await row('SELECT items FROM kitchen_orders')).items)[0].special_instructions).toBe('Sans sel');
    expect((await cashier('pos:recall-ticket', id)).lines[0].note).toBe('Sans sel');
  });
});
