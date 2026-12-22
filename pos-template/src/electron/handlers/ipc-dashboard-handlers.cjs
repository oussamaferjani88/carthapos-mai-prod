/**
 * Read-only IPC handlers that feed the designed Dashboard (src/layout-renderer):
 * the KPI row, the revenue series, best sellers, recent transactions, and the
 * inventory, health and register cards.
 *
 * Every handler:
 *  - is READ-ONLY and runs fixed, parameterised SQL (the renderer never sends SQL;
 *    this does not use or widen `database:query`);
 *  - requires a signed-in session with Lecture on the `dashboard` permission, with
 *    the renderer's model (src/contexts/PermissionsContext.jsx + src/lib/permissions.js):
 *    admins always; a user with no permission rows falls back to the role defaults
 *    (manager yes, cashier/server no); otherwise the `dashboard` row's can_read.
 *    The role is read from the users table, not from the session's client data.
 *  - returns money as integer cents (../money.cjs) and `null` where the template
 *    has no source, so the widget shows its empty state.
 *
 * "Paid" sales are those whose status is not 'pending' or 'cancelled' (add-sale
 * writes 'paid', or 'pending' for an open table). A return ('refund') is in: its negative
 * amounts make every sum net; only the number of sales leaves it out. Dates are local (SQLite
 * `localtime`, as the template's reports do).
 */

const { activeSessions } = require('./ipc-session-store.cjs');
const { centsFromDb, centsSql } = require('../money.cjs');
const { saleCountSql } = require('../sales/refundSale.cjs');

const PAID = "COALESCE(s.status, 'paid') NOT IN ('pending', 'cancelled')";
const PERIODS = ['today', 'week', 'month', 'year'];
const MONTH_KEYS = ['monthJan', 'monthFeb', 'monthMar', 'monthApr', 'monthMay', 'monthJun',
  'monthJul', 'monthAug', 'monthSep', 'monthOct', 'monthNov', 'monthDec'];
const DAY_KEYS = ['dayMon', 'dayTue', 'dayWed', 'dayThu', 'dayFri', 'daySat', 'daySun'];
/** The editor's "today" axis: 2-hour buckets from 8 h; earlier sales fall in the first, later in the last. */
const TODAY_BUCKETS = [8, 10, 12, 14, 16, 18];
/** The sparkline's hours (the demo's intraday window). */
const INTRADAY_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

const pad = (value) => String(value).padStart(2, '0');
/** A local Date as SQLite's DATE(...,'localtime') text. */
const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const localMonth = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
const clampLimit = (value, fallback) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? Math.min(50, Math.max(1, number)) : fallback;
};
const toInt = (value) => (value === null || value === undefined ? 0 : Number(value) || 0);

/** Template payment_method → the widgets' payment kinds. */
function paymentKind(method) {
  const value = String(method || '').toLowerCase();
  if (value === 'cash' || value === 'especes' || value === 'espèces') return 'cash';
  if (value === 'card' || value === 'carte' || value === 'cb') return 'card';
  return 'other';
}

/**
 * The queries, over a database with getData(sql, params) / getRow(sql, params)
 * (ElectronDatabaseManager). `now` is injectable for tests.
 */
