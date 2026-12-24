/**
 * What one section tells the others, through the app's guarded IPC on the template's real
 * schema: the reports' days, the profit, the tables a reservation holds, the client's file.
 */
const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');
const { execFileSync } = require('child_process');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { freeStoredReservations } = require(path.join(ELECTRON, 'sales', 'reservations.cjs'));
const DATES = path.join(ELECTRON, 'reports', 'dateRange.cjs');

describe('the days of a report', () => {
  /** In another process: the time zone is fixed when Node starts. `at` is the shop's clock. */
  const ranges = (zone, at) => JSON.parse(execFileSync(process.execPath, ['-e', `
    const { dateRange, previousRange } = require(${JSON.stringify(DATES)});
    const now = new Date(${at.join(',')});
    const out = {};
    for (const period of ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'last_year']) { const r = dateRange(period, null, null, now); out[period] = r.start + ' ' + r.end; }
    const custom = dateRange('custom', '2026-03-05', '2026-03-09', now); out.custom = custom.start + ' ' + custom.end;
    const before = previousRange(custom); out.before = before.start + ' ' + before.end;
    process.stdout.write(JSON.stringify(out));`], { env: { ...process.env, TZ: zone } }).toString());

  it.each(['Africa/Tunis', 'UTC', 'America/New_York', 'Asia/Tokyo'])('are the shop\'s own in %s, just after midnight and just before', (zone) => {
    for (const time of [[0, 10], [23, 50]]) {
      expect(ranges(zone, [2026, 11, 23, ...time])).toEqual({ // a Wednesday
        today: '2026-12-23 2026-12-23', yesterday: '2026-12-22 2026-12-22',
        this_week: '2026-12-21 2026-12-23', last_week: '2026-12-14 2026-12-20',
        this_month: '2026-12-01 2026-12-23', last_month: '2026-11-01 2026-11-30',
        this_year: '2026-01-01 2026-12-23', last_year: '2025-01-01 2025-12-31',
        custom: '2026-03-05 2026-03-09', before: '2026-02-28 2026-03-04',
      });
    }
  });

  it('on a Sunday the week is still the one that began on Monday', () => {
    expect(ranges('Africa/Tunis', [2026, 11, 27, 12, 0])).toMatchObject({ this_week: '2026-12-21 2026-12-27', last_week: '2026-12-14 2026-12-20' });
  });
});

