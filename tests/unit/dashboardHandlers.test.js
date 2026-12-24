/**
 * The designed Dashboard's read-only IPC handlers
 * (pos-template/src/electron/handlers/ipc-dashboard-handlers.cjs) on a real
 * in-memory SQLite database with the template's columns, and the money conversion
 * at the database boundary (pos-template/src/electron/money.cjs).
 *
 * Fixed clock: Wednesday 21 October 2026, 15:00 local time. Stored timestamps are
 * UTC (CURRENT_TIMESTAMP), written here from local times with datetime(?, 'utc').
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const TEMPLATE = path.join(__dirname, '..', '..', 'pos-template');
const sqlite3 = require(path.join(TEMPLATE, 'node_modules', 'sqlite3'));
const {
  registerDashboardHandlers, createDashboardQueries, canReadDashboard, paymentKind, CHANNELS
} = require(path.join(TEMPLATE, 'src', 'electron', 'handlers', 'ipc-dashboard-handlers.cjs'));
const { activeSessions } = require(path.join(TEMPLATE, 'src', 'electron', 'handlers', 'ipc-session-store.cjs'));
const { centsFromDb, centsSql } = require(path.join(TEMPLATE, 'src', 'electron', 'money.cjs'));

const NOW = () => new Date(2026, 9, 21, 15, 0, 0);

const SCHEMA = [
  `CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT, is_active BOOLEAN DEFAULT 1)`,
  `CREATE TABLE user_modules (id INTEGER PRIMARY KEY, user_id INTEGER, module_name TEXT, can_read BOOLEAN DEFAULT 1,
     can_create BOOLEAN DEFAULT 0, can_update BOOLEAN DEFAULT 0, can_delete BOOLEAN DEFAULT 0)`,
  `CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price DECIMAL(10,2), cost_price DECIMAL(10,2) DEFAULT 0,
     stock INTEGER DEFAULT 0, min_stock INTEGER DEFAULT 0,
     manage_stock INTEGER DEFAULT 1, on_sale INTEGER DEFAULT 1, parent_id INTEGER DEFAULT NULL, is_service INTEGER DEFAULT 0)`,
  `CREATE TABLE sales (id INTEGER PRIMARY KEY, total DECIMAL(10,2), tax DECIMAL(10,2) DEFAULT 0, payment_method TEXT DEFAULT 'cash', customer_id INTEGER,
     user_id INTEGER, status TEXT DEFAULT 'paid', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE sale_items (id INTEGER PRIMARY KEY, sale_id INTEGER, product_id INTEGER, quantity INTEGER, price DECIMAL(10,2), promo_amount DECIMAL(10,2) DEFAULT 0)`,
  `CREATE TABLE restaurant_tables (id INTEGER PRIMARY KEY, status TEXT DEFAULT 'available')`,
  `CREATE TABLE shifts (id INTEGER PRIMARY KEY, user_id INTEGER, opening_float DECIMAL(10,2) DEFAULT 0, status TEXT DEFAULT 'open',
     opened_at DATETIME DEFAULT CURRENT_TIMESTAMP, cash_sales DECIMAL(10,2) DEFAULT 0, card_sales DECIMAL(10,2) DEFAULT 0)`
];

/** ElectronDatabaseManager's getData / getRow over an in-memory database. */
function openDb() {
  const raw = new sqlite3.Database(':memory:');
  const run = (sql, params = []) => new Promise((resolve, reject) => raw.run(sql, params, function done(error) {
    if (error) reject(error); else resolve(this.lastID);
  }));
  return {
    raw,
    run,
    getData: (sql, params = []) => new Promise((resolve, reject) => raw.all(sql, params, (e, rows) => (e ? reject(e) : resolve(rows)))),
    getRow: (sql, params = []) => new Promise((resolve, reject) => raw.get(sql, params, (e, row) => (e ? reject(e) : resolve(row)))),
    close: () => new Promise((resolve) => raw.close(resolve))
  };
}

