/**
 * Sizes and colours of an item (licence module `variants`).
 *
 * Each one is a product of its own, with its price, its stock and its barcode, whose
 * `parent_id` names the item: sales, returns, deliveries, counts and the dashboards work on
 * it like on any product. The item itself is what the till shows; it holds no stock
 * (manage_stock 0) and is never sold (sales/pricing.cjs refuses it): the cashier picks one.
 *
 * A size taken away that was sold once is kept for its past sales, off sale (on_sale 0),
 * and comes back as it was when the owner adds it again.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { moveStock } = require('./stockLevel.cjs');
const { StockRefusal } = require('./stockRefusal.cjs');

const MAX_VARIANTS = 200;
const MAX_QUANTITY = 100000;
const MAX_CENTS = 99999999;
const refuse = (code, message) => { throw new StockRefusal(code, message); };

/** Sellable products only: not an item that has sizes, nor a size taken away. `p` is the table's alias. */
const isItemSql = (p) => `EXISTS (SELECT 1 FROM products child WHERE child.parent_id = ${p}.id AND COALESCE(child.on_sale, 1) <> 0)`;
const SHELF_SQL = (p) => `(NOT ${isItemSql(p)} AND NOT (${p}.parent_id IS NOT NULL AND COALESCE(${p}.on_sale, 1) = 0))`;

const VARIANT_SCHEMA = [
  'ALTER TABLE products ADD COLUMN parent_id INTEGER DEFAULT NULL',
  'ALTER TABLE products ADD COLUMN size TEXT DEFAULT NULL',
  'ALTER TABLE products ADD COLUMN color TEXT DEFAULT NULL',
  'ALTER TABLE products ADD COLUMN variant_position INTEGER DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_products_parent ON products(parent_id)',
];

const word = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
const keyOf = (size, color) => `${word(size).toLowerCase()}|${word(color).toLowerCase()}`;
/** « M / Noir » */
const variantLabel = (size, color) => [word(size), word(color)].filter(Boolean).join(' / ');
const variantName = (item, size, color) => `${item} - ${variantLabel(size, color)}`;

function cleanVariant(raw) {
  const size = word(raw?.size);
  const color = word(raw?.color);
  const label = variantLabel(size, color);
  if (!label) refuse('invalid', tr('Chaque ligne a besoin d\'une taille ou d\'une couleur'));
  const cents = (value, what) => {
    const number = Number(value ?? 0);
    if (!Number.isInteger(number) || number < 0 || number > MAX_CENTS) refuse('invalid-amount', tr('« {label} » : {what} invalide', { label, what }));
    return number;
  };
  const units = (value, what) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0 || number > MAX_QUANTITY) refuse('invalid-quantity', tr('« {label} » : {what} invalide', { label, what }));
    return number;
  };
  const priceCents = cents(raw.priceCents, tr('prix'));
  if (priceCents === 0) refuse('invalid-amount', tr('« {label} » : donnez un prix', { label }));
  return {
    size, color, label, priceCents,
    costCents: cents(raw.costCents, tr('prix d\'achat')),
    minStock: units(raw.minStock ?? 0, tr('stock minimum')),
    // Left out: the stock is not touched (a sale may have moved it since the list was read).
    stock: raw.stock === undefined || raw.stock === null ? null : units(raw.stock, 'stock'),
    barcode: String(raw.barcode ?? '').trim().slice(0, 60) || null,
  };
}

const SHARED = ['category', 'family', 'supplier', 'unit', 'vat_rate_id', 'price_type', 'requires_kitchen', 'preparation_department', 'preparation_time'];

/** Sets one product's stock to `target`, with its movement. */
const setStock = async (tx, productId, target, reason, userName) => {
  const { stock } = await tx.get('SELECT stock FROM products WHERE id = ?', [productId]);
  const delta = target - (Number(stock) || 0);
  if (delta !== 0) await moveStock(tx, { productId, delta, type: delta > 0 ? 'in' : 'out', reason, reference: 'TAILLES', userName });
};

/**
 * Writes the sizes of an item inside the caller's transaction.
 * `keep`: those left out stay as they are (the import adds sizes, it removes none).
 */