function createDashboardQueries(db, { now = () => new Date() } = {}) {
  async function dayTotals(day) {
    const row = await db.getRow(
      `SELECT ${saleCountSql('s.')} AS orders, COALESCE(SUM(${centsSql('s.total')}), 0) AS revenue,
              COUNT(DISTINCT s.customer_id) AS clients
       FROM sales s WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID}`,
      [day]
    );
    return { orders: toInt(row?.orders), revenueCents: toInt(row?.revenue), clients: toInt(row?.clients) };
  }

  async function stockCounts() {
    const row = await db.getRow(
      // An item with sizes is one article, counted in stock size by size; what is not
      // followed in stock (a set menu, a service) is never out of it.
      `SELECT SUM(CASE WHEN parent_id IS NULL THEN 1 ELSE 0 END) AS total,
              COALESCE(SUM(CASE WHEN stock > 0 THEN ${centsSql('price')} * stock ELSE 0 END), 0) AS value,
              SUM(CASE WHEN COALESCE(manage_stock, 1) <> 0 AND min_stock > 0 AND stock > 0 AND stock <= min_stock THEN 1 ELSE 0 END) AS low,
              SUM(CASE WHEN COALESCE(manage_stock, 1) <> 0 AND stock <= 0 THEN 1 ELSE 0 END) AS out_of_stock
       FROM products WHERE COALESCE(on_sale, 1) <> 0`
    );
    return {
      totalProducts: toInt(row?.total),
      valueCents: toInt(row?.value),
      lowStock: toInt(row?.low),
      outOfStock: toInt(row?.out_of_stock),
    };
  }

  return {
    /** Today's KPI row. Profit needs every sold line to have a cost price; otherwise null. */
    async kpis() {
      const today = new Date(now());
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const current = await dayTotals(localDay(today));
      const previous = await dayTotals(localDay(yesterday));
      const margin = await db.getRow(
        `SELECT COUNT(*) AS lines,
                SUM(CASE WHEN p.cost_price IS NULL OR p.cost_price <= 0 THEN 1 ELSE 0 END) AS uncosted,
                COALESCE(SUM((${centsSql('si.price')} - ${centsSql('p.cost_price')}) * si.quantity), 0) AS profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         LEFT JOIN products p ON p.id = si.product_id
         WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID}`,
        [localDay(today)]
      );
      const tables = await db.getRow("SELECT COUNT(*) AS open FROM restaurant_tables WHERE status = 'occupied'");
      const stock = await stockCounts();
      const lines = toInt(margin?.lines);
      return {
        revenueCents: current.revenueCents,
        orders: current.orders,
        averageTicketCents: current.orders > 0 ? Math.round(current.revenueCents / current.orders) : 0,
        profitCents: lines === 0 ? 0 : toInt(margin?.uncosted) > 0 ? null : toInt(margin?.profit),
        clients: current.clients,
        lowStock: stock.lowStock,
        // No covers (guest count) anywhere in the template schema.
        covers: null,
        tablesOpen: toInt(tables?.open),
        // Nothing sold yet today: « -100 % » every morning would tell the owner nothing.
        revenueChangePercent: previous.revenueCents > 0 && current.orders > 0
          ? Math.round(((current.revenueCents - previous.revenueCents) / previous.revenueCents) * 100)
          : null,
      };
    },

    /** The revenue panel's points for a period, on the editor's axes. */
    async revenueSeries(period) {
      if (!PERIODS.includes(period)) throw new Error(`Unknown period: ${period}`);
      const today = new Date(now());
      if (period === 'today') {
        const rows = await db.getData(
          `SELECT CAST(strftime('%H', s.created_at, 'localtime') AS INTEGER) AS hour,
                  SUM(${centsSql('s.total')}) AS cents
           FROM sales s WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID} GROUP BY hour`,
          [localDay(today)]
        );
        const totals = TODAY_BUCKETS.map(() => 0);
        for (const row of rows) {
          const index = Math.min(TODAY_BUCKETS.length - 1, Math.max(0, Math.floor((toInt(row.hour) - 8) / 2)));
          totals[index] += toInt(row.cents);
        }
        return TODAY_BUCKETS.map((hour, index) => ({ labelKey: `mock.hour${hour}`, valueCents: totals[index] }));
      }
      if (period === 'week') {
        const monday = new Date(today);
        monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const days = DAY_KEYS.map((_, index) => {
          const day = new Date(monday);
          day.setDate(monday.getDate() + index);
          return localDay(day);
        });
        const rows = await db.getData(
          `SELECT DATE(s.created_at, 'localtime') AS day, SUM(${centsSql('s.total')}) AS cents
           FROM sales s WHERE DATE(s.created_at, 'localtime') BETWEEN ? AND ? AND ${PAID} GROUP BY day`,
          [days[0], days[6]]
        );
        const byDay = new Map(rows.map((row) => [row.day, toInt(row.cents)]));
        return days.map((day, index) => ({ labelKey: `mock.${DAY_KEYS[index]}`, valueCents: byDay.get(day) || 0 }));
      }
      // month: the last six months, this one included (the editor's "Mois" axis);
      // year: January to December of this year.
      const months = period === 'month'
        ? [5, 4, 3, 2, 1, 0].map((back) => new Date(today.getFullYear(), today.getMonth() - back, 1))
        : MONTH_KEYS.map((_, index) => new Date(today.getFullYear(), index, 1));
      const keys = months.map(localMonth);
      const rows = await db.getData(
        `SELECT strftime('%Y-%m', s.created_at, 'localtime') AS month, SUM(${centsSql('s.total')}) AS cents
         FROM sales s WHERE strftime('%Y-%m', s.created_at, 'localtime') BETWEEN ? AND ? AND ${PAID} GROUP BY month`,
        [keys[0], keys[keys.length - 1]]
      );
      const byMonth = new Map(rows.map((row) => [row.month, toInt(row.cents)]));
      return months.map((month, index) => ({
        labelKey: `mock.${MONTH_KEYS[month.getMonth()]}`,
        valueCents: byMonth.get(keys[index]) || 0,
      }));
    },

    /** Today's hour-by-hour figures for the KPI sparklines (profit from costed lines only). */
    async intraday() {
      const day = localDay(new Date(now()));
      const sales = await db.getData(
        `SELECT CAST(strftime('%H', s.created_at, 'localtime') AS INTEGER) AS hour, ${saleCountSql('s.')} AS orders,
                SUM(${centsSql('s.total')}) AS cents, COUNT(DISTINCT s.customer_id) AS clients
         FROM sales s WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID} GROUP BY hour`,
        [day]
      );
      const margins = await db.getData(
        `SELECT CAST(strftime('%H', s.created_at, 'localtime') AS INTEGER) AS hour,
                SUM((${centsSql('si.price')} - ${centsSql('p.cost_price')}) * si.quantity) AS profit
         FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
         WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID} AND p.cost_price > 0 GROUP BY hour`,
        [day]
      );
      const bucket = (hour) => Math.min(INTRADAY_HOURS[INTRADAY_HOURS.length - 1], Math.max(INTRADAY_HOURS[0], toInt(hour)));
      const points = INTRADAY_HOURS.map((hour) => ({ hour, revenueCents: 0, orders: 0, clients: 0, profitCents: 0 }));
      const at = (hour) => points[bucket(hour) - INTRADAY_HOURS[0]];
      for (const row of sales) {
        const point = at(row.hour);
        point.revenueCents += toInt(row.cents);
        point.orders += toInt(row.orders);
        point.clients += toInt(row.clients);
      }
      for (const row of margins) at(row.hour).profitCents += toInt(row.profit);
      return points;
    },

    /** Today's best sellers by quantity, then revenue. */
    async bestSellers(limit) {
      const rows = await db.getData(
        `SELECT si.product_id AS id, COALESCE(p.name, 'Produit #' || si.product_id) AS name,
                ROUND(SUM(si.quantity), 3) AS sold, ROUND(SUM(${centsSql('si.price')} * si.quantity - COALESCE(${centsSql('si.promo_amount')}, 0))) AS cents
         FROM sale_items si JOIN sales s ON s.id = si.sale_id LEFT JOIN products p ON p.id = si.product_id
         WHERE DATE(s.created_at, 'localtime') = ? AND ${PAID}
         GROUP BY si.product_id HAVING sold > 0 ORDER BY sold DESC, cents DESC LIMIT ?`,
        [localDay(new Date(now())), clampLimit(limit, 5)]
      );
      return rows.map((row) => ({ id: String(row.id), name: String(row.name), sold: toInt(row.sold), revenueCents: toInt(row.cents) }));
    },

    /** The latest paid sales, most recent first. */
    async recentTransactions(limit) {
      const rows = await db.getData(
        `SELECT s.id AS id, strftime('%H:%M', s.created_at, 'localtime') AS time, s.payment_method AS payment,
                ${centsSql('s.total')} AS cents,
                (SELECT COALESCE(SUM(CASE WHEN quantity = CAST(quantity AS INTEGER) THEN ABS(quantity) ELSE 1 END), 0) FROM sale_items WHERE sale_id = s.id) AS items
         FROM sales s WHERE ${PAID} ORDER BY s.created_at DESC, s.id DESC LIMIT ?`,
        [clampLimit(limit, 5)]
      );
      return rows.map((row) => ({
        id: `#${row.id}`,
        time: String(row.time || ''),
        items: toInt(row.items),
        payment: paymentKind(row.payment),
        amountCents: toInt(row.cents),
      }));
    },

    async inventory() {
      return stockCounts();
    },

    /** The open till, or closed with no figures. */
    async register() {
      const shift = await db.getRow(
        `SELECT opening_float, cash_sales, card_sales FROM shifts WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1`
      );
      if (!shift) return { status: 'closed', openingFloatCents: null, cashCents: null, cardCents: null };
      return {
        status: 'open',
        openingFloatCents: centsFromDb(shift.opening_float),
        cashCents: centsFromDb(shift.cash_sales),
        cardCents: centsFromDb(shift.card_sales),
      };
    },
  };
}

