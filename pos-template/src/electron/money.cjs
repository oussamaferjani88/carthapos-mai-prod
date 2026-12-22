/**
 * Money at the database boundary.
 *
 * The template stores amounts as DECIMAL(10,2), which SQLite keeps as a REAL number
 * of currency units (sales.total, products.price, shifts.opening_float...). Floating
 * point makes 1.1 * 100 = 110.00000000000001, so every amount leaves the main
 * process as INTEGER CENTS, converted here and only here. The renderer's widgets
 * format cents with the builder's `fromCents` (vendored demo/money.ts).
 */

/** One stored amount (REAL units, a numeric string, or null) as integer cents. */
function centsFromDb(value) {
  if (value === null || value === undefined || value === '') return 0;
  const number = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100);
}

/**
 * SQL for a column's per-row amount in integer cents, so sums are exact:
 * SUM(cents('total')) adds integers, never accumulated floating error.
 */
function centsSql(column) {
  return `CAST(ROUND(COALESCE(${column}, 0) * 100) AS INTEGER)`;
}

module.exports = { centsFromDb, centsSql };