let db;
beforeEach(async () => {
  db = openDb();
  for (const statement of SCHEMA) await db.run(statement);
});
afterEach(async () => {
  activeSessions.clear();
  await db.close();
});

/** A sale at a local date-time, with its lines [{ product, quantity, price }]. */
async function sale(local, total, { status = 'paid', payment = 'cash', customer = null, lines = [] } = {}) {
  const id = await db.run(
    `INSERT INTO sales (total, payment_method, customer_id, user_id, status, created_at) VALUES (?, ?, ?, 1, ?, datetime(?, 'utc'))`,
    [total, payment, customer, status, local]
  );
  for (const line of lines) {
    await db.run('INSERT INTO sale_items (sale_id, product_id, quantity, price) VALUES (?, ?, ?, ?)', [id, line.product, line.quantity, line.price]);
  }
  return id;
}

describe('money at the database boundary', () => {
  it.each([
    [1.1, 110], [0.1 + 0.2, 30], [12.5, 1250], ['7,20', 720], ['3.333', 333], [0, 0], [null, 0], [undefined, 0], ['', 0], ['abc', 0], [-4.05, -405]
  ])('centsFromDb(%p) = %p', (value, cents) => {
    expect(centsFromDb(value)).toBe(cents);
  });

  it('sums per-row cents exactly in SQL', async () => {
    for (let i = 0; i < 10; i++) await db.run('INSERT INTO products (name, price) VALUES (?, ?)', [`p${i}`, 0.1]);
    const row = await db.getRow(`SELECT SUM(${centsSql('price')}) AS cents, typeof(SUM(${centsSql('price')})) AS kind FROM products`);
    expect(row.cents).toBe(100);
    expect(row.kind).toBe('integer'); // integer cents, never a floating-point total
  });

  it('maps the template payment methods to the widgets’ kinds', () => {
    expect(['cash', 'card', 'carte', 'mobile', 'voucher', null].map(paymentKind)).toEqual(['cash', 'card', 'card', 'other', 'other', 'other']);
  });
});

describe('permission: Lecture on dashboard', () => {
  async function user(id, role, { active = 1, modules = [] } = {}) {
    await db.run('INSERT INTO users (id, username, role, is_active) VALUES (?, ?, ?, ?)', [id, `u${id}`, role, active]);
    for (const [name, read] of modules) await db.run('INSERT INTO user_modules (user_id, module_name, can_read) VALUES (?, ?, ?)', [id, name, read]);
  }

  it.each([
    ['superadmin', {}, true],
    ['admin', {}, true],
    ['manager', {}, true], // no rows: role default (everything but user-management)
    ['cashier', {}, false], // no rows: role default (sales, tables, kitchen)
    ['server', {}, false],
    ['cashier', { modules: [['dashboard', 1]] }, true],
    ['cashier', { modules: [['dashboard', 0], ['sales', 1]] }, false],
    ['manager', { modules: [['sales', 1]] }, false], // configured: strict, no dashboard row
    ['admin', { active: 0 }, false]
  ])('%s %j -> %p', async (role, options, allowed) => {
    await user(7, role, options);
    expect(await canReadDashboard(db, 7)).toBe(allowed);
  });

  it('every channel refuses without a session, and without the permission', async () => {
    const handlers = {};
    registerDashboardHandlers({ handle: (channel, fn) => { handlers[channel] = fn; } }, db, { now: NOW });
    expect(Object.keys(handlers).sort()).toEqual(Object.keys(CHANNELS).sort());

    await user(3, 'cashier');
    const event = { sender: { id: 42 } };
    for (const channel of Object.keys(handlers)) {
      await expect(handlers[channel](event)).rejects.toThrow('Non authentifié');
    }
    activeSessions.set(42, { userId: 3, userData: { role: 'admin' }, lastActivity: Date.now() }); // the client-claimed role is ignored
    for (const channel of Object.keys(handlers)) {
      await expect(handlers[channel](event, 'today')).rejects.toThrow('Accès refusé');
    }
    await db.run("INSERT INTO user_modules (user_id, module_name, can_read) VALUES (3, 'dashboard', 1)");
    await expect(handlers['dashboard:kpis'](event)).resolves.toMatchObject({ orders: 0 });
  });
});

