#!/usr/bin/env node
/**
 * Adds to a demo POS database (after scripts/seed-dashboard-demo.cjs) the activity the BI
 * dashboards show beyond sales, so every dashboard section can be checked with figures:
 *
 *   - three cashiers sharing the sales, one closed shift a day with its Z report and its
 *     cash-drawer open/close events (small counted-minus-expected differences, a few refunds);
 *   - sales at tables, and kitchen orders for the dishes that go to the kitchen, with their
 *     start / ready times and departments (restaurant and café);
 *   - stock deliveries, the daily sales movement of each product and losses (waste);
 *   - suppliers on products, loyalty points and visits on customers;
 *   - for a beauty salon: services and 90 days of appointments (completed, cancelled, absent).
 *
 * Covers the last 60 days (90 for appointments). Deterministic, written in the template's
 * conventions (timestamps in UTC; appointment_date in local time). Dev/test tooling only:
 * nothing in a generated POS runs it.
 *
 *   node scripts/seed-bi-demo-extra.cjs <path-to.db> [sector]
 */
const path = require('path');

const ROOT = path.join(__dirname, '..');
const sqlite3 = require(path.join(ROOT, 'pos-template', 'node_modules', 'sqlite3'));

const DAYS = 60;
const CASHIERS = [
  [2, 'amel', 'Amel Ben Ali'],
  [3, 'sami', 'Sami Jlassi'],
];
const SUPPLIERS = ['Délice Distribution', 'Moulins du Nord', 'Boissons de Tunisie', 'Primeurs Sfax'];
const DEPARTMENTS = { Snacking: 'Cuisine chaude', Pâtisserie: 'Pâtisserie', Viennoiserie: 'Four' };
const SERVICES = [
  ['Coupe femme', 35, 45], ['Brushing', 20, 30], ['Coloration', 60, 90],
  ['Manucure', 25, 40], ['Soin du visage', 45, 60],
];
const CLIENTS = ['Amel Ben Salah', 'Sophie Martin', 'Léa Dubois', 'Nour Gharbi', 'Ines Kefi', 'Salma Riahi', 'Mariem Ayadi', 'Hela Bouzid'];

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const pad = (v) => String(v).padStart(2, '0');
const utc = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
const localText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = (v) => Math.round(v * 100) / 100;
const fromUtc = (text) => new Date(`${text.replace(' ', 'T')}Z`);

