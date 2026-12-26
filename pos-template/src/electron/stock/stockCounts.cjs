/**
 * Counting the shop (« inventaire »): every licence has it.
 *
 * One count is open at a time and every figure is saved as it is typed, so it can be left
 * and taken up again the next day. The shop may keep selling meanwhile: each line remembers
 * the stock at the moment it was counted (`expected`), and closing moves the stock by the
 * DIFFERENCE, never to the counted figure, so what was sold since stays sold.
 * Nothing moves before it is closed; what was not counted is left alone unless the owner
 * asks for it to become zero.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { fitsUnit, measureOf, roundQuantity } = require('./units.cjs');
const { moveStock } = require('./stockLevel.cjs');
const { StockRefusal } = require('./stockRefusal.cjs');

const MAX_QUANTITY = 100000;
// A size taken away (on_sale 0) is no longer on the shelf.
const MANAGED = 'COALESCE(manage_stock, 1) <> 0 AND COALESCE(on_sale, 1) <> 0';
const FAMILY = "COALESCE(NULLIF(family, ''), category, '')";
const refuse = (code, message) => { throw new StockRefusal(code, message); };

const openRow = (get) => get("SELECT * FROM stock_counts WHERE status = 'open' ORDER BY id DESC LIMIT 1", []);
const needOpen = async (get) => (await openRow(get)) ?? refuse('no-count', tr('Aucun inventaire n\'est en cours'));
/** The products a count covers: those followed in stock, of one family when it names one. */
const scopeOf = (family) => (family ? { sql: `${MANAGED} AND ${FAMILY} = ?`, params: [family] } : { sql: MANAGED, params: [] });

async function startCount(db, author, sentFamily) {
  const family = typeof sentFamily === 'string' ? sentFamily.trim().slice(0, 120) : '';
  return db.runTransaction(async ({ run, get }) => {
    if (await openRow(get)) refuse('count-open', tr('Un inventaire est déjà en cours'));
    const { sql, params } = scopeOf(family);
    if ((await get(`SELECT COUNT(*) AS n FROM products WHERE ${sql}`, params)).n === 0) refuse('empty', tr('Aucun produit suivi en stock à compter'));
    const { lastID } = await run('INSERT INTO stock_counts (family, user_name) VALUES (?, ?)', [family, author.name]);
    return { id: lastID };
  });
}

/**
 * One product's figure. `add`: units found more of it (a scan); the stock read the first
 * time stands. `quantity`: the whole figure typed, compared to the stock now; null: not counted.
 */
async function setCounted(db, { productId, quantity, add } = {}) {
  return db.runTransaction(async ({ run, get }) => {
    const count = await needOpen(get);
    const { sql, params } = scopeOf(count.family);
    const product = await get(`SELECT id, name, stock, cost_price, unit FROM products WHERE id = ? AND ${sql}`, [Number(productId), ...params]);
    if (!product) refuse('not-in-count', count.family ? tr('Ce produit n\'est pas dans la famille « {family} »', { family: count.family }) : tr('Ce produit n\'est pas suivi en stock'));
    const key = [count.id, product.id];
    if (quantity === null) {
      await run('DELETE FROM stock_count_items WHERE count_id = ? AND product_id = ?', key);
      return { productId: String(product.id), counted: null, expected: product.stock || 0 };
    }
    const line = await get('SELECT counted, expected FROM stock_count_items WHERE count_id = ? AND product_id = ?', key);
    const adding = add !== undefined;
    const counted = adding ? roundQuantity((line?.counted ?? 0) + Number(add)) : Number(quantity);
    if (!fitsUnit(counted, product.unit) || counted < 0 || counted > MAX_QUANTITY) refuse('invalid-quantity', tr('Quantité invalide'));
    const expected = adding && line ? line.expected : product.stock || 0;
    await run('INSERT OR REPLACE INTO stock_count_items (count_id, product_id, product_name, counted, expected, unit_cost) VALUES (?, ?, ?, ?, ?, ?)',
      [...key, product.name, counted, expected, product.cost_price || 0]);
    return { productId: String(product.id), counted, expected };
  });
}