describe('empty database: empty states, never invented figures', () => {
  it('returns zeros, empty lists, a closed till and null where there is no source', async () => {
    const q = createDashboardQueries(db, { now: NOW });
    expect(await q.kpis()).toEqual({
      revenueCents: 0, orders: 0, averageTicketCents: 0, profitCents: 0, clients: 0, lowStock: 0,
      covers: null, tablesOpen: 0, revenueChangePercent: null
    });
    expect(await q.bestSellers(5)).toEqual([]);
    expect(await q.recentTransactions(5)).toEqual([]);
    expect(await q.inventory()).toEqual({ totalProducts: 0, valueCents: 0, lowStock: 0, outOfStock: 0 });
    expect(await q.register()).toEqual({ status: 'closed', openingFloatCents: null, cashCents: null, cardCents: null });
    expect((await q.revenueSeries('week')).map((p) => p.valueCents)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('with sales', () => {
  let q;
  beforeEach(async () => {
    q = createDashboardQueries(db, { now: NOW });
    await db.run("INSERT INTO products (id, name, price, cost_price, stock, min_stock) VALUES (1, 'Café', 2.5, 0.8, 40, 10)");
    await db.run("INSERT INTO products (id, name, price, cost_price, stock, min_stock) VALUES (2, 'Croissant', 1.1, 0.35, 4, 10)");
    await db.run("INSERT INTO products (id, name, price, cost_price, stock, min_stock) VALUES (3, 'Jus', 3.3, 1.2, 0, 5)");
    // Today (Wed 21 Oct)
    await sale('2026-10-21 08:30:00', 6.1, { payment: 'card', customer: 5, lines: [{ product: 1, quantity: 2, price: 2.5 }, { product: 2, quantity: 1, price: 1.1 }] });
    await sale('2026-10-21 12:15:00', 3.3, { payment: 'cash', customer: 5, lines: [{ product: 3, quantity: 1, price: 3.3 }] });
    await sale('2026-10-21 19:45:00', 2.2, { payment: 'mobile', customer: 6, lines: [{ product: 2, quantity: 2, price: 1.1 }] });
    await sale('2026-10-21 13:00:00', 99, { status: 'pending', lines: [{ product: 1, quantity: 1, price: 2.5 }] });
    await sale('2026-10-21 14:00:00', 50, { status: 'cancelled' });
    // Yesterday, this Monday, last month, earlier this year, last year
    await sale('2026-10-20 10:00:00', 9.6);
    await sale('2026-10-19 10:00:00', 1);
    await sale('2026-09-15 10:00:00', 20);
    await sale('2026-03-03 10:00:00', 40);
    await sale('2025-12-31 23:00:00', 1000);
  });

  it('KPIs: paid sales of today only, exact cents, change vs yesterday', async () => {
    expect(await q.kpis()).toEqual({
      revenueCents: 1160, // 6.10 + 3.30 + 2.20
      orders: 3,
      averageTicketCents: 387, // 1160 / 3 = 386.67
      profitCents: (250 - 80) * 2 + (110 - 35) + (330 - 120) + (110 - 35) * 2, // 340 + 75 + 210 + 150 = 775
      clients: 2,
      lowStock: 1, // Croissant 4 <= 10; Jus is out of stock, not low
      covers: null,
      tablesOpen: 0,
      revenueChangePercent: 21 // (1160 - 960) / 960
    });
  });

  it('no change vs yesterday before the first sale of the day', async () => {
    await db.run("DELETE FROM sales WHERE created_at LIKE '2026-10-21%'");
    expect(await q.kpis()).toMatchObject({ orders: 0, revenueChangePercent: null });
  });

  it('profit is null (empty) when a sold line has no cost price', async () => {
    await db.run('UPDATE products SET cost_price = 0 WHERE id = 3');
    expect((await q.kpis()).profitCents).toBeNull();
  });

  it.each([
    ['today', ['mock.hour8', 'mock.hour10', 'mock.hour12', 'mock.hour14', 'mock.hour16', 'mock.hour18'], [610, 0, 330, 0, 0, 220]],
    ['week', ['mock.dayMon', 'mock.dayTue', 'mock.dayWed', 'mock.dayThu', 'mock.dayFri', 'mock.daySat', 'mock.daySun'], [100, 960, 1160, 0, 0, 0, 0]],
    ['month', ['mock.monthMay', 'mock.monthJun', 'mock.monthJul', 'mock.monthAug', 'mock.monthSep', 'mock.monthOct'], [0, 0, 0, 0, 2000, 2220]],
    ['year', ['mock.monthJan', 'mock.monthFeb', 'mock.monthMar', 'mock.monthApr', 'mock.monthMay', 'mock.monthJun',
      'mock.monthJul', 'mock.monthAug', 'mock.monthSep', 'mock.monthOct', 'mock.monthNov', 'mock.monthDec'],
    [0, 0, 4000, 0, 0, 0, 0, 0, 2000, 2220, 0, 0]]
  ])('revenue series %s', async (period, labels, cents) => {
    const series = await q.revenueSeries(period);
    expect(series.map((p) => p.labelKey)).toEqual(labels);
    expect(series.map((p) => p.valueCents)).toEqual(cents);
  });

  it('refuses an unknown period', async () => {
    await expect(q.revenueSeries('decade')).rejects.toThrow('Unknown period');
  });

  it('best sellers: today, by quantity then revenue, limit clamped', async () => {
    expect(await q.bestSellers(5)).toEqual([
      { id: '2', name: 'Croissant', sold: 3, revenueCents: 330 },
      { id: '1', name: 'Café', sold: 2, revenueCents: 500 },
      { id: '3', name: 'Jus', sold: 1, revenueCents: 330 }
    ]);
    expect(await q.bestSellers(1)).toHaveLength(1);
    expect(await q.bestSellers('1; DROP TABLE sales')).toHaveLength(1); // parseInt -> 1, never SQL
  });

  it('recent transactions: paid only, most recent first, items summed, payment mapped', async () => {
    const rows = await q.recentTransactions(3);
    expect(rows).toEqual([
      { id: '#3', time: '19:45', items: 2, payment: 'other', amountCents: 220 },
      { id: '#2', time: '12:15', items: 1, payment: 'cash', amountCents: 330 },
      { id: '#1', time: '08:30', items: 3, payment: 'card', amountCents: 610 }
    ]);
  });

  it('inventory and the open till', async () => {
    expect(await q.inventory()).toEqual({ totalProducts: 3, valueCents: 40 * 250 + 4 * 110, lowStock: 1, outOfStock: 1 });
    await db.run("INSERT INTO shifts (user_id, opening_float, status, cash_sales, card_sales) VALUES (1, 150, 'open', 3.3, 6.1)");
    expect(await q.register()).toEqual({ status: 'open', openingFloatCents: 15000, cashCents: 330, cardCents: 610 });
  });

  it('intraday: hourly from 8 to 18, earlier and later sales in the edge hours', async () => {
    const points = await q.intraday();
    expect(points.map((p) => p.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(points.find((p) => p.hour === 8)).toMatchObject({ revenueCents: 610, orders: 1, clients: 1, profitCents: 415 });
    expect(points.find((p) => p.hour === 18)).toMatchObject({ revenueCents: 220, orders: 1 });
  });
});
