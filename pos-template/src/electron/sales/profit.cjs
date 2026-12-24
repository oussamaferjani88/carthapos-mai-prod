/**
 * What the shop earns on its sales: what was paid, less the VAT (it is the State's), less what
 * the goods cost. `sales.total` is already less the promotions, discounts and rewards, and a
 * return is a negative sale: the sums are net by themselves. The same rule as the margin of the
 * BI dashboards (backend/bi-masters/cards.js).
 */
const { centsSql } = require('../money.cjs');

/** What was sold without a known cost: no profit can be told. A service has none to know. */
const UNCOSTED = 'p.id IS NULL OR (COALESCE(p.cost_price, 0) <= 0 AND COALESCE(p.is_service, 0) = 0)';

/** One row per sale matching `where` (alias `s`): created_at, profit (cents), lines, uncosted. */
const saleProfitSql = (where) => `SELECT s.created_at,
    ${centsSql('s.total')} - ${centsSql('s.tax')} - COALESCE((
      SELECT SUM(${centsSql('p.cost_price')} * i.quantity) FROM sale_items i JOIN products p ON p.id = i.product_id WHERE i.sale_id = s.id), 0) AS profit,
    (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id) AS lines,
    (SELECT COUNT(*) FROM sale_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.sale_id = s.id AND (${UNCOSTED})) AS uncosted
  FROM sales s WHERE ${where}`;

module.exports = { saleProfitSql };
