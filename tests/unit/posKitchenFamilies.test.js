/**
 * What goes to the kitchen, family by family (pos-template/src/electron/sales/kitchenFamilies.cjs):
 * a family nobody spoke about is named to the owner and the cashier, an answer marks its
 * products and those imported later, and a shop without the kitchen hears nothing of it.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ALL_LICENCE_MODULES, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

const SENDER = { admin: 1, cashier: 2 };
let main;
const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
const all = (sql, params) => main.db.getData(sql, params);
const families = async () => Object.fromEntries((await admin('pos:kitchen-families')).map((family) => [family.name, [family.inKitchen, family.products, family.cooked]]));
const unsaid = async () => (await cashier('pos:catalog')).products.filter((product) => product.kitchenUnsaid).map((product) => product.name);

async function start(options) {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main, options);
  const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, family, category, stock, requires_kitchen, preparation_department) VALUES
    (1, 'Margherita', 10, 'Pizzas', 'Pizzas', 9, 0, NULL), (2, 'Reine', 12, 'Pizzas', 'Pizzas', 9, 0, NULL),
    (3, 'Cola', 3, 'Boissons', 'Boissons', 9, 0, NULL), (4, 'Burger', 9, 'Grillades', 'Grillades', 9, 1, 'Grill'), (5, 'Frites', 4, 'Grillades', 'Grillades', 9, 0, NULL)`);
}
beforeEach(() => start());
afterEach(async () => { await main.close?.(); });

describe('what goes to the kitchen', () => {
  it('names the families nobody spoke about, until they are answered', async () => {
    expect(await families()).toEqual({ Boissons: [0, 1, null], Grillades: [1, 2, true], Pizzas: [0, 2, null] });
    expect(await unsaid()).toEqual(['Cola', 'Margherita', 'Reine']);
    await admin('pos:kitchen-families-save', [{ name: 'Pizzas', cooked: true, department: 'Pizza' }, { name: 'Boissons', cooked: false }]);
    expect(await families()).toEqual({ Boissons: [0, 1, false], Grillades: [1, 2, true], Pizzas: [2, 2, true] });
    expect(await unsaid()).toEqual([]);
    expect(await all('SELECT id, requires_kitchen AS cooked, preparation_department AS place FROM products ORDER BY id')).toEqual([
      { id: 1, cooked: 1, place: 'Pizza' }, { id: 2, cooked: 1, place: 'Pizza' }, { id: 3, cooked: 0, place: null }, { id: 4, cooked: 1, place: 'Grill' }, { id: 5, cooked: 0, place: null }]);
  });

  it('an answered dish reaches the kitchen when it is sold', async () => {
    await admin('pos:kitchen-families-save', [{ name: 'Pizzas', cooked: true }]);
    await cashier('caisse:open-shift', { opening_float: 0 });
    expect(await cashier('pos:checkout', { lines: [{ productId: 1, quantity: 1 }], method: 'card', expectedTotalCents: 1000 })).toMatchObject({ ok: true });
    expect((await all('SELECT items FROM kitchen_orders')).map((ticket) => JSON.parse(ticket.items)[0].name)).toEqual(['Margherita']);
  });

  it('keeps each product\'s own place when only « Oui » is touched', async () => {
    await admin('pos:kitchen-families-save', [{ name: 'Grillades', cooked: true }]);
    expect(await all('SELECT requires_kitchen AS cooked, preparation_department AS place FROM products WHERE id IN (4, 5) ORDER BY id')).toEqual([{ cooked: 1, place: 'Grill' }, { cooked: 1, place: null }]);
  });

  it('a list imported later does as its family, or as its own column says', async () => {
    await admin('pos:kitchen-families-save', [{ name: 'Pizzas', cooked: true, department: 'Pizza' }]);
    const rows = [{ line: 2, name: 'Calzone', family: 'pizzas', priceCents: 1300 }, { line: 3, name: 'Sauce', family: 'Pizzas', priceCents: 100, kitchen: 'Non' }, { line: 4, name: 'Soupe', family: 'Entrées', priceCents: 500, kitchen: 'oui' }];
    expect(await admin('pos:catalogue-import', { rows })).toMatchObject({ created: 3 });
    expect(await all('SELECT name, requires_kitchen AS cooked, preparation_department AS place FROM products WHERE id > 5 ORDER BY id')).toEqual([
      { name: 'Calzone', cooked: 1, place: 'Pizza' }, { name: 'Sauce', cooked: 0, place: null }, { name: 'Soupe', cooked: 1, place: null }]);
  });

  it('a renamed family keeps its answer; a set menu is not asked about', async () => {
    await admin('pos:kitchen-families-save', [{ name: 'Boissons', cooked: false }]);
    await admin('update-product-family', 'Boissons', 'À boire');
    await admin('pos:menu-save', { name: 'Menu midi', family: 'Menus', priceCents: 1500, steps: [{ name: 'Plat', options: [{ productId: 4, priceCents: 0 }] }] });
    expect(await families()).toEqual({ 'À boire': [0, 1, false], Grillades: [1, 2, true], Pizzas: [0, 2, null] });
  });

  it('is for who may change products, in a shop that has the kitchen', async () => {
    await expect(cashier('pos:kitchen-families-save', [])).rejects.toThrow(/inventory/);
    await main.close();
    await start({ licensedModules: ALL_LICENCE_MODULES.filter((id) => id !== 'kitchen') });
    await expect(admin('pos:kitchen-families')).rejects.toThrow(/Module non inclus/);
    expect(await unsaid()).toEqual([]);
    await admin('pos:catalogue-import', { rows: [{ line: 2, name: 'Tarte', family: 'Grillades', priceCents: 500, kitchen: 'oui' }] });
    expect(await all("SELECT requires_kitchen FROM products WHERE name = 'Tarte'")).toEqual([{ requires_kitchen: 0 }]);
  });
});
