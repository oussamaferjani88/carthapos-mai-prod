'use strict';

/**
 * The shop's default VAT rate, set once from the client config (the editor's "TVA" field,
 * app-config `taxRate`).
 *
 * VAT in the POS is per product (`products.vat_rate_id` → `vat_rates`); a product with no
 * rate pays none. A fresh install has no `vat_rates` row, so without this every sale ran
 * at 0 % whatever rate the client chose. On the first start with a usable rate:
 *   - the rate becomes a `vat_rates` row ("TVA 19 %"), remembered as `defaultVatRateId`;
 *   - while the shop has recorded no sale, products without a rate get it (a demo or
 *     imported catalogue); after a first sale existing products are left alone, so an
 *     update never changes the price of what is already being sold;
 *   - new products get it unless the form says "no VAT" (see add-product).
 * A shop that already has VAT rates keeps them: only the setting is recorded.
 * It runs once (`defaultVatSeeded`); a config without a rate (a generic installer before
 * activation) leaves it for the next start.
 */

const SEEDED_KEY = 'defaultVatSeeded';
const DEFAULT_ID_KEY = 'defaultVatRateId';

/** The rate from a config value: a number in 0–100, else null (unset or malformed). */
function configuredVatRate(config) {
  const raw = config?.taxRate ?? config?.theme?.taxRate ?? config?.configuration?.taxRate;
  if (raw === null || raw === undefined || raw === '') return null;
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return null;
  return Math.round(rate * 100) / 100;
}

function formatRate(rate) {
  return `TVA ${String(rate).replace('.', ',')} %`;
}

/**
 * Seeds the default rate. `db` is { get(sql, params) → row, run(sql, params) }.
 * Returns what it did: 'already' | 'no-rate' | 'kept-existing' | 'zero' | 'created'.
 */
async function ensureDefaultVatRate(db, config) {
  const seeded = await db.get('SELECT value FROM settings WHERE key = ?', [SEEDED_KEY]);
  if (seeded) return 'already';

  const rate = configuredVatRate(config);
  if (rate === null) return 'no-rate';

  const setSetting = (key, value) =>
    db.run(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP',
      [key, String(value)],
    );

  const existing = await db.get('SELECT COUNT(*) AS count FROM vat_rates', []);
  let outcome;
  if (Number(existing?.count) > 0) {
    const match = await db.get('SELECT id FROM vat_rates WHERE rate = ? AND is_active = 1 ORDER BY id LIMIT 1', [rate]);
    if (match) await setSetting(DEFAULT_ID_KEY, match.id);
    outcome = 'kept-existing';
  } else if (rate === 0) {
    outcome = 'zero';
  } else {
    const inserted = await db.run('INSERT INTO vat_rates (name, rate, is_active) VALUES (?, ?, 1)', [formatRate(rate), rate]);
    const id = inserted.lastID;
    await setSetting(DEFAULT_ID_KEY, id);
    const sales = await db.get('SELECT COUNT(*) AS count FROM sales', []);
    if (!Number(sales?.count)) {
      await db.run('UPDATE products SET vat_rate_id = ? WHERE vat_rate_id IS NULL', [id]);
    }
    outcome = 'created';
  }
  await setSetting(SEEDED_KEY, '1');
  return outcome;
}

/**
 * The VAT rate id a new product gets: its own when the caller set one (null = no VAT),
 * else the shop default when that row is still active, else none.
 */
async function vatRateIdForNewProduct(db, requested) {
  if (requested !== undefined) {
    const id = Number(requested);
    return requested === null || requested === '' || !Number.isInteger(id) || id <= 0 ? null : id;
  }
  const row = await db.get(
    `SELECT v.id FROM settings s JOIN vat_rates v ON v.id = CAST(s.value AS INTEGER)
     WHERE s.key = ? AND v.is_active = 1`,
    [DEFAULT_ID_KEY],
  );
  return row ? Number(row.id) : null;
}

module.exports = { SEEDED_KEY, DEFAULT_ID_KEY, configuredVatRate, ensureDefaultVatRate, vatRateIdForNewProduct };
