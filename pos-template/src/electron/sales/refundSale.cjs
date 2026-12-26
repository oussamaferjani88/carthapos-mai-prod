/**
 * Returns: the ONE place that gives a customer money back for a paid sale.
 *
 * A past sale is never rewritten. A return is a sale of its own, linked to the original:
 *   - `sales` row with status 'refund', refund_of = the original, NEGATIVE amounts, the
 *     shift that is open now (the money leaves today's till, whatever day the sale was);
 *   - `sale_items` rows with NEGATIVE quantities, refund_of_item = the line given back.
 * So every sum of money or quantity is net by itself; a COUNT of sales must leave the
 * returns out (SALE_COUNT below).
 *
 * The amount comes from what the customer really paid, never from today's price and never
 * from the screen: the sale's total is shared over its lines (the ticket discount included)
 * and a part of a line is the difference of two rounded cumulative parts, so giving a ticket
 * back in several times adds up to its total to the cent, and never more.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { applyRefund, receiptPoints } = require('./loyalty.cjs');
const { measureOf, quantityText, roundQuantity } = require('../stock/units.cjs');
const { returnToBatches } = require('../stock/batches.cjs');
const { METHODS, SaleRefusal } = require('./pricing.cjs');
const { readOptions } = require('./productOptions.cjs');

const REASONS = Object.freeze(['changed-mind', 'defective', 'wrong-item', 'cashier-error', 'other']);
const REASON_LABELS = Object.freeze({
  'changed-mind': "Le client a changé d'avis",
  defective: 'Produit abîmé',
  'wrong-item': 'Mauvais article',
  'cashier-error': 'Erreur de caisse',
  other: 'Autre raison',
});

/** SQL: 1 per sale, 0 per return (for SUM); `alias` is the sales table's, with its dot. */
const isSaleSql = (alias = '') => `CASE WHEN ${alias}status = 'refund' THEN 0 ELSE 1 END`;
/** SQL: the number of sales, returns left out. */
const saleCountSql = (alias = '') => `COALESCE(SUM(${isSaleSql(alias)}), 0)`;
/** SQL: the average ticket: net money over the number of sales. */
const averageSaleSql = (alias = '') => `COALESCE(SUM(${alias}total) * 1.0 / NULLIF(${saleCountSql(alias)}, 0), 0)`;

const SOURCE_STATUS = "COALESCE(status, 'paid') NOT IN ('pending', 'cancelled', 'refund')";

/** `total` shared over `weights`, in whole cents that add up to it exactly. */
function share(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let seen = 0;
  let given = 0;
  return weights.map((weight, index) => {
    seen += weight;
    const upTo = sum > 0 ? Math.round((total * seen) / sum) : index === weights.length - 1 ? total : 0;
    const part = upTo - given;
    given = upTo;
    return part;
  });
}

/** The part of `cents` (for `sold` units) that units `returned`+1 … `returned`+`quantity` carry. */
function partOf(cents, sold, returned, quantity) {
  return Math.round((cents * (returned + quantity)) / sold) - Math.round((cents * returned) / sold);
}

/**
 * A line's price paid before the ticket discount, its own promotion taken off: VAT is on top
 * when the price was « HT » (`vat_amount` is the VAT left after the promotion).
 */
function lineGross(item) {
  const base = Math.round(centsFromDb(item.price) * item.quantity);
  const vat = centsFromDb(item.vat_amount);
  const rate = Number(item.vat_rate) || 0;
  const offer = centsFromDb(item.promo_amount);
  if (!rate || !vat) return base - offer;
  const withTop = base + Math.round((base * rate) / 100);
  const onTop = Math.abs(vat - ((withTop - offer) * rate) / (100 + rate));
  const included = Math.abs(vat - ((base - offer) * rate) / (100 + rate));
  return (onTop < included ? withTop : base) - offer;
}

const managesStock = (product) => Boolean(product.product_exists) && !['0', 'false'].includes(String(product.manage_stock));

