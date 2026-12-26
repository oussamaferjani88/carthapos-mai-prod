/**
 * Supplier deliveries and what the shop owes (licence module `suppliers`).
 *
 * A delivery (`purchases` + `purchase_items`) puts its units on the shelf, with one
 * 'purchase' movement per product, and makes the price paid the product's cost. It is never
 * edited: a wrong one is cancelled, which takes the units back off, and entered again.
 *
 * What is owed is never stored: deliveries less payments. A payment names its delivery; one
 * whose delivery was cancelled stays with the supplier as a credit, used on the oldest
 * unpaid delivery. A payment in cash from the till leaves the open shift (`shifts.paid_out`),
 * so the drawer still balances when it is closed.
 */

const { tr } = require('../i18n/index.cjs');
const { fitsUnit, measureOf, quantityText } = require('./units.cjs');
const { centsFromDb } = require('../money.cjs');
const { moveStock } = require('./stockLevel.cjs');
const { StockRefusal } = require('./stockRefusal.cjs');
const { syncRecipes } = require('../production/recipes.cjs');
const { addToBatch, readBatch, takeBack } = require('./batches.cjs');

const MAX_LINES = 300;
const MAX_QUANTITY = 100000;
const MAX_CENTS = 100000000;
/** `till`: the open shift's cash; `cash`: the owner's own. */
const PAYMENT_METHODS = ['till', 'cash', 'card', 'transfer', 'cheque'];

const refuse = (code, message) => { throw new StockRefusal(code, message); };

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const idOf = (value) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);
const cents = (value, name) => {
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < 0 || amount > MAX_CENTS) refuse('invalid-amount', `${name} invalide`);
  return amount;
};
const isManaged = (value) => !(value === 0 || value === false || value === '0');

/** The delivery's day (the shop's own), never in the future; today by default. */
async function dayOf(tx, value) {
  const { today } = await tx.get("SELECT DATE('now', 'localtime') AS today");
  const day = text(value, 10);
  if (!day) return today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || day > today) refuse('invalid-date', tr('Date de réception invalide'));
  return day;
}

/** Deliveries with what is left to pay on each: its own payments, then the supplier's credits, oldest first. */
async function withDue(all, supplierId = null) {
  const where = supplierId ? 'WHERE supplier_id = ?' : '';
  const params = supplierId ? [supplierId] : [];
  const deliveries = await all(`SELECT * FROM purchases ${where} ORDER BY purchase_date, id`, params);
  const payments = await all(`SELECT supplier_id, purchase_id, amount FROM supplier_payments ${where}`, params);
  const own = new Map();
  const credit = new Map();
  for (const payment of payments) {
    const [map, key] = payment.purchase_id ? [own, payment.purchase_id] : [credit, payment.supplier_id];
    map.set(key, (map.get(key) || 0) + centsFromDb(payment.amount));
  }
  return deliveries.map((delivery) => {
    const totalCents = centsFromDb(delivery.total);
    if (delivery.status === 'cancelled') return { ...delivery, totalCents, dueCents: 0 };
    const left = totalCents - (own.get(delivery.id) || 0);
    const used = Math.min(left, credit.get(delivery.supplier_id) || 0);
    credit.set(delivery.supplier_id, (credit.get(delivery.supplier_id) || 0) - used);
    return { ...delivery, totalCents, dueCents: left - used };
  });
}

/** supplierId -> { owedCents (negative: a credit), boughtCents, deliveries, lastDate }. */
async function supplierAccounts(db) {
  const [bought, paid] = await Promise.all([
    db.getData("SELECT supplier_id, SUM(CAST(ROUND(total * 100) AS INTEGER)) AS cents, COUNT(*) AS n, MAX(purchase_date) AS last FROM purchases WHERE status = 'received' GROUP BY supplier_id", []),
    db.getData('SELECT supplier_id, SUM(CAST(ROUND(amount * 100) AS INTEGER)) AS cents FROM supplier_payments GROUP BY supplier_id', []),
  ]);
  const accounts = {};
  const of = (id) => (accounts[id] ??= { owedCents: 0, boughtCents: 0, deliveries: 0, lastDate: null });
  for (const row of bought) Object.assign(of(row.supplier_id), { owedCents: row.cents, boughtCents: row.cents, deliveries: row.n, lastDate: row.last });
  for (const row of paid) of(row.supplier_id).owedCents -= row.cents;
  return accounts;
}