async function seedExtra(dbPath, { sector = 'restaurant', now = new Date() } = {}) {
  const db = new sqlite3.Database(dbPath);
  const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, function done(error) {
    if (error) reject(error); else resolve(this.lastID);
  }));
  const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (e, rows) => (e ? reject(e) : resolve(rows))));
  const next = random(20261213);
  const summary = { shifts: 0, zReports: 0, cashEvents: 0, tableSales: 0, kitchenOrders: 0, stockMovements: 0, appointments: 0 };
  const withTables = sector === 'restaurant' || sector === 'cafe';
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS);

  try {
    if ((await all("SELECT COUNT(*) AS n FROM shifts WHERE status = 'closed'"))[0].n > 0) {
      throw new Error(`${dbPath} already has closed shifts; not seeding the extra activity`);
    }
    await run('BEGIN');

    // ── Cashiers: the sales are shared between the admin and two cashiers ──
    for (const [id, username, fullName] of CASHIERS) {
      await run(`INSERT OR IGNORE INTO users (id, username, password_hash, full_name, role) VALUES (?, ?, '!seed-no-login', ?, 'cashier')`, [id, username, fullName]);
    }
    const userNames = new Map((await all('SELECT id, full_name FROM users')).map((u) => [u.id, u.full_name]));
    await run('UPDATE sales SET user_id = 1 + (id % 3)');

    // ── Suppliers and loyalty ──
    const products = await all('SELECT id, name, category, price, cost_price, stock, requires_kitchen FROM products ORDER BY id');
    for (const p of products) await run('UPDATE products SET supplier = ? WHERE id = ?', [SUPPLIERS[p.id % SUPPLIERS.length], p.id]);
    const customers = await all('SELECT c.id, COUNT(s.id) AS visits, COALESCE(SUM(s.total), 0) AS spent FROM customers c LEFT JOIN sales s ON s.customer_id = c.id GROUP BY c.id');
    for (const c of customers) {
      await run('UPDATE customers SET visit_count = ?, total_spent = ?, loyalty_points = ? WHERE id = ?', [c.visits, money(c.spent), Math.floor(c.spent / 10), c.id]);
    }

    // ── The last 60 days of paid sales, by local day ──
    const sales = await all("SELECT id, total, payment_method, user_id, created_at FROM sales WHERE status = 'paid' ORDER BY created_at");
    const recent = sales.filter((s) => fromUtc(s.created_at) >= since);
    const byDay = new Map();
    for (const s of recent) {
      const key = dayKey(fromUtc(s.created_at));
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(s);
    }
    const lines = await all(`SELECT si.sale_id, si.product_id, si.quantity, si.price, p.name, p.category
                             FROM sale_items si JOIN products p ON p.id = si.product_id`);
    const recentIds = new Set(recent.map((s) => s.id)); // ids don't follow dates: the base seed goes backwards
    const linesBySale = new Map();
    for (const l of lines) {
      if (!recentIds.has(l.sale_id)) continue;
      if (!linesBySale.has(l.sale_id)) linesBySale.set(l.sale_id, []);
      linesBySale.get(l.sale_id).push(l);
    }

    // ── One closed shift a day, its Z report and cash-drawer events ──
    const tables = withTables ? await all('SELECT id, table_number FROM restaurant_tables ORDER BY id') : [];
    let zNumber = 0;
    for (const [key, daySales] of byDay) {
      const [y, m, d] = key.split('-').map(Number);
      const opened = new Date(y, m - 1, d, 7, 30);
      const closed = new Date(y, m - 1, d, 21, 15);
      if (closed > now) continue; // today's till stays open (the base seed's open shift)
      const userId = 1 + (zNumber % 3);
      const userName = userNames.get(userId) || 'Caisse';
      const cash = money(daySales.filter((s) => s.payment_method === 'cash').reduce((t, s) => t + s.total, 0));
      const card = money(daySales.filter((s) => s.payment_method === 'card').reduce((t, s) => t + s.total, 0));
      const float = 150;
      const expected = money(float + cash);
      const r = next();
      const difference = r < 0.7 ? 0 : r < 0.9 ? -money(1 + Math.floor(next() * 8)) : money(0.5 + Math.floor(next() * 3));
      const counted = money(expected + difference);
      const shiftId = await run(
        `INSERT INTO shifts (user_id, user_name, opening_float, opened_at, closed_at, status, closing_expected, closing_actual, difference, cash_sales, card_sales, other_sales)
         VALUES (?, ?, ?, ?, ?, 'closed', ?, ?, ?, ?, ?, 0)`,
        [userId, userName, float, utc(opened), utc(closed), expected, counted, difference, cash, card]
      );
      summary.shifts++;
      for (const s of daySales) await run('UPDATE sales SET shift_id = ? WHERE id = ?', [shiftId, s.id]);

      zNumber++;
      const refunds = next() < 0.25 ? 1 : 0;
      const itemsSold = daySales.reduce((t, s) => t + (linesBySale.get(s.id) || []).reduce((q, l) => q + l.quantity, 0), 0);
      await run(
        `INSERT INTO z_reports (shift_id, user_id, user_name, report_number, period_start, period_end, total_sales, total_revenue, total_tax, total_discounts,
                                cash_sales, card_sales, other_sales, refund_count, refund_total, opening_float, closing_expected, closing_actual, difference,
                                transaction_count, items_sold)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [shiftId, userId, userName, `Z${key.replace(/-/g, '')}-${pad(zNumber)}`, utc(opened), utc(closed), daySales.length, money(cash + card),
          money((cash + card) - (cash + card) / 1.19), cash, card, refunds, refunds ? money(3 + next() * 12) : 0, float, expected, counted, difference,
          daySales.length, itemsSold]
      );
      summary.zReports++;
      await run(`INSERT INTO cash_drawer_events (timestamp, user_id, user_name, action, amount_expected, amount_actual, difference, notes)
                 VALUES (?, ?, ?, 'shift_open', ?, ?, 0, '')`, [utc(opened), userId, userName, float, float]);
      await run(`INSERT INTO cash_drawer_events (timestamp, user_id, user_name, action, amount_expected, amount_actual, difference, notes)
                 VALUES (?, ?, ?, 'shift_close', ?, ?, ?, ?)`, [utc(closed), userId, userName, expected, counted, difference, difference < 0 ? 'manque' : '']);
      summary.cashEvents += 2;

      // ── Tables and kitchen (restaurant, café) ──
      if (withTables) {
        for (const s of daySales) {
          if (next() >= 0.6) continue; // the rest are takeaway / counter sales
          const table = tables[Math.floor(next() * tables.length)];
          await run('UPDATE sales SET table_id = ? WHERE id = ?', [table.id, s.id]);
          summary.tableSales++;
          const dishes = (linesBySale.get(s.id) || []).filter((l) => DEPARTMENTS[l.category]);
          if (!dishes.length) continue;
          const created = fromUtc(s.created_at);
          const started = new Date(created.getTime() + (1 + Math.floor(next() * 3)) * 60000);
          const ready = new Date(started.getTime() + (6 + Math.floor(next() * 14)) * 60000);
          const served = new Date(ready.getTime() + (1 + Math.floor(next() * 4)) * 60000);
          const cancelled = next() < 0.04;
          const items = dishes.map((l) => ({ product_id: l.product_id, product_name: l.name, quantity: l.quantity, price: l.price }));
          await run(
            `INSERT INTO kitchen_orders (table_number, items, priority, status, sale_id, total, server_name, department, estimated_minutes,
                                         started_at, ready_at, served_at, completed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 12, ?, ?, ?, ?, ?, ?)`,
            [table.table_number, JSON.stringify(items), next() < 0.1 ? 'high' : 'normal', cancelled ? 'cancelled' : 'completed', s.id,
              money(dishes.reduce((t, l) => t + l.price * l.quantity, 0)), userNames.get(s.user_id) || '', DEPARTMENTS[dishes[0].category],
              utc(started), cancelled ? null : utc(ready), cancelled ? null : utc(served), cancelled ? null : utc(served), utc(created), utc(served)]
          );
          summary.kitchenOrders++;
        }
      }
    }

    // ── Stock: weekly deliveries, the day's sales, losses ──
    const soldByDay = new Map(); // `${productId}|${day}` -> qty
    for (const s of recent) {
      const key = dayKey(fromUtc(s.created_at));
      for (const l of linesBySale.get(s.id) || []) soldByDay.set(`${l.product_id}|${key}`, (soldByDay.get(`${l.product_id}|${key}`) || 0) + l.quantity);
    }
    const perishable = new Set(['Viennoiserie', 'Pâtisserie', 'Boulangerie', 'Snacking']);
    for (const p of products) {
      let stock = 120;
      for (let back = DAYS; back >= 1; back--) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
        const key = dayKey(day);
        const move = async (type, change, hour, reason) => {
          const at = new Date(day); at.setHours(hour, 10 + Math.floor(next() * 40));
          const before = stock;
          stock = Math.max(0, stock + change);
          await run(`INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, user_name, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [p.id, p.name, type, Math.abs(stock - before), before, stock, reason, 'Amel Ben Ali', utc(at)]);
          summary.stockMovements++;
        };
        if (day.getDay() === 1) await move('purchase', 80 + Math.floor(next() * 60), 7, 'Livraison fournisseur');
        const sold = soldByDay.get(`${p.id}|${key}`);
        if (sold) await move('sale', -sold, 21, 'Ventes du jour');
        if (perishable.has(p.category) && next() < 0.3) await move('waste', -(1 + Math.floor(next() * 4)), 20, 'Invendus / casse');
      }
    }

    // ── Beauty salon: services and appointments ──
    if (sector === 'beauty' || sector === 'salon') {
      const serviceIds = [];
      for (const [name, price, duration] of SERVICES) {
        serviceIds.push(await run('INSERT OR IGNORE INTO services (name, price, duration) VALUES (?, ?, ?)', [name, price, duration]));
      }
      for (let back = 90; back >= -7; back--) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
        if (day.getDay() === 0) continue; // closed on Sunday
        const count = 4 + Math.floor(next() * 7);
        for (let i = 0; i < count; i++) {
          const at = new Date(day); at.setHours(9 + Math.floor(next() * 9), next() < 0.5 ? 0 : 30);
          const r = next();
          const status = at > now ? (r < 0.6 ? 'confirmed' : 'scheduled') : r < 0.8 ? 'completed' : r < 0.9 ? 'cancelled' : 'no_show';
          const service = Math.floor(next() * SERVICES.length);
          await run(`INSERT INTO appointments (customer_name, customer_phone, service_id, appointment_date, notes, status, created_at)
                     VALUES (?, NULL, ?, ?, '', ?, ?)`,
          [CLIENTS[Math.floor(next() * CLIENTS.length)], serviceIds[service], localText(at), status, utc(new Date(at.getTime() - 3 * 86400000))]);
          summary.appointments++;
        }
      }
    }

    await run('COMMIT');
    return summary;
  } catch (error) {
    await run('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await new Promise((resolve) => db.close(resolve));
  }
}

module.exports = { seedExtra };

if (require.main === module) {
  const [dbPath, sector] = process.argv.slice(2);
  if (!dbPath) {
    console.error('Usage: node scripts/seed-bi-demo-extra.cjs <path-to.db> [sector]');
    process.exit(1);
  }
  seedExtra(dbPath, { sector }).then((s) => console.log(JSON.stringify(s))).catch((e) => { console.error(e.message); process.exit(1); });
}