/**
 * The sale and, per line, what can still be given back. `db` has get(sql, params) and
 * all(sql, params) (the transaction's, or the manager's). Throws a SaleRefusal.
 */
async function loadRefundable({ get, all }, rawId) {
  const saleId = Number(rawId);
  const sale = Number.isInteger(saleId) && saleId > 0
    ? await get(
      `SELECT s.*, u.full_name AS cashier_name, strftime('%d/%m/%Y %H:%M', s.created_at, 'localtime') AS local_time
       FROM sales s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`, [saleId])
    : null;
  if (!sale) throw new SaleRefusal('no-sale', tr('Ticket introuvable'));
  if (sale.status === 'refund') throw new SaleRefusal('not-refundable', tr('Ce ticket est déjà un retour'));
  if (sale.status === 'pending' || sale.status === 'cancelled') throw new SaleRefusal('not-refundable', tr('Ce ticket n\'a pas été payé'));

  const items = await all(
    `SELECT si.id, si.product_id, si.quantity, si.price, si.vat_rate, si.vat_amount, si.options, si.detail, si.promo_amount, si.promo_name,
            p.id IS NOT NULL AS product_exists, COALESCE(p.name, 'Article #' || si.product_id) AS name, p.manage_stock, p.requires_kitchen, p.unit,
            (SELECT ROUND(COALESCE(SUM(-r.quantity), 0), 3) FROM sale_items r WHERE r.refund_of_item = si.id) AS returned
     FROM sale_items si LEFT JOIN products p ON p.id = si.product_id
     WHERE si.sale_id = ? AND si.quantity > 0 ORDER BY si.id`, [saleId]);

  // What each line took off the shelf: the product, and the products chosen in a set menu.
  const parts = new Map();
  for (const item of items) {
    const taken = [{ id: item.product_id, name: item.name, managed: managesStock(item), cooked: Number(item.requires_kitchen) === 1 }];
    for (const option of readOptions(item.options)) {
      const product = option.productId ? await get('SELECT id, name, manage_stock, requires_kitchen, 1 AS product_exists FROM products WHERE id = ?', [option.productId]) : null;
      if (product) taken.push({ id: product.id, name: product.name, managed: managesStock(product), cooked: Number(product.requires_kitchen) === 1 });
    }
    parts.set(item.id, taken);
  }
  const gross = items.map(lineGross);
  const paid = share(centsFromDb(sale.total), gross);
  const tax = share(centsFromDb(sale.tax), items.map((item) => centsFromDb(item.vat_amount)));
  const lines = items.map((item, index) => ({
    itemId: item.id,
    productId: item.product_id,
    name: item.detail ? `${item.name} (${item.detail})` : item.name,
    options: item.options || null,
    detail: item.detail || null,
    shelf: parts.get(item.id).filter((part) => part.managed),
    ...(measureOf(item.unit) ? { unit: measureOf(item.unit).unit } : {}),
    quantity: item.quantity,
    returned: Number(item.returned) || 0,
    remaining: roundQuantity(item.quantity - (Number(item.returned) || 0)),
    price: item.price,
    vatRate: Number(item.vat_rate) || 0,
    grossCents: gross[index],
    paidCents: paid[index],
    taxCents: tax[index],
    offerCents: centsFromDb(item.promo_amount),
    offerName: item.promo_name || null,
    managesStock: parts.get(item.id).some((part) => part.managed),
    // A dish does not go back on the shelf; a book does.
    restockByDefault: parts.get(item.id).some((part) => part.managed) && !parts.get(item.id).some((part) => part.cooked),
  }));
  const returns = await all(
    `SELECT id, receipt_number, total, strftime('%d/%m/%Y %H:%M', created_at, 'localtime') AS local_time FROM sales WHERE refund_of = ? ORDER BY id`, [saleId]);
  return { sale, lines, returns };
}