/** Money given to a supplier, inside the caller's transaction. */
async function payInto(tx, author, { supplierId, purchaseId, amountCents, method }) {
  if (!PAYMENT_METHODS.includes(method)) refuse('invalid-method', tr('Choisissez un moyen de paiement'));
  let shiftId = null;
  if (method === 'till') {
    const shift = await tx.get("SELECT id, opening_float, cash_sales, paid_out FROM shifts WHERE status = 'open' AND user_id = ? ORDER BY opened_at DESC LIMIT 1", [author.id]);
    if (!shift) refuse('register-closed', tr('Votre caisse est fermée : ouvrez-la d\'abord, ou choisissez un autre moyen de paiement'));
    const inDrawer = centsFromDb(shift.opening_float) + centsFromDb(shift.cash_sales) - centsFromDb(shift.paid_out);
    if (inDrawer < amountCents) refuse('drawer-short', tr('Il n\'y a pas assez d\'argent dans la caisse'));
    shiftId = shift.id;
    await tx.run('UPDATE shifts SET paid_out = ROUND(COALESCE(paid_out, 0) + ?, 2) WHERE id = ?', [amountCents / 100, shiftId]);
  }
  await tx.run('INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, shift_id, user_name) VALUES (?, ?, ?, ?, ?, ?)',
    [supplierId, purchaseId, amountCents / 100, method, shiftId, author.name]);
}

/**
 * Records a delivery: stock, cost prices, and what is paid on the spot. `batches`: the shop
 * follows its batches (module `serial-batch`); the same product may then come in several.
 */