describe('between the sections', () => {
  const SENDER = { admin: 1, host: 2 };
  let main;
  const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
  const host = (channel, ...args) => main.invoke(channel, SENDER.host, ...args);
  const pay = async (productId, quantity, expectedTotalCents, extra = {}) => {
    const answer = await admin('pos:checkout', { lines: [{ productId: String(productId), quantity }], method: 'cash', expectedTotalCents, ...extra });
    expect(answer).toMatchObject({ ok: true });
    return answer.receipt;
  };
  const profit = async () => (await admin('dashboard:kpis')).profitCents;
  const oldProfit = async (day) => (await admin('database:query', 'dashboard.todayProfit', [day]))[0];
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const statuses = async () => (await admin('get-tables')).map((table) => table.status);
  const book = (more = {}) => admin('add-reservation', { table_id: 1, customer_id: 1, customer_name: 'x', guests: 3, reservation_date: today(), reservation_time: '20:00', ...more });

  beforeEach(async () => {
    activeSessions.clear();
    activeSessions.now = () => Date.now();
    main = await createTemplateMain();
    await registerTemplateApp(main);
    const ids = {
      admin: await main.createUser({ username: 'boss', role: 'admin' }),
      host: await main.createUser({ username: 'lina', role: 'cashier', modules: [moduleRow('tables', { create: 1, update: 1 })] }),
    };
    for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
    await main.db.runQuery("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (1, 'TVA 19', 19, 1)");
    await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, stock, vat_rate_id, price_type, manage_stock) VALUES
      (1, 'Pizza', 10, 4, 'Plats', 50, NULL, 'ttc', 1), (2, 'Livre', 11.9, 6, 'Livres', 50, 1, 'ttc', 1), (3, 'Sans prix d''achat', 5, 0, 'Plats', 50, NULL, 'ttc', 1)`);
    await main.db.runQuery("INSERT INTO customers (id, name, phone) VALUES (1, 'Salma Béji', '22 123 456')");
    await main.db.runQuery("INSERT INTO restaurant_tables (id, table_number, capacity) VALUES (1, 'T1', 4), (2, 'T2', 2)");
    await admin('caisse:open-shift', { opening_float: 100 });
  });
  afterEach(async () => { activeSessions.clear(); await main.close(); });

  it('« Aujourd\'hui » and « Hier » in Rapports do not share a sale, and agree with the dashboard', async () => {
    const old = await pay(1, 1, 1000);
    await main.db.runQuery("UPDATE sales SET created_at = datetime(created_at, '-1 day') WHERE id = ?", [old.saleId]);
    await pay(1, 2, 2000);
    const revenue = async (period) => (await admin('report:dashboard', { period })).current.totalRevenue;
    expect([await revenue('today'), await revenue('yesterday'), (await admin('dashboard:kpis')).revenueCents]).toEqual([20, 10, 2000]);
    expect((await admin('report:dashboard', { period: 'today' })).previous.totalRevenue).toBe(10);
  });

  it('the profit is what is left once the VAT, the promotions, the discounts and the goods are paid', async () => {
    await pay(1, 2, 2000);
    expect(await profit()).toBe(1200);
    await pay(2, 1, 1190); // 11.90 with 1.90 of VAT, bought 6
    expect(await profit()).toBe(1600);
    await pay(1, 1, 500, { discount: { type: 'percent', value: 50 } });
    expect(await profit()).toBe(1700);
    await admin('pos:promotion-save', { name: 'Moitié', kind: 'percent', value: 50, scope: 'product', targets: [1], active: true });
    const receipt = await pay(1, 2, 1000);
    expect(await profit()).toBe(1900);
    expect((await admin('dashboard:intraday')).reduce((sum, point) => sum + point.profitCents, 0)).toBe(1900);
    expect(await oldProfit(today())).toEqual({ cents: 1900, uncosted: 0 });
    // Given back: nothing earned on it.
    const { lines } = await admin('pos:refund-sale', receipt.saleId);
    expect(await admin('pos:refund', { saleId: receipt.saleId, lines: [{ itemId: lines[0].itemId, quantity: 2 }], method: 'cash', reason: 'defective', expectedTotalCents: 1000 })).toMatchObject({ ok: true });
    expect(await profit()).toBe(1700);
  });

  it('no profit is told with an unknown cost; a service has none to know', async () => {
    const { id } = await admin('add-service', { name: 'Coupe', price: 35, duration: 45 });
    const { product_id: productId } = await main.db.getRow('SELECT product_id FROM services WHERE id = ?', [id]);
    const { totalCents, taxCents } = await pay(productId, 1, 3500);
    expect(await profit()).toBe(totalCents - taxCents);
    await pay(3, 1, 500);
    expect(await profit()).toBeNull();
  });

  it('a table is reserved for today\'s booking only, and free again once it is moved, cancelled or deleted', async () => {
    const { id } = await book();
    expect(await statuses()).toEqual(['reserved', 'available']);
    await admin('update-reservation', id, { table_id: 2 });
    expect(await statuses()).toEqual(['available', 'reserved']);
    await admin('update-reservation', id, { reservation_date: '2099-01-01' });
    expect(await statuses()).toEqual(['available', 'available']);
    await admin('update-reservation', id, { reservation_date: today() });
    await admin('update-reservation', id, { status: 'cancelled' });
    expect(await statuses()).toEqual(['available', 'available']);
    await admin('delete-reservation', (await book()).id);
    expect(await statuses()).toEqual(['available', 'available']);
    // An order on it, or a table out of service, stays what it is.
    await book();
    await admin('update-table-status', 1, 'occupied');
    expect(await statuses()).toEqual(['occupied', 'available']);
  });

  it('the client who booked orders at their table: they have arrived, and paying frees it', async () => {
    await book();
    const lines = [{ productId: '1', quantity: 1 }];
    await admin('pos:hold-ticket', { tableNumber: 'T1', lines }); // somebody else
    expect((await admin('get-reservations'))[0].status).toBe('confirmed');
    await pay(1, 1, 1000, { tableNumber: 'T1' });
    await pay(1, 1, 1000, { tableNumber: 'T1', customerId: 1 });
    expect((await admin('get-reservations'))[0].status).toBe('seated');
    expect(await statuses()).toEqual(['available', 'available']);
    await admin('delete-reservation', 1);
    await book();
    await admin('pos:hold-ticket', { tableNumber: 'T1', lines, customerId: 1 });
    expect((await admin('get-reservations'))[0].status).toBe('seated');
    expect(await statuses()).toEqual(['occupied', 'available']);
  });

  it('a table an older version left « reserved » is freed', async () => {
    await main.db.runQuery("UPDATE restaurant_tables SET status = 'reserved'");
    await freeStoredReservations(main.db);
    expect(await main.db.getData('SELECT DISTINCT status FROM restaurant_tables', [])).toEqual([{ status: 'available' }]);
  });

  it('a reservation is in the client\'s file, under their name of today', async () => {
    const { id } = await book();
    await main.db.runQuery("UPDATE customers SET name = 'Salma B.' WHERE id = 1");
    expect((await admin('get-reservations'))[0]).toMatchObject({ id, customer_id: 1, customer_name: 'Salma B.', customer_phone: '22 123 456', table_number: 'T1' });
    const [day, month, year] = [today().slice(8), today().slice(5, 7), today().slice(0, 4)];
    expect(await admin('get-customer-activity', 1)).toEqual([expect.objectContaining({ type: 'reservation', service_name: `Le ${day}/${month}/${year} à 20:00, 3 pers., table T1`, payment_method: null })]);
    await expect(book({ customer_id: 99 })).rejects.toThrow("n'existe plus");
    // The client goes; the booking keeps who it is for.
    await admin('delete-customer', 1);
    expect((await admin('get-reservations'))[0]).toMatchObject({ customer_id: null, customer_name: 'Salma Béji' });
  });

  it('whoever takes the bookings can find and add a client, and one without a file still works', async () => {
    const { id } = await host('add-customer', { name: 'Nour', phone: '55 000 111' });
    expect((await host('pos:sale-customers', 'nour'))[0]).toMatchObject({ id });
    await host('add-reservation', { customer_name: 'Passage', reservation_date: today(), reservation_time: '12:00' });
    expect((await admin('get-reservations'))[0]).toMatchObject({ customer_id: null, customer_name: 'Passage', table_id: null });
    await expect(host('add-reservation', { customer_name: ' ', reservation_date: today(), reservation_time: '12:00' })).rejects.toThrow('nom du client');
  });
});