/** What the screen shows of a sale to give back. */
function refundableView({ sale, lines, returns }) {
  return {
    saleId: sale.id,
    receiptNumber: sale.receipt_number || `#${sale.id}`,
    time: sale.local_time,
    cashier: sale.cashier_name || '',
    method: METHODS.includes(sale.payment_method) ? sale.payment_method : 'other',
    totalCents: centsFromDb(sale.total),
    lines: lines.map(({ itemId, name, unit, quantity, returned, remaining, paidCents, managesStock: managed, restockByDefault }) =>
      ({ itemId, name, ...(unit ? { unit } : {}), quantity, returned, remaining, paidCents, managesStock: managed, restockByDefault })),
    returns: returns.map((row) => ({ receiptNumber: row.receipt_number, time: row.local_time, totalCents: -centsFromDb(row.total) })),
  };
}

/**
 * Records a return in one transaction. `asked`: { saleId, lines: [{ itemId, quantity, restock }],
 * method, reason, note, expectedTotalCents }; `author`: the session user { id, name }.
 */
async function recordRefund(databaseManager, author, asked) {
  if (!METHODS.includes(asked?.method)) throw new SaleRefusal('invalid-method', tr('Retour refusé: moyen de remboursement inconnu'));
  if (!REASONS.includes(asked?.reason)) throw new SaleRefusal('no-reason', tr('Retour refusé: choisissez une raison'));
  const note = typeof asked.note === 'string' ? asked.note.trim().slice(0, 300) : '';
  const wanted = new Map();
  for (const line of Array.isArray(asked.lines) ? asked.lines : []) {
    const quantity = Number(line?.quantity);
    if (!(quantity >= 0) || quantity !== roundQuantity(quantity) || wanted.has(Number(line.itemId))) throw new SaleRefusal('invalid-line', tr('Retour refusé: quantité invalide'));
    if (quantity > 0) wanted.set(Number(line.itemId), { quantity, restock: line.restock === true });
  }
  if (wanted.size === 0) throw new SaleRefusal('empty-cart', tr('Retour refusé: aucun article choisi'));

  return databaseManager.runTransaction(async ({ run, get, all }) => {
    const { sale, lines } = await loadRefundable({ get, all }, asked.saleId);
    const given = [];
    for (const [itemId, { quantity, restock }] of wanted) {
      const line = lines.find((candidate) => candidate.itemId === itemId);
      if (!line) throw new SaleRefusal('invalid-line', tr('Retour refusé: article absent du ticket'));
      if (quantity > line.remaining) {
        throw new SaleRefusal('already-returned', tr('Retour refusé: {name}, il reste {remaining} à rendre', { name: line.name, remaining: quantityText(line.remaining, line.unit) }));
      }
      // By the piece, whole ones; a weight goes back whole (it was cut for this customer).
      if (quantity !== line.remaining && (line.unit || !Number.isInteger(quantity))) throw new SaleRefusal('invalid-line', tr('Retour refusé: quantité invalide'));
      const part = (cents) => partOf(cents, line.quantity, line.returned, quantity);
      given.push({ ...line, given: quantity, restock: restock && line.managesStock, totalCents: part(line.paidCents), lineTaxCents: part(line.taxCents), lineGrossCents: part(line.grossCents), lineOfferCents: part(line.offerCents) });
    }
    const sum = (key) => given.reduce((total, line) => total + line[key], 0);
    const totalCents = sum('totalCents');
    const taxCents = sum('lineTaxCents');
    const discountCents = sum('lineGrossCents') - totalCents;
    if (asked.expectedTotalCents !== totalCents) {
      throw new SaleRefusal('total-mismatch', tr('Retour refusé: le montant a changé, rouvrez le ticket'), { totalCents });
    }

    const shift = await get("SELECT id FROM shifts WHERE status = 'open' AND user_id = ? ORDER BY opened_at DESC LIMIT 1", [author.id]);
    if (!shift) throw new SaleRefusal('register-closed', tr('Retour refusé: la caisse est fermée, ouvrez-la d\'abord'));

    const reason = note ? `${REASON_LABELS[asked.reason]} — ${note}` : REASON_LABELS[asked.reason];
    const negative = (cents) => (cents === 0 ? 0 : -cents / 100);
    const { lastID: refundId } = await run(
      `INSERT INTO sales (subtotal, total, tax, discount, payment_method, customer_id, user_id, table_id, notes, shift_id, status, kitchen_status, refund_of, refund_reason, order_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'refund', 'completed', ?, ?, ?)`,
      [negative(totalCents - taxCents), negative(totalCents), negative(taxCents), negative(discountCents), asked.method,
        sale.customer_id || null, author.id, sale.table_id || null, reason, shift.id, sale.id, asked.reason, sale.order_type || null]);
    const receiptNumber = `A${String(refundId).padStart(6, '0')}`;
    await run('UPDATE sales SET receipt_number = ? WHERE id = ?', [receiptNumber, refundId]);

    for (const line of given) {
      await run(
        'INSERT INTO sale_items (sale_id, product_id, quantity, price, vat_rate, vat_amount, refund_of_item, options, detail, promo_amount, promo_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [refundId, line.productId, -line.given, line.price, line.vatRate, negative(line.lineTaxCents), line.itemId, line.options, line.detail, negative(line.lineOfferCents), line.offerName]);
      for (const part of line.restock ? line.shelf : []) {
        const before = Number((await get('SELECT stock FROM products WHERE id = ?', [part.id]))?.stock) || 0;
        await run('UPDATE products SET stock = ROUND(stock + ?, 3) WHERE id = ?', [line.given, part.id]);
        await returnToBatches({ run, all }, { saleItemId: line.itemId, productId: part.id, quantity: line.given });
        await run(
          `INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, reference, user_name)
           VALUES (?, ?, 'return', ?, ?, ?, ?, ?, ?)`,
          [part.id, part.name, line.given, before, roundQuantity(before + line.given), `Retour ${receiptNumber} du ticket ${sale.receipt_number || sale.id}`, `REFUND-${refundId}`, author.name]);
      }
    }

    // The money leaves the till that is open now.
    const column = { cash: 'cash_sales', card: 'card_sales', other: 'other_sales' }[asked.method];
    await run(`UPDATE shifts SET ${column} = ROUND(COALESCE(${column}, 0) - ?, 2) WHERE id = ?`, [totalCents / 100, shift.id]);

    const leftOver = lines.some((line) => line.remaining > (wanted.get(line.itemId)?.quantity || 0));

    // The customer keeps the visit; the money and its points go back.
    if (sale.customer_id) {
      const before = centsFromDb(sale.total) + (await all('SELECT total FROM sales WHERE refund_of = ? AND id <> ?', [sale.id, refundId]))
        .reduce((total, row) => total + centsFromDb(row.total), 0);
      await run(
        `UPDATE customers SET total_spent = ROUND(MAX(0, COALESCE(total_spent, 0) - ?), 2), updated_at = datetime('now') WHERE id = ?`,
        [totalCents / 100, sale.customer_id]);
      await applyRefund({ run, get }, { sale, refundId, totalCents: centsFromDb(sale.total), leftCents: before - totalCents, everything: !leftOver, userName: author.name });
    }

    // Everything came back: the kitchen stops what it has not finished.
    if (!leftOver) {
      await run(
        `UPDATE kitchen_orders SET status = 'cancelled', cancel_reason = 'Ticket remboursé', cancelled_by = ?, completed_at = COALESCE(completed_at, datetime('now'))
         WHERE sale_id = ? AND status NOT IN ('completed', 'cancelled', 'served')`, [author.name, sale.id]);
    }

    await run(
      `INSERT INTO audit_logs (timestamp, user_id, user_name, action_type, entity_type, entity_id, new_value, notes)
       VALUES (datetime('now'), ?, ?, 'SALE_REFUND', 'sale', ?, ?, ?)`,
      [author.id, author.name, sale.id,
        JSON.stringify({ refund: receiptNumber, total: totalCents / 100, method: asked.method, items: given.map((line) => ({ name: line.name, quantity: line.given, restock: line.restock })) }),
        `Retour ${receiptNumber} du ticket ${sale.receipt_number || sale.id} : ${(totalCents / 100).toFixed(2)} — ${reason}`]);

    const saved = await get('SELECT created_at FROM sales WHERE id = ?', [refundId]);
    const points = sale.customer_id ? await receiptPoints({ getData: all, getRow: get }, { saleId: refundId, customerId: sale.customer_id }) : null;
    return {
      ...(points?.gained || points?.used ? { loyalty: points } : {}),
      saleId: refundId,
      refundOf: sale.receipt_number || `#${sale.id}`,
      receiptNumber,
      createdAt: saved?.created_at ?? null,
      cashier: author.name,
      method: asked.method,
      reason,
      lines: given.map((line) => ({ name: line.name, ...(line.unit ? { unit: line.unit } : {}), quantity: line.given, lineTotalCents: line.lineGrossCents, vatRate: line.vatRate })),
      grossCents: sum('lineGrossCents'),
      discountCents,
      taxCents,
      totalCents,
    };
  });
}

const SEARCH_LIMIT = 20;

/** Paid tickets to give back: the latest, or those whose number, product or customer matches. */
async function findRefundable(db, rawQuery) {
  const query = String(rawQuery ?? '').trim().slice(0, 60);
  const number = /^[rR#]?\s*0*(\d{1,9})$/.exec(query)?.[1];
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const filter = query === '' ? '1 = 1' : number !== undefined
    ? 's.id = ?'
    : `(s.receipt_number LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR EXISTS (
         SELECT 1 FROM sale_items i JOIN products p ON p.id = i.product_id WHERE i.sale_id = s.id AND p.name LIKE ? ESCAPE '\\'))`;
  const params = query === '' ? [] : number !== undefined ? [Number(number)] : [like, like, like];
  const rows = await db.getData(
    `SELECT s.id, s.receipt_number, s.total, s.payment_method, u.full_name AS cashier,
            strftime('%d/%m/%Y', s.created_at, 'localtime') AS day, strftime('%H:%M', s.created_at, 'localtime') AS hour,
            DATE(s.created_at, 'localtime') = DATE('now', 'localtime') AS today,
            (SELECT GROUP_CONCAT(i.quantity || CASE WHEN i.quantity <> CAST(i.quantity AS INTEGER) THEN ' ' || COALESCE(p.unit, '') ELSE '' END || ' × ' || COALESCE(p.name, 'Article'), ', ') FROM sale_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.sale_id = s.id) AS content,
            (SELECT ROUND(COALESCE(SUM(i.quantity), 0), 3) FROM sale_items i WHERE i.sale_id = s.id) AS sold,
            (SELECT ROUND(COALESCE(SUM(-i.quantity), 0), 3) FROM sale_items i JOIN sales r ON r.id = i.sale_id WHERE r.refund_of = s.id) AS returned
     FROM sales s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN customers c ON c.id = s.customer_id
     WHERE ${SOURCE_STATUS.replace('status', 's.status')} AND ${filter}
     ORDER BY s.id DESC LIMIT ${SEARCH_LIMIT}`, params);
  return (rows || []).map((row) => ({
    saleId: row.id,
    receiptNumber: row.receipt_number || `#${row.id}`,
    day: row.today ? '' : row.day,
    time: row.hour,
    cashier: row.cashier || '',
    content: row.content || '',
    totalCents: centsFromDb(row.total),
    returned: Number(row.returned) <= 0 ? 'none' : Number(row.returned) >= Number(row.sold) ? 'all' : 'part',
  }));
}

module.exports = { REASONS, REASON_LABELS, isSaleSql, saleCountSql, averageSaleSql, share, partOf, loadRefundable, refundableView, recordRefund, findRefundable };