/** Lecture on `dashboard` for a user id, with the renderer's permission model. */
async function canReadDashboard(db, userId) {
  if (!userId) return false;
  const user = await db.getRow('SELECT role, is_active FROM users WHERE id = ?', [userId]);
  if (!user || Number(user.is_active) === 0) return false;
  if (user.role === 'admin' || user.role === 'superadmin') return true;
  const rows = await db.getData('SELECT module_name, can_read FROM user_modules WHERE user_id = ?', [userId]);
  // No rows: role defaults (src/lib/permissions.js roleDefaults): manager everything
  // but user-management, cashier/server only sales and reports.
  if (!rows || rows.length === 0) return user.role === 'manager';
  return rows.some((row) => row.module_name === 'dashboard' && Number(row.can_read) === 1);
}

async function requireDashboardRead(db, event) {
  const userId = activeSessions.get(event?.sender?.id)?.userId;
  if (!userId) throw new Error('Non authentifié');
  if (!(await canReadDashboard(db, userId))) {
    throw new Error('Accès refusé: permission « Tableau de bord » (Lecture) requise');
  }
}

/** The channels, each with its query and argument handling. */
const CHANNELS = {
  'dashboard:kpis': (queries) => queries.kpis(),
  'dashboard:revenue-series': (queries, period) => queries.revenueSeries(period),
  'dashboard:intraday': (queries) => queries.intraday(),
  'dashboard:best-sellers': (queries, limit) => queries.bestSellers(limit),
  'dashboard:recent-transactions': (queries, limit) => queries.recentTransactions(limit),
  'dashboard:inventory': (queries) => queries.inventory(),
  'dashboard:register': (queries) => queries.register(),
};

function registerDashboardHandlers(ipcMain, db, options = {}) {
  const queries = createDashboardQueries(db, options);
  for (const [channel, run] of Object.entries(CHANNELS)) {
    ipcMain.handle(channel, async (event, ...args) => {
      await requireDashboardRead(db, event);
      return run(queries, ...args);
    });
  }
  console.log('✅ Dashboard IPC handlers registered (read-only)');
}

module.exports = {
  registerDashboardHandlers,
  createDashboardQueries,
  canReadDashboard,
  requireDashboardRead,
  paymentKind,
  CHANNELS,
};