async function writeVariants(tx, item, rawVariants, userName, { keep = false } = {}) {
  const { run, get, all } = tx;
  const wanted = (Array.isArray(rawVariants) ? rawVariants : []).map(cleanVariant);
  if (wanted.length > MAX_VARIANTS) refuse('too-many', `${MAX_VARIANTS} tailles et couleurs au plus`);
  const seen = new Set();
  const codes = new Set(item.barcode ? [item.barcode] : []);
  for (const variant of wanted) {
    const key = keyOf(variant.size, variant.color);
    if (seen.has(key)) refuse('duplicate', tr('« {label} » est deux fois dans la liste', { label: variant.label }));
    seen.add(key);
    if (variant.barcode && codes.has(variant.barcode)) refuse('barcode-used', tr('Le code-barres {barcode} est utilisé deux fois', { barcode: variant.barcode }));
    if (variant.barcode) codes.add(variant.barcode);
  }

  const known = new Map((await all('SELECT id, size, color, stock, on_sale FROM products WHERE parent_id = ?', [item.id])).map((row) => [keyOf(row.size, row.color), row]));
  if (!keep) {
    for (const [key, row] of known) {
      if (seen.has(key) || Number(row.on_sale) === 0) continue;
      await setStock(tx, row.id, 0, 'Taille ou couleur retirée', userName);
      // Its barcode is free for another product; its past sales keep its name.
      await run('UPDATE products SET on_sale = 0, barcode = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
    }
  }
  // Codes that change places (S <-> M) would meet the unique index halfway.
  for (const key of seen) if (known.has(key)) await run('UPDATE products SET barcode = NULL WHERE id = ?', [known.get(key).id]);

  for (const [position, variant] of wanted.entries()) {
    if (variant.barcode) {
      const other = await get('SELECT name FROM products WHERE barcode = ?', [variant.barcode]);
      if (other) refuse('barcode-used', tr('Le code-barres {barcode} est déjà celui de « {name} »', { barcode: variant.barcode, name: other.name }));
    }
    const row = known.get(keyOf(variant.size, variant.color));
    const shared = SHARED.map((column) => item[column] ?? null);
    const own = [variantName(item.name, variant.size, variant.color), variant.size || null, variant.color || null, variant.priceCents / 100, variant.costCents / 100, variant.minStock, variant.barcode, position];
    let id = row?.id;
    if (id) {
      await run(
        `UPDATE products SET name = ?, size = ?, color = ?, price = ?, cost_price = ?, min_stock = ?, barcode = ?, variant_position = ?,
                ${SHARED.map((column) => `${column} = ?`).join(', ')}, on_sale = 1, manage_stock = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [...own, ...shared, id]);
    } else {
      id = (await run(
        `INSERT INTO products (name, size, color, price, cost_price, min_stock, barcode, variant_position, ${SHARED.join(', ')}, stock, manage_stock, description, parent_id)
         VALUES (${[...own, ...shared].map(() => '?').join(', ')}, 0, 1, '', ?)`,
        [...own, ...shared, item.id])).lastID;
    }
    if (variant.stock !== null) await setStock(tx, id, variant.stock, row ? 'Correction (tailles et couleurs)' : 'Stock de départ', userName);
  }

  const { n } = await get('SELECT COUNT(*) AS n FROM products WHERE parent_id = ? AND COALESCE(on_sale, 1) <> 0', [item.id]);
  if (n > 0) {
    // What was on the item itself is now counted size by size.
    await setStock(tx, item.id, 0, 'Réparti par taille et couleur', userName);
    await run('UPDATE products SET manage_stock = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [item.id]);
  } else if (known.size > 0) {
    await run('UPDATE products SET manage_stock = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [item.id]);
  }
  return { count: n };
}

/** The till's rows: sizes in the owner's order, and the items that have some marked. */
function saleableRows(rows) {
  const items = new Set(rows.map((row) => row.parent_id).filter(Boolean));
  return rows
    .map((row) => (items.has(row.id) ? { ...row, hasVariants: true } : row))
    .sort((a, b) => (a.parent_id && a.parent_id === b.parent_id ? (a.variant_position || 0) - (b.variant_position || 0) : 0));
}

/** { productId, variants: [{ size, color, priceCents, costCents, minStock, barcode, stock? }] }: the whole list. */
async function saveVariants(databaseManager, asked, author) {
  return databaseManager.runTransaction(async (tx) => {
    const item = await tx.get('SELECT * FROM products WHERE id = ?', [Number(asked?.productId) || 0]);
    if (!item) refuse('unknown-product', tr('Article introuvable'));
    if (item.parent_id) refuse('invalid', tr('« {name} » est déjà une taille d\'un autre article', { name: item.name }));
    const menu = await tx.get("SELECT 1 AS yes FROM product_option_groups l JOIN option_groups g ON g.id = l.group_id WHERE l.product_id = ? AND g.kind = 'menu'", [item.id]);
    if (menu) refuse('invalid', tr('« {name} » est un menu : il n\'a pas de tailles', { name: item.name }));
    return { productId: item.id, ...(await writeVariants(tx, item, asked.variants, author?.name || '')) };
  });
}

/**
 * The item's form was saved: its sizes follow its name, family, VAT… and its price when
 * theirs was the same. `before` is the item as it was.
 */
async function followItem({ run, get, all }, before) {
  const item = await get('SELECT * FROM products WHERE id = ?', [before.id]);
  const children = await all('SELECT id, size, color, price, cost_price FROM products WHERE parent_id = ?', [before.id]);
  if (!item || children.length === 0) return;
  for (const child of children) {
    const same = (column) => centsFromDb(child[column]) === centsFromDb(before[column]);
    await run(
      `UPDATE products SET name = ?, price = ?, cost_price = ?, ${SHARED.map((column) => `${column} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [variantName(item.name, child.size, child.color), same('price') ? item.price : child.price, same('cost_price') ? item.cost_price : child.cost_price,
        ...SHARED.map((column) => item[column] ?? null), child.id]);
  }
  const live = await get('SELECT COUNT(*) AS n FROM products WHERE parent_id = ? AND COALESCE(on_sale, 1) <> 0', [before.id]);
  if (live.n > 0) await run('UPDATE products SET stock = 0, manage_stock = 0 WHERE id = ?', [before.id]);
}

module.exports = { VARIANT_SCHEMA, SHELF_SQL, isItemSql, keyOf, variantLabel, saleableRows, writeVariants, saveVariants, followItem };
