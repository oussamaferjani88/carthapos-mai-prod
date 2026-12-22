/**
 * Promotions and coupons (pos-template/src/electron/sales/promotions.cjs, promotionRules.cjs):
 * what each kind takes off, when it runs, that an article never gets two, and that a return
 * gives back what was paid.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { promotionOffers, isRunning } = require(path.join(ELECTRON, 'sales', 'promotionRules.cjs'));

const NOW = new Date(2026, 5, 10, 18, 30); // a Wednesday
const line = (productId, quantity, cents, more = {}) => ({ productId, parentId: null, family: 'Café', quantity, unitPriceCents: cents, ownPriceCents: cents, vatRate: 0, priceType: 'ttc', ...more });
const promo = (id, kind, value, more = {}) => ({ id, name: `P${id}`, kind, value, buy: 0, free: 0, scope: 'all', targets: [], minCents: 0, days: [], ...more });
const cents = (lines, promotions, now = NOW) => { const { lines: offers, ticket } = promotionOffers(lines, promotions, now); return [...offers.map((offer) => offer?.cents || 0), ticket?.cents || 0]; };

describe('the rules', () => {
  it('are the same text in the main process and on the screen', () => {
    const body = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/\n(module\.exports =|export) \{[^}]*\};\s*$/, '');
    expect(body(path.join(ELECTRON, '..', 'lib', 'promotionRules.js'))).toBe(body(path.join(ELECTRON, 'sales', 'promotionRules.cjs')));
  });

  it('takes a percentage or an amount off the articles they name, sizes included', () => {
    const lines = [line(1, 2, 300), line(7, 1, 5000, { parentId: 5, family: 'Robes' }), line(3, 0.5, 2000, { unit: 'kg', family: 'Fromage' })];
    expect(cents(lines, [promo(1, 'percent', 20)])).toEqual([120, 1000, 200, 0]);
    expect(cents(lines, [promo(1, 'percent', 50, { scope: 'product', targets: ['5'] })])).toEqual([0, 2500, 0, 0]);
    expect(cents(lines, [promo(1, 'amount', 400, { scope: 'family', targets: ['Café', 'Fromage'] })])).toEqual([600, 0, 200, 0]);
    // VAT on top of the price: the customer pays 119, half of it is 60.
    expect(cents([line(1, 1, 100, { vatRate: 19, priceType: 'ht' })], [promo(1, 'percent', 50)])).toEqual([60, 0]);
  });

  it('gives the cheapest of three for free, the second at half price, three for 10', () => {
    const lines = [line(1, 2, 300), line(2, 1, 500), line(3, 4, 200)];
    // 500 300 300 | 200 200 200 | 200: 300 off the first three, 200 off the next.
    expect(cents(lines, [promo(1, 'bundle', 100, { buy: 3, free: 1 })])).toEqual([300, 0, 200, 0]);
    expect(cents([line(1, 3, 300)], [promo(1, 'bundle', 50, { buy: 2, free: 1 })])).toEqual([150, 0]);
    expect(cents([line(1, 2, 500), line(2, 2, 400)], [promo(1, 'lot', 1000, { buy: 3 })])).toEqual([286, 114, 0]);
    // A lot dearer than its articles changes nothing; a weight never makes a lot.
    expect(cents([line(1, 3, 300)], [promo(1, 'lot', 1000, { buy: 3 })])).toEqual([0, 0]);
    expect(cents([line(1, 3, 900, { unit: 'kg' })], [promo(1, 'bundle', 100, { buy: 3, free: 1 })])).toEqual([0, 0]);
    // Supplements stay paid.
    expect(cents([line(1, 2, 450, { ownPriceCents: 300 })], [promo(1, 'bundle', 100, { buy: 2, free: 1 })])).toEqual([300, 0]);
  });

  it('never two on one article: the better one, and one on the ticket on top', () => {
    const both = [promo(1, 'percent', 10), promo(2, 'percent', 50, { scope: 'product', targets: ['1'] })];
    expect(cents([line(1, 1, 1000), line(2, 1, 1000)], both)).toEqual([500, 100, 0]);
    // Three for two (300) beats 10 % on the three (90), not 50 % (450).
    const bundle = promo(3, 'bundle', 100, { buy: 3, free: 1 });
    expect(cents([line(1, 3, 300)], [promo(1, 'percent', 10), bundle])).toEqual([300, 0]);
    expect(cents([line(1, 3, 300)], [promo(1, 'percent', 50), bundle])).toEqual([450, 0]);
    // The ticket's own offer looks at what is left after them.
    const ticket = promo(4, 'ticket_amount', 500, { minCents: 1500 });
    expect(cents([line(1, 1, 1000), line(2, 1, 1000)], [...both, ticket])).toEqual([500, 100, 0]);
    expect(cents([line(1, 1, 1000), line(2, 1, 1000)], [ticket, promo(5, 'ticket_percent', 10)])).toEqual([0, 0, 500]);
  });

  it('runs on its days, dates and hours, past midnight included', () => {
    expect(isRunning({ days: [3] }, NOW)).toBe(true);
    expect(isRunning({ days: [1, 2] }, NOW)).toBe(false);
    expect([isRunning({ startsOn: '2026-06-10', endsOn: '2026-06-10' }, NOW), isRunning({ startsOn: '2026-06-11' }, NOW), isRunning({ endsOn: '2026-06-09' }, NOW)]).toEqual([true, false, false]);
    expect([isRunning({ fromTime: '17:00', toTime: '19:00' }, NOW), isRunning({ fromTime: '17:00', toTime: '18:30' }, NOW), isRunning({ fromTime: '19:00' }, NOW)]).toEqual([true, false, false]);
    const night = { fromTime: '22:00', toTime: '02:00', days: [3], endsOn: '2026-06-10' };
    expect([isRunning(night, NOW), isRunning(night, new Date(2026, 5, 10, 23)), isRunning(night, new Date(2026, 5, 11, 1)), isRunning(night, new Date(2026, 5, 11, 23)), isRunning(night, new Date(2026, 5, 10, 1))]).toEqual([false, true, true, false, false]);
  });
});

describe('at the till', () => {
  const SENDER = { admin: 1, cashier: 2 };
  let main;
  const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
  const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
  const all = (sql, params) => main.db.getData(sql, params);
  const save = (values) => admin('pos:promotion-save', { name: 'Offre', kind: 'percent', value: 10, scope: 'all', ...values });
  const pay = (lines, expectedTotalCents, more = {}) => cashier('pos:checkout', { lines: lines.map(([productId, quantity]) => ({ productId, quantity })), method: 'cash', expectedTotalCents, ...more });
  const start = async (options) => {
    activeSessions.clear();
    activeSessions.now = () => Date.now();
    main = await createTemplateMain();
    await registerTemplateApp(main, options);
    const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
    for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
    await main.db.runQuery(`INSERT INTO vat_rates (id, name, rate, is_active) VALUES (90, 'Dix-neuf', 19, 1)`);
    await main.db.runQuery(`INSERT INTO products (id, name, price, family, category, stock, vat_rate_id, price_type) VALUES
      (1, 'Espresso', 3, 'Cafés', 'Cafés', 100, 90, 'ttc'), (2, 'Robe', 119, 'Mode', 'Mode', 10, 90, 'ttc'), (3, 'Sac', 20, 'Mode', 'Mode', 10, NULL, 'ttc')`);
    await cashier('caisse:open-shift', { opening_float: 100 });
  };
  beforeEach(() => start());
  afterEach(async () => { await main.close(); });

  it('sells with the offer, writes what the line lost, and returns what was paid', async () => {
    await save({ name: 'Soldes', value: 50, scope: 'family', targets: ['Mode'] });
    const { receipt } = await pay([[2, 1], [1, 2]], 5950 + 600);
    expect(receipt).toMatchObject({ grossCents: 12500, discountCents: 5950, offerCents: 5950, totalCents: 6550, taxCents: 950 + 96 });
    expect(receipt.lines[0].offer).toEqual({ name: 'Soldes', cents: 5950 });
    expect(await all('SELECT product_id, promo_amount, promo_name, vat_amount FROM sale_items ORDER BY id')).toEqual([
      { product_id: 2, promo_amount: 59.5, promo_name: 'Soldes', vat_amount: 9.5 }, { product_id: 1, promo_amount: 0, promo_name: null, vat_amount: 0.96 }]);
    expect((await admin('pos:promotions'))[0]).toMatchObject({ uses: 1, givenCents: 5950, running: true });

    const sale = await cashier('pos:refund-sale', receipt.saleId).catch(() => admin('pos:refund-sale', receipt.saleId));
    expect(sale.lines.map((one) => one.paidCents)).toEqual([5950, 600]);
    await admin('caisse:open-shift', { opening_float: 100 });
    const back = await admin('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: sale.lines[0].itemId, quantity: 1, restock: true }], method: 'cash', reason: 'other', expectedTotalCents: 5950 });
    expect(back.receipt).toMatchObject({ totalCents: 5950, taxCents: 950, discountCents: 0 });
    // Net of the return, the reports count nothing for the dress and all the coffees.
    const { data } = await admin('report:top-products', { period: 'today' });
    expect(data.map((row) => [row.name, row.totalRevenue])).toEqual([['Espresso', 6], ['Robe', 0]]);
  });

  it('a return of a price without VAT, on offer, gives back the money paid', async () => {
    await main.db.runQuery("UPDATE products SET price = 100, price_type = 'ht' WHERE id = 2");
    await save({ value: 25, scope: 'product', targets: ['2'] });
    const { receipt } = await pay([[2, 1], [3, 1]], 8925 + 2000);
    expect((await admin('pos:refund-sale', receipt.saleId)).lines.map((one) => one.paidCents)).toEqual([8925, 2000]);
  });

  it('refuses a total that forgets the offer, and says the right one', async () => {
    await save({ value: 50 });
    expect(await pay([[1, 2]], 600)).toMatchObject({ ok: false, code: 'total-mismatch', details: { totalCents: 300 } });
    expect((await cashier('pos:catalog')).promotions).toHaveLength(1);
  });

  it('the discount of the cashier and the offer of the ticket come on what is left', async () => {
    await save({ value: 50, scope: 'product', targets: ['1'] });
    await save({ kind: 'ticket_amount', value: 300, minCents: 2000 });
    // 6 + 20 = 26, coffees -3 = 23, ticket -3 = 20, 10 % = 18
    const { receipt } = await pay([[1, 2], [3, 1]], 1800, { discount: { type: 'percent', value: 10 } });
    expect(receipt).toMatchObject({ grossCents: 2600, offerCents: 600, discountCents: 800, ticketOffer: { cents: 300 } });
  });

  it('a coupon works when its code is typed, as many times as the owner said', async () => {
    const { id } = await save({ name: 'Bienvenue', code: ' ete20 ', maxUses: 1, value: 20 });
    expect((await cashier('pos:catalog')).promotions).toEqual([]);
    expect((await cashier('pos:coupon', 'Ete20')).promotion).toMatchObject({ id, code: 'ETE20' });
    expect(await cashier('pos:coupon', 'rien')).toMatchObject({ ok: false, code: 'no-coupon' });
    expect(await pay([[1, 1]], 300)).toMatchObject({ ok: true });
    expect(await pay([[1, 1]], 240, { coupon: 'ETE20' })).toMatchObject({ ok: true });
    expect(await pay([[1, 1]], 240, { coupon: 'ETE20' })).toMatchObject({ ok: false, code: 'coupon-used' });
    expect(await save({ name: 'Autre', code: 'ETE20' })).toMatchObject({ ok: false, code: 'code-taken' });
    await save({ code: 'VIEUX', endsOn: '2020-01-01' });
    expect(await cashier('pos:coupon', 'vieux')).toMatchObject({ ok: false, code: 'coupon-over' });
  });

  it('a table keeps its offer when it is saved and split', async () => {
    await save({ kind: 'bundle', value: 100, buy: 2, free: 1, scope: 'product', targets: ['1'] });
    await cashier('pos:hold-ticket', { lines: [{ productId: 1, quantity: 4 }], tableNumber: 'T9' });
    expect((await cashier('pos:held-tickets'))[0].totalCents).toBe(600);
    expect(await pay([[1, 2]], 300, { openedTable: 'T9', split: true })).toMatchObject({ ok: true });
    expect((await cashier('pos:held-tickets'))[0].totalCents).toBe(300);
  });

  it('checks what the owner writes, follows a renamed family, and is closed to a cashier', async () => {
    const refused = async (values) => (await save(values)).code;
    expect([await refused({ name: ' ' }), await refused({ value: 101 }), await refused({ scope: 'family' }), await refused({ kind: 'bundle', buy: 2, free: 2, value: 100 }), await refused({ startsOn: '2026-02-02', endsOn: '2026-02-01' }), await refused({ kind: 'x' })])
      .toEqual(['no-name', 'invalid-value', 'no-target', 'invalid-count', 'invalid-date', 'invalid-kind']);
    await save({ scope: 'family', targets: ['Mode', 'Cafés'] });
    await admin('update-product-family', 'Mode', 'Vêtements');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await admin('pos:promotions'))[0].targets).toEqual(['Vêtements', 'Cafés']);
    await expect(cashier('pos:promotion-save', { name: 'X', kind: 'percent', value: 90 })).rejects.toThrow(/Accès refusé/);
  });

  it('nothing of it without the module', async () => {
    await save({ value: 50 });
    await main.close();
    await start({ licensedModules: ['pos-core'] });
    await main.db.runQuery("INSERT INTO promotions (name, kind, value) VALUES ('Vieille', 'percent', 50)");
    expect(await pay([[1, 1]], 300)).toMatchObject({ ok: true });
    expect((await cashier('pos:catalog')).promotions).toEqual([]);
    await expect(admin('pos:promotions')).rejects.toThrow(/Module non inclus/);
  });
});