/** The open count with every product it covers; null when none is open. */
async function currentCount(db) {
  const [count] = await db.getData("SELECT * FROM stock_counts WHERE status = 'open' ORDER BY id DESC LIMIT 1", []);
  if (!count) return null;
  const { sql, params } = scopeOf(count.family);
  const products = await db.getData(`SELECT id, name, ${FAMILY} AS shelf, barcode, stock, cost_price, unit FROM products WHERE ${sql} ORDER BY shelf COLLATE NOCASE, name COLLATE NOCASE`, params);
  const items = new Map((await db.getData('SELECT product_id, counted, expected FROM stock_count_items WHERE count_id = ?', [count.id])).map((item) => [item.product_id, item]));
  return {
    id: count.id, family: count.family || '', startedAt: count.created_at, by: count.user_name || '',
    products: products.map((row) => ({
      id: String(row.id), name: row.name, family: row.shelf, barcode: row.barcode || '', ...(measureOf(row.unit) ? { unit: measureOf(row.unit).unit } : {}), costCents: centsFromDb(row.cost_price),
      counted: items.get(row.id)?.counted ?? null, expected: items.get(row.id)?.expected ?? (row.stock || 0),
    })),
  };
}

async function cancelCount(db) {
  return db.runTransaction(async ({ run, get }) => {
    const count = await needOpen(get);
    await run('DELETE FROM stock_count_items WHERE count_id = ?', [count.id]);
    await run('DELETE FROM stock_counts WHERE id = ?', [count.id]);
    return {};
  });
}

/** Corrects the stock by the differences and keeps the result. */
async function closeCount(db, author, zeroMissing = false) {
  return db.runTransaction(async ({ run, get, all }) => {
    const count = await needOpen(get);
    if (zeroMissing) {
      const { sql, params } = scopeOf(count.family);
      await run(
        `INSERT INTO stock_count_items (count_id, product_id, product_name, counted, expected, unit_cost)
         SELECT ?, id, name, 0, COALESCE(stock, 0), COALESCE(cost_price, 0) FROM products
         WHERE ${sql} AND id NOT IN (SELECT product_id FROM stock_count_items WHERE count_id = ?)`, [count.id, ...params, count.id]);
    }
    const items = await all('SELECT * FROM stock_count_items WHERE count_id = ?', [count.id]);
    if (items.length === 0) refuse('empty', tr('Aucun produit n\'a été compté'));
    let missing = 0;
    let surplus = 0;
    let valueCents = 0;
    for (const item of items) {
      const delta = roundQuantity(item.counted - item.expected);
      if (delta === 0) continue;
      if (delta < 0) missing -= delta; else surplus += delta;
      valueCents += Math.round(delta * centsFromDb(item.unit_cost));
      if (await get('SELECT id FROM products WHERE id = ?', [item.product_id])) {
        await moveStock({ run, get, all }, { productId: item.product_id, delta, type: 'correction', reason: 'Inventaire', reference: `INVENTAIRE-${count.id}`, userName: author.name });
      }
    }
    missing = roundQuantity(missing);
    surplus = roundQuantity(surplus);
    await run("UPDATE stock_counts SET status = 'done', closed_at = CURRENT_TIMESTAMP, closed_by = ?, counted = ?, missing = ?, surplus = ?, difference_value = ? WHERE id = ?",
      [author.name, items.length, missing, surplus, valueCents / 100, count.id]);
    return { id: count.id, counted: items.length, missing, surplus, valueCents };
  });
}

/** The counts done, the latest first, each with what differed. */
async function listCounts(db, limit = 50) {
  const rows = await db.getData("SELECT * FROM stock_counts WHERE status = 'done' ORDER BY id DESC LIMIT ?", [limit]);
  const items = rows.length > 0
    ? await db.getData(`SELECT i.*, p.unit FROM stock_count_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.counted <> i.expected AND i.count_id IN (${rows.map(() => '?').join(',')}) ORDER BY product_name COLLATE NOCASE`, rows.map((row) => row.id)) : [];
  return rows.map((row) => ({
    id: row.id, family: row.family || '', closedAt: row.closed_at, by: row.closed_by || '',
    counted: row.counted, missing: row.missing, surplus: row.surplus, valueCents: centsFromDb(row.difference_value),
    differences: items.filter((item) => item.count_id === row.id).map((item) => ({
      productId: String(item.product_id), name: item.product_name, ...(measureOf(item.unit) ? { unit: measureOf(item.unit).unit } : {}), counted: item.counted, expected: item.expected, costCents: centsFromDb(item.unit_cost),
    })),
  }));
}

const COUNT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stock_counts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    user_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME DEFAULT NULL,
    closed_by TEXT DEFAULT NULL,
    counted INTEGER DEFAULT 0,
    missing INTEGER DEFAULT 0,
    surplus INTEGER DEFAULT 0,
    difference_value DECIMAL(10,2) DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS stock_count_items (
    count_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    counted INTEGER NOT NULL,
    expected INTEGER NOT NULL DEFAULT 0,
    unit_cost DECIMAL(10,2) DEFAULT 0,
    PRIMARY KEY (count_id, product_id)
  )`,
];

module.exports = { COUNT_SCHEMA, startCount, setCounted, currentCount, cancelCount, closeCount, listCounts };
