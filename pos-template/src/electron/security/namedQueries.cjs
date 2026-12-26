/**
 * The ONLY reads the renderer may still run through `database:query` (SHIP_PLAN.md §7,
 * risk 9): named, fixed, parameterised SELECT statements. The renderer sends a NAME
 * and parameters, never SQL; anything else is refused and logged.
 *
 * Each statement names the module the caller needs Lecture on (the template's
 * permission model, security/permissions.cjs). At load, every statement is checked:
 * a single SELECT, no `;`, and it must not touch the users / session / permission /
 * security / audit tables or any password, hash or PIN column (the module refuses
 * to load otherwise, so a future edit cannot slip one in).
 *
 * The SQL is the legacy pages' own, unchanged (src/pages/Dashboard.jsx,
 * src/pages/Products.jsx, src/lib/hardware/thermalPrinter.js), so their behaviour is
 * the same; only the transport changed.
 */

const { tr } = require('../i18n/index.cjs');
const { requirePermission, getSession } = require('./session.cjs');
const { saleCountSql } = require('../sales/refundSale.cjs');
const { saleProfitSql } = require('../sales/profit.cjs');

const STATEMENTS = {
  // ── Legacy Dashboard (src/pages/Dashboard.jsx) ─────────────────────────────
  'dashboard.todaySales': { module: 'dashboard', params: 1, sql: `SELECT ${saleCountSql()} as count, COALESCE(SUM(total), 0) as revenue
           FROM sales WHERE DATE(created_at, 'localtime') = ?` },
  'dashboard.allSales': { module: 'dashboard', params: 0, sql: `SELECT ${saleCountSql()} as count, COALESCE(SUM(total), 0) as revenue FROM sales` },
  'dashboard.recentSales': { module: 'dashboard', params: 0, sql: `SELECT id, total, payment_method, created_at
           FROM sales ORDER BY created_at DESC LIMIT 5` },
  'dashboard.revenueByMonth': { module: 'dashboard', params: 0, sql: `SELECT strftime('%Y-%m', created_at, 'localtime') as period, COALESCE(SUM(total), 0) as revenue
           FROM sales GROUP BY period ORDER BY period ASC` },
  'dashboard.productCount': { module: 'dashboard', params: 0, sql: 'SELECT COUNT(*) as count FROM products WHERE COALESCE(is_service, 0) = 0' },
  'dashboard.lowStockCount': { module: 'dashboard', params: 0, sql: 'SELECT COUNT(*) as count FROM products WHERE min_stock > 0 AND stock <= min_stock' },
  'dashboard.outOfStockCount': { module: 'dashboard', params: 0, sql: 'SELECT COUNT(*) as count FROM products WHERE stock = 0 AND COALESCE(is_service, 0) = 0' },
  'dashboard.stockValue': { module: 'dashboard', params: 0, sql: 'SELECT COALESCE(SUM(stock * price), 0) as total_value FROM products WHERE stock > 0' },
  'dashboard.openShift': { module: 'dashboard', params: 0, sql: "SELECT id, user_name, opening_float, opened_at FROM shifts WHERE status = 'open' LIMIT 1" },
  'dashboard.todaySaleCount': { module: 'dashboard', params: 1, sql: "SELECT COUNT(DISTINCT id) as count FROM sales WHERE COALESCE(status, 'paid') != 'refund' AND DATE(created_at, 'localtime') = ?" },
  'dashboard.todayProfit': { module: 'dashboard', params: 1, sql: `SELECT ROUND(COALESCE(SUM(profit), 0)) as cents, COALESCE(SUM(uncosted), 0) as uncosted
           FROM (${saleProfitSql("DATE(s.created_at, 'localtime') = ? AND COALESCE(s.status, 'paid') NOT IN ('pending', 'cancelled')")})` },
  'dashboard.saleItemCount': { module: 'dashboard', params: 1, sql: 'SELECT ROUND(SUM(quantity), 3) as items FROM sale_items WHERE sale_id = ?' },
  'dashboard.chartToday': { module: 'dashboard', params: 0, sql: `SELECT strftime('%H:00', created_at, 'localtime') as period, COALESCE(SUM(total), 0) as revenue
                 FROM sales WHERE DATE(created_at, 'localtime') = DATE('now', 'localtime')
                 GROUP BY period ORDER BY period ASC` },
  'dashboard.chartWeek': { module: 'dashboard', params: 0, sql: `SELECT strftime('%w', created_at, 'localtime') as day_num,
                 CASE strftime('%w', created_at, 'localtime') WHEN '0' THEN 'Dim' WHEN '1' THEN 'Lun' WHEN '2' THEN 'Mar'
                   WHEN '3' THEN 'Mer' WHEN '4' THEN 'Jeu' WHEN '5' THEN 'Ven' WHEN '6' THEN 'Sam' END as period,
                 COALESCE(SUM(total), 0) as revenue
                 FROM sales WHERE DATE(created_at, 'localtime') > DATE('now', 'localtime', '-7 days')
                 GROUP BY day_num, period ORDER BY day_num ASC` },
  'dashboard.chartYear': { module: 'dashboard', params: 0, sql: `SELECT strftime('%m', created_at, 'localtime') as month_num,
                 CASE strftime('%m', created_at, 'localtime') WHEN '01' THEN 'Jan' WHEN '02' THEN 'Fév' WHEN '03' THEN 'Mar'
                   WHEN '04' THEN 'Avr' WHEN '05' THEN 'Mai' WHEN '06' THEN 'Jun'
                   WHEN '07' THEN 'Jul' WHEN '08' THEN 'Aoû' WHEN '09' THEN 'Sep'
                   WHEN '10' THEN 'Oct' WHEN '11' THEN 'Nov' WHEN '12' THEN 'Déc' END as period,
                 COALESCE(SUM(total), 0) as revenue
                 FROM sales WHERE strftime('%Y', created_at, 'localtime') = strftime('%Y', 'now', 'localtime')
                 GROUP BY month_num, period ORDER BY month_num ASC` },
  'dashboard.chartMonths': { module: 'dashboard', params: 0, sql: `SELECT strftime('%Y-%m', created_at, 'localtime') as period, COALESCE(SUM(total), 0) as revenue
                 FROM sales GROUP BY period ORDER BY period DESC LIMIT 12` },
  'dashboard.bestSellers': { module: 'dashboard', params: 0, sql: `SELECT p.name, ROUND(SUM(si.quantity), 3) as total_sold, SUM(si.quantity * si.price - COALESCE(si.promo_amount, 0)) as total_revenue
       FROM sale_items si JOIN products p ON si.product_id = p.id
       GROUP BY si.product_id ORDER BY total_sold DESC LIMIT 5` },

  // ── Products page (src/pages/Products.jsx): products in a family before deleting it ─
  'products.familyCount': { module: 'inventory', params: 1, sql: 'SELECT COUNT(*) as count FROM products WHERE family = ?' },

  // ── Receipt duplicate (src/lib/hardware/thermalPrinter.js) ─────────────────
  // The legacy SQL read si.name, which sale_items does not have ("no such column":
  // the duplicate print never worked); the item name now comes from products.
  'receipt.saleForDuplicate': { module: 'sales', params: 1, sql: `SELECT s.*, GROUP_CONCAT(COALESCE(p.name, 'Article') || ' x' || si.quantity) as item_names, SUM(si.quantity * si.price - COALESCE(si.promo_amount, 0)) as computed_total FROM sales s LEFT JOIN sale_items si ON s.id = si.sale_id LEFT JOIN products p ON p.id = si.product_id WHERE s.id = ? GROUP BY s.id` },
};

