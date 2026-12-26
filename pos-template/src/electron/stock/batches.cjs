/**
 * Batch numbers and expiry dates (licence module `serial-batch`; page src/pages/stock/Batches.jsx).
 *
 * A batch is a part of a product's stock that came with a number or a date. Nothing marks a
 * product as « followed »: one has batches when somebody entered some, and what has none is
 * simply « sans lot ». So the batches of a product never hold more than its stock:
 *
 *   - a sale takes the one that expires first, never one that has expired, and remembers which
 *     (`sale_item_batches`), so a recalled batch leads to its customers; a return puts the
 *     units back where they came from;
 *   - any other way out (a count, a correction) takes the units without a batch first, then the
 *     batches, the first to expire first: `settleBatches`, after every movement;
 *   - an expired batch stays in the stock until somebody takes it out, as a loss.
 *
 * A date is good until its evening, in the shop's own time.
 */
const { tr } = require('../i18n/index.cjs');
const { SaleRefusal } = require('../sales/saleRefusal.cjs');
const { fitsUnit, measureOf, quantityText, roundQuantity } = require('./units.cjs');
const { moveStock } = require('./stockLevel.cjs');
const { StockRefusal } = require('./stockRefusal.cjs');

const BATCH_SCHEMA = Object.freeze([
  `CREATE TABLE IF NOT EXISTS product_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    number TEXT NOT NULL DEFAULT '',
    expires_on TEXT DEFAULT NULL,
    quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
    received DECIMAL(12,3) NOT NULL DEFAULT 0,
    user_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sale_item_batches (
    sale_item_id INTEGER NOT NULL,
    batch_id INTEGER NOT NULL,
    quantity DECIMAL(12,3) NOT NULL,
    returned DECIMAL(12,3) NOT NULL DEFAULT 0,
    PRIMARY KEY (sale_item_id, batch_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_product_batches_product ON product_batches(product_id)',
  'CREATE INDEX IF NOT EXISTS idx_sale_item_batches_batch ON sale_item_batches(batch_id)',
  'ALTER TABLE purchase_items ADD COLUMN batch_id INTEGER DEFAULT NULL',
]);

const WARNING_KEY = 'batchWarningDays';
const WARNING_DAYS = 30;
/** The first to expire first; no date last. */
const ORDER = 'ORDER BY expires_on IS NULL, expires_on, id';
const refuse = (code, message) => { throw new StockRefusal(code, message); };
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const isManaged = (value) => !(value === 0 || value === false || value === '0');

const todayOf = async (get) => (await get("SELECT DATE('now', 'localtime') AS day", [])).day;
const openBatches = (all, productId) => all(`SELECT * FROM product_batches WHERE product_id = ? AND quantity > 0 ${ORDER}`, [productId]);
const sumOf = (rows) => roundQuantity(rows.reduce((sum, row) => sum + row.quantity, 0));
const setQuantity = (run, id, quantity) => run('UPDATE product_batches SET quantity = ? WHERE id = ?', [roundQuantity(quantity), id]);

/** { number, expiresOn } as they are written down, or null when neither is given. */
function readBatch(raw) {
  const number = text(raw?.number, 60);
  const expiresOn = text(raw?.expiresOn, 10) || null;
  if (expiresOn && (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(expiresOn)))) refuse('invalid-date', tr('Date de péremption incorrecte'));
  return number || expiresOn ? { number, expiresOn } : null;
}

/** Puts units in a batch, new or already there (same number, same date). The stock moves apart. */
async function addToBatch({ run, get }, { productId, number, expiresOn, quantity, userName = '' }) {
  const known = await get('SELECT id FROM product_batches WHERE product_id = ? AND number = ? COLLATE NOCASE AND expires_on IS ?', [productId, number, expiresOn]);
  if (known) {
    await run('UPDATE product_batches SET quantity = ROUND(quantity + ?, 3), received = ROUND(received + ?, 3) WHERE id = ?', [quantity, quantity, known.id]);
    return known.id;
  }
  const { lastID } = await run('INSERT INTO product_batches (product_id, number, expires_on, quantity, received, user_name) VALUES (?, ?, ?, ?, ?, ?)', [productId, number, expiresOn, quantity, quantity, userName]);
  return lastID;
}

/** Units that never came (a cancelled delivery) leave their batch. */
const takeBack = ({ run }, batchId, quantity) => run('UPDATE product_batches SET quantity = MAX(0, ROUND(quantity - ?, 3)), received = MAX(0, ROUND(received - ?, 3)) WHERE id = ?', [quantity, quantity, batchId]);

/** After any movement: the batches never hold more than there is. */
async function settleBatches({ run, get, all }, productId) {
  const rows = await openBatches(all, productId);
  if (rows.length === 0) return;
  let over = roundQuantity(sumOf(rows) - Math.max(0, Number((await get('SELECT stock FROM products WHERE id = ?', [productId]))?.stock) || 0));
  for (const row of rows) {
    if (over <= 0) break;
    const part = Math.min(over, row.quantity);
    await setQuantity(run, row.id, row.quantity - part);
    over = roundQuantity(over - part);
  }
}

/**
 * Chooses the batches of units being sold, before they leave the stock. Refuses to go into the
 * expired ones, unless `lenient` (an ingredient). `saleItemId`: the line that keeps the trace, if any.
 */
async function takeForSale({ run, get, all }, { productId, name, quantity, stock, unit, saleItemId = null, lenient = false }) {
  const rows = await openBatches(all, productId);
  if (rows.length === 0) return;
  const today = await todayOf(get);
  const expired = rows.filter((row) => row.expires_on && row.expires_on < today);
  const good = roundQuantity(stock - sumOf(expired));
  if (!lenient && expired.length > 0 && good < quantity) {
    throw new SaleRefusal('expired-stock', tr('Vente refusée: « {name} » est périmé ({v} encore bon{v2}). Retirez le lot périmé dans Stock, Lots et dates.', { name, v: quantityText(Math.max(0, good), unit), v2: measureOf(unit) || good <= 1 ? '' : 's' }), { productId: String(productId), available: good });
  }
  let left = quantity;
  for (const row of rows) {
    if (left <= 0) break;
    if (expired.includes(row)) continue;
    const part = Math.min(left, row.quantity);
    await setQuantity(run, row.id, row.quantity - part);
    if (saleItemId) {
      await run(`INSERT INTO sale_item_batches (sale_item_id, batch_id, quantity) VALUES (?, ?, ?)
        ON CONFLICT(sale_item_id, batch_id) DO UPDATE SET quantity = ROUND(quantity + excluded.quantity, 3)`, [saleItemId, row.id, part]);
    }
    left = roundQuantity(left - part);
  }
}

/** Returned units go back in the batches they were sold from; the rest has none. */
async function returnToBatches({ run, all }, { saleItemId, productId, quantity }) {
  let left = quantity;
  const taken = await all(`SELECT s.batch_id, s.quantity - s.returned AS open FROM sale_item_batches s JOIN product_batches b ON b.id = s.batch_id
    WHERE s.sale_item_id = ? AND b.product_id = ? AND s.quantity > s.returned ORDER BY b.expires_on IS NULL DESC, b.expires_on DESC`, [saleItemId, productId]);
  for (const row of taken) {
    if (left <= 0) break;
    const part = Math.min(left, row.open);
    await run('UPDATE sale_item_batches SET returned = ROUND(returned + ?, 3) WHERE sale_item_id = ? AND batch_id = ?', [part, saleItemId, row.batch_id]);
    await run('UPDATE product_batches SET quantity = ROUND(quantity + ?, 3) WHERE id = ?', [part, row.batch_id]);
    left = roundQuantity(left - part);
  }
}

/** productId (text) -> units that have expired: the till does not offer them. */
async function expiredUnits(db) {
  const rows = await db.getData("SELECT product_id, SUM(quantity) AS units FROM product_batches WHERE quantity > 0 AND expires_on < DATE('now', 'localtime') GROUP BY product_id", []);
  return new Map((rows || []).map((row) => [String(row.product_id), roundQuantity(row.units)]));
}

/** The batches there are, the first to expire first, and what has none. */
async function listBatches(db) {
  const [rows, setting] = await Promise.all([
    db.getData(
      `SELECT b.*, p.name, p.unit, p.family, p.cost_price, CAST(JULIANDAY(b.expires_on) - JULIANDAY(DATE('now', 'localtime')) AS INTEGER) AS days_left
       FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.quantity > 0 ORDER BY b.expires_on IS NULL, b.expires_on, p.name COLLATE NOCASE, b.id`, []),
    db.getRow('SELECT value FROM settings WHERE key = ?', [WARNING_KEY]),
  ]);
  const days = Number(setting?.value);
  return {
    warningDays: Number.isInteger(days) && days > 0 ? days : WARNING_DAYS,
    batches: (rows || []).map((row) => ({
      id: row.id, productId: String(row.product_id), name: row.name, family: row.family || '', number: row.number || '', expiresOn: row.expires_on, daysLeft: row.expires_on ? row.days_left : null,
      quantity: row.quantity, costCents: Math.round((Number(row.cost_price) || 0) * 100), ...(measureOf(row.unit) ? { unit: measureOf(row.unit).unit } : {}),
    })),
  };
}

const batchRow = async (get, id) => (await get('SELECT b.*, p.name, p.unit, p.stock, p.manage_stock FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.id = ?', [Number(id) || 0])) ?? refuse('no-batch', tr('Lot introuvable'));

/**
 * A batch entered by hand: units already on the shelf, or (`arrival`) that arrive now. With an
 * `id`, its number and its date are corrected.
 */
async function saveBatch(db, author, sent) {
  const batch = readBatch(sent) ?? refuse('empty', tr('Indiquez un numéro de lot ou une date de péremption'));
  return db.runTransaction(async (tx) => {
    if (sent.id) {
      const row = await batchRow(tx.get, sent.id);
      const twin = await tx.get('SELECT id FROM product_batches WHERE product_id = ? AND number = ? COLLATE NOCASE AND expires_on IS ? AND id <> ?', [row.product_id, batch.number, batch.expiresOn, row.id]);
      if (twin) refuse('duplicate', tr('Ce produit a déjà un lot avec ce numéro et cette date'));
      await tx.run('UPDATE product_batches SET number = ?, expires_on = ? WHERE id = ?', [batch.number, batch.expiresOn, row.id]);
      return { id: row.id };
    }
    const product = await tx.get('SELECT id, name, unit, stock, manage_stock FROM products WHERE id = ?', [Number(sent.productId) || 0]) ?? refuse('unknown-product', tr('Choisissez un produit'));
    if (!isManaged(product.manage_stock)) refuse('not-managed', tr('Le stock de « {name} » n\'est pas suivi', { name: product.name }));
    const quantity = Number(sent.quantity);
    if (!(quantity > 0) || quantity > 100000 || !fitsUnit(quantity, product.unit)) refuse('invalid-quantity', tr('Quantité invalide'));
    if (sent.arrival) {
      await moveStock(tx, { productId: product.id, delta: quantity, type: 'in', reason: `Arrivage${batch.number ? `, lot ${batch.number}` : ''}`, reference: 'LOT', userName: author.name });
    } else {
      const free = roundQuantity((product.stock || 0) - sumOf(await openBatches(tx.all, product.id)));
      if (quantity > free) refuse('too-many', tr('Il n\'y a que {v} de « {name} » sans lot en stock', { v: quantityText(Math.max(0, free), product.unit), name: product.name }));
    }
    const id = await addToBatch(tx, { productId: product.id, ...batch, quantity, userName: author.name });
    await settleBatches(tx, product.id);
    return { id };
  });
}

/** Expired or recalled units leave the shop, as a loss. */
async function removeUnits(db, author, sent) {
  return db.runTransaction(async (tx) => {
    const row = await batchRow(tx.get, sent?.id);
    const quantity = Number(sent.quantity);
    if (!(quantity > 0) || !fitsUnit(quantity, row.unit)) refuse('invalid-quantity', tr('Quantité invalide'));
    if (quantity > row.quantity) refuse('too-many', tr('Ce lot n\'a plus que {quantity}', { quantity: quantityText(row.quantity, row.unit) }));
    await setQuantity(tx.run, row.id, row.quantity - quantity);
    const expired = row.expires_on && row.expires_on < await todayOf(tx.get);
    await moveStock(tx, { productId: row.product_id, delta: -quantity, type: 'waste', reason: `${expired ? 'Périmé' : 'Lot retiré'}${row.number ? ` (lot ${row.number})` : ''}`, reference: `LOT-${row.id}`, userName: author.name });
    return {};
  });
}

/** Where a batch came from and who bought it. `number`: as it is printed on the box. */
async function traceBatch(db, rawNumber) {
  const number = text(rawNumber, 60);
  if (!number) refuse('empty', tr('Tapez un numéro de lot'));
  const batches = await db.getData('SELECT b.*, p.name, p.unit FROM product_batches b LEFT JOIN products p ON p.id = b.product_id WHERE b.number = ? COLLATE NOCASE ORDER BY b.id', [number]);
  if (!batches?.length) refuse('no-batch', tr('Aucun lot ne porte le numéro « {number} »', { number }));
  const marks = batches.map(() => '?').join(',');
  const ids = batches.map((batch) => batch.id);
  const [sales, deliveries] = await Promise.all([
    db.getData(`SELECT t.batch_id, t.quantity, t.returned, s.receipt_number, s.created_at, COALESCE(c.name, s.contact_name) AS customer, COALESCE(c.phone, s.contact_phone) AS phone
      FROM sale_item_batches t JOIN sale_items i ON i.id = t.sale_item_id JOIN sales s ON s.id = i.sale_id LEFT JOIN customers c ON c.id = s.customer_id
      WHERE t.batch_id IN (${marks}) ORDER BY s.id DESC LIMIT 2000`, ids),
    db.getData(`SELECT i.batch_id, i.quantity, p.supplier_name, p.purchase_date, p.reference FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id
      WHERE i.batch_id IN (${marks}) AND p.status <> 'cancelled' ORDER BY p.id`, ids),
  ]);
  return {
    batches: batches.map((batch) => ({
      id: batch.id, name: batch.name || tr('Produit supprimé'), number: batch.number, expiresOn: batch.expires_on, received: batch.received, left: batch.quantity, enteredAt: batch.created_at, ...(measureOf(batch.unit) ? { unit: measureOf(batch.unit).unit } : {}),
      deliveries: deliveries.filter((row) => row.batch_id === batch.id).map((row) => ({ supplier: row.supplier_name, date: row.purchase_date, reference: row.reference || '', quantity: row.quantity })),
      sales: sales.filter((row) => row.batch_id === batch.id).map((row) => ({ receipt: row.receipt_number, at: row.created_at, customer: row.customer || '', phone: row.phone || '', quantity: row.quantity, returned: row.returned })),
    })),
  };
}

async function saveWarningDays(db, value) {
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 365) refuse('invalid-days', tr('Indiquez un nombre de jours, de 1 à 365'));
  await db.runQuery('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP', [WARNING_KEY, String(days)]);
  return { warningDays: days };
}

module.exports = { BATCH_SCHEMA, readBatch, addToBatch, takeBack, settleBatches, takeForSale, returnToBatches, expiredUnits, listBatches, saveBatch, removeUnits, traceBatch, saveWarningDays };