async function receiveDelivery(db, author, sent, { batches = false } = {}) {
  const lines = Array.isArray(sent?.lines) ? sent.lines : [];
  if (lines.length === 0) refuse('empty', tr('Ajoutez au moins un produit'));
  if (lines.length > MAX_LINES) refuse('too-many', tr('{MAX_LINES} produits au plus par réception', { MAX_LINES }));
  const wanted = lines.map((line) => {
    const productId = idOf(line?.productId);
    const quantity = Number(line?.quantity);
    if (!productId) refuse('unknown-product', tr('Article introuvable'));
    if (!(quantity > 0) || quantity > MAX_QUANTITY) refuse('invalid-quantity', tr('Quantité invalide'));
    if (!fitsUnit(quantity, 'kg')) refuse('invalid-quantity', tr('Quantité invalide'));
    return { productId, quantity, costCents: cents(line?.costCents, tr('Prix d\'achat')), batch: batches ? readBatch(line) : null };
  });
  const keyOf = ({ productId, batch }) => JSON.stringify([productId, batch?.number.toLowerCase(), batch?.expiresOn]);
  if (new Set(wanted.map(keyOf)).size !== wanted.length) refuse('duplicate', batches ? tr('Un produit est présent deux fois avec le même lot') : tr('Un produit est présent deux fois'));
  const totalCents = wanted.reduce((sum, line) => sum + Math.round(line.quantity * line.costCents), 0);
  if (totalCents > MAX_CENTS) refuse('invalid-amount', tr('Total invalide'));
  const paidCents = cents(sent?.paidCents ?? 0, tr('Montant payé'));
  if (paidCents > totalCents) refuse('too-much', tr('Le montant payé dépasse le total de la réception'));

  return db.runTransaction(async (tx) => {
    const supplier = await tx.get('SELECT id, name FROM suppliers WHERE id = ?', [idOf(sent?.supplierId)]);
    if (!supplier) refuse('unknown-supplier', tr('Choisissez un fournisseur'));
    const { lastID: id } = await tx.run(
      'INSERT INTO purchases (supplier_id, supplier_name, reference, purchase_date, total, notes, user_name) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [supplier.id, supplier.name, text(sent?.reference, 60), await dayOf(tx, sent?.date), totalCents / 100, text(sent?.notes, 300), author.name]);
    for (const line of wanted) {
      const product = await tx.get('SELECT id, name, cost_price, manage_stock, unit FROM products WHERE id = ?', [line.productId]);
      if (!product) refuse('unknown-product', tr('Article introuvable'));
      if (!fitsUnit(line.quantity, product.unit)) refuse('invalid-quantity', tr('« {name} » : quantité entière', { name: product.name }));
      const batchId = line.batch && isManaged(product.manage_stock) ? await addToBatch(tx, { productId: product.id, ...line.batch, quantity: line.quantity, userName: author.name }) : null;
      await tx.run('INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit_cost, previous_cost, batch_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, product.id, product.name, line.quantity, line.costCents / 100, product.cost_price, batchId]);
      // A free unit (a gift) does not make the product worth nothing.
      if (line.costCents > 0) await tx.run('UPDATE products SET cost_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [line.costCents / 100, product.id]);
      await tx.run("UPDATE products SET supplier = ? WHERE id = ? AND COALESCE(supplier, '') = ''", [supplier.name, product.id]);
      if (isManaged(product.manage_stock)) {
        await moveStock(tx, { productId: product.id, delta: line.quantity, type: 'purchase', reason: `Réception ${supplier.name}`, reference: `ACHAT-${id}`, userName: author.name });
      }
    }
    await syncRecipes(tx);
    if (paidCents > 0) await payInto(tx, author, { supplierId: supplier.id, purchaseId: id, amountCents: paidCents, method: sent?.method });
    return { id, totalCents };
  });
}

/** A delivery entered by mistake: its units leave the shelf, its cost prices go back. */
async function cancelDelivery(db, author, sentId) {
  const id = idOf(sentId);
  return db.runTransaction(async (tx) => {
    const delivery = await tx.get('SELECT * FROM purchases WHERE id = ?', [id]);
    if (!delivery) refuse('not-found', tr('Réception introuvable'));
    if (delivery.status === 'cancelled') refuse('cancelled', tr('Cette réception est déjà annulée'));
    for (const item of await tx.all('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id DESC', [id])) {
      const product = await tx.get('SELECT id, name, stock, cost_price, manage_stock, unit FROM products WHERE id = ?', [item.product_id]);
      if (!product) continue;
      if (isManaged(product.manage_stock)) {
        const left = product.stock || 0;
        if (left < item.quantity) refuse('already-sold', tr('Des unités de « {name} » sont déjà parties : il en reste {left} sur {quantity} reçues', { name: product.name, left: quantityText(left, product.unit), quantity: quantityText(item.quantity, product.unit) }));
        if (item.batch_id) await takeBack(tx, item.batch_id, item.quantity);
        await moveStock(tx, { productId: product.id, delta: -item.quantity, type: 'correction', reason: `Réception annulée (${delivery.supplier_name})`, reference: `ACHAT-${id}`, userName: author.name });
      }
      const costStands = item.unit_cost > 0 && centsFromDb(product.cost_price) === centsFromDb(item.unit_cost);
      if (costStands) await tx.run('UPDATE products SET cost_price = ? WHERE id = ?', [item.previous_cost, product.id]);
    }
    await syncRecipes(tx);
    await tx.run('UPDATE supplier_payments SET purchase_id = NULL WHERE purchase_id = ?', [id]);
    await tx.run("UPDATE purchases SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ? WHERE id = ?", [author.name, id]);
    return { id };
  });
}

/** Pays a supplier: one delivery, or the oldest unpaid ones first. */
async function paySupplier(db, author, sent) {
  const supplierId = idOf(sent?.supplierId);
  const only = idOf(sent?.purchaseId);
  const amount = cents(sent?.amountCents, tr('Montant'));
  if (amount === 0) refuse('invalid-amount', tr('Indiquez un montant'));
  return db.runTransaction(async (tx) => {
    const due = (await withDue(tx.all, supplierId ?? -1)).filter((delivery) => delivery.dueCents > 0 && (!only || delivery.id === only));
    const owed = due.reduce((sum, delivery) => sum + delivery.dueCents, 0);
    if (amount > owed) refuse('too-much', tr('Le montant dépasse ce qui est dû'));
    let left = amount;
    for (const delivery of due) {
      const part = Math.min(left, delivery.dueCents);
      if (part === 0) break;
      await payInto(tx, author, { supplierId, purchaseId: delivery.id, amountCents: part, method: sent?.method });
      left -= part;
    }
    return { owedCents: owed - amount };
  });
}

/** The deliveries, the latest first, with their lines. */
async function listDeliveries(db, supplierId, limit = 200) {
  const all = (sql, params) => db.getData(sql, params);
  const rows = (await withDue(all, idOf(supplierId))).reverse().slice(0, limit);
  const items = rows.length > 0
    ? await all(`SELECT i.*, p.unit, b.number AS batch_number, b.expires_on FROM purchase_items i LEFT JOIN products p ON p.id = i.product_id LEFT JOIN product_batches b ON b.id = i.batch_id WHERE i.purchase_id IN (${rows.map(() => '?').join(',')}) ORDER BY i.id`, rows.map((row) => row.id)) : [];
  return rows.map((row) => ({
    id: row.id, supplierId: row.supplier_id, supplierName: row.supplier_name, reference: row.reference || '', date: row.purchase_date,
    notes: row.notes || '', by: row.user_name || '', cancelled: row.status === 'cancelled', totalCents: row.totalCents, dueCents: row.dueCents,
    lines: items.filter((item) => item.purchase_id === row.id).map((item) => ({
      productId: String(item.product_id), name: item.product_name, ...(measureOf(item.unit) ? { unit: measureOf(item.unit).unit } : {}), quantity: item.quantity, costCents: centsFromDb(item.unit_cost),
      ...(item.batch_id ? { batch: { number: item.batch_number || '', expiresOn: item.expires_on } } : {}),
    })),
  }));
}

const PURCHASE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id INTEGER NOT NULL,
    supplier_name TEXT NOT NULL,
    reference TEXT DEFAULT '',
    purchase_date TEXT NOT NULL,
    total DECIMAL(10,2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'received',
    notes TEXT DEFAULT '',
    user_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    cancelled_at DATETIME DEFAULT NULL,
    cancelled_by TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
    previous_cost DECIMAL(10,2) DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS supplier_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id INTEGER NOT NULL,
    purchase_id INTEGER DEFAULT NULL,
    amount DECIMAL(10,2) NOT NULL,
    method TEXT NOT NULL DEFAULT 'cash',
    shift_id INTEGER DEFAULT NULL,
    user_name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS idx_purchases_supplier ON purchases(supplier_id)',
  'CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id)',
  'CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id)',
  'ALTER TABLE shifts ADD COLUMN paid_out DECIMAL(10,2) DEFAULT 0',
];

module.exports = { PURCHASE_SCHEMA, receiveDelivery, cancelDelivery, paySupplier, listDeliveries, supplierAccounts };