/** Tables and columns no renderer read may touch. */
const FORBIDDEN = /\b(users|user_sessions|session_tokens|user_modules|recent_logins|security_settings|audit_logs|sqlite_master|sqlite_schema)\b|password|_hash\b|\bpin\b|\bbadge_id\b/i;

/** Load-time check of every statement (throws, so a bad edit fails at startup and in the tests). */
function assertSafeStatement(name, statement) {
  const sql = statement.sql.trim();
  if (!/^SELECT\s/i.test(sql)) throw new Error(`namedQueries: ${name} is not a SELECT`);
  if (sql.includes(';')) throw new Error(`namedQueries: ${name} contains ';'`);
  if (/--|\/\*/.test(sql)) throw new Error(`namedQueries: ${name} contains a comment`);
  if (FORBIDDEN.test(sql)) throw new Error(`namedQueries: ${name} touches a protected table or column`);
  if ((sql.match(/\?/g) || []).length !== statement.params) throw new Error(`namedQueries: ${name} declares ${statement.params} parameters`);
}
for (const [name, statement] of Object.entries(STATEMENTS)) assertSafeStatement(name, statement);
Object.freeze(STATEMENTS);

/** Refusals are logged with the caller's user id and the first characters of what was sent. */
function refuse(event, reason, sent) {
  const userId = getSession(event)?.userId ?? 'no session';
  const preview = typeof sent === 'string' ? sent.replace(/\s+/g, ' ').slice(0, 120) : typeof sent;
  console.error(`❌ [SECURITY] database:query refused (${reason}) for user ${userId}: ${preview}`);
  throw new Error(tr('Accès refusé: {reason}', { reason }));
}

const isPlainParam = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value);

/**
 * Runs the named statement for the caller. `db` is the raw sqlite3 Database.
 * Requires a session with Lecture on the statement's module.
 */
async function runNamedQuery(db, event, name, params = []) {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(STATEMENTS, name)) {
    return refuse(event, tr('requête inconnue (seules les requêtes nommées sont autorisées)'), name);
  }
  const statement = STATEMENTS[name];
  try {
    requirePermission(event, statement.module, 'read');
  } catch (error) {
    console.error(`❌ [SECURITY] database:query refused (${error.message}) for ${name}`);
    throw error;
  }
  const values = Array.isArray(params) ? params : [];
  if (values.length !== statement.params || !values.every(isPlainParam)) {
    return refuse(event, tr('paramètres invalides pour {name}', { name }), name);
  }
  if (!db) throw new Error('Database not initialized');
  return new Promise((resolve, reject) => {
    db.all(statement.sql, values, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

module.exports = { STATEMENTS, FORBIDDEN, assertSafeStatement, runNamedQuery };
