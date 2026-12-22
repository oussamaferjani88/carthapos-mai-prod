/**
 * Takeaway and delivery: how an order leaves the shop, and for whom.
 *
 * The type and the customer's name, phone and address are on the ticket itself: on the held
 * ticket while it waits to be paid, then on the sale. The page « À emporter » follows them
 * until they are handed over (`sales.handed_at`). An order is ready when the kitchen has
 * nothing left to prepare for it.
 */

const { measureOf } = require('../stock/units.cjs');
const { centsFromDb } = require('../money.cjs');

const ORDER_TYPES = Object.freeze(['dine_in', 'takeaway', 'delivery']);
const LEAVES = Object.freeze(['takeaway', 'delivery']);
const ORDER_LABELS = Object.freeze({ takeaway: 'À emporter', delivery: 'Livraison' });

const short = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The order's type and contact, cleaned; a plain sale has neither. */
function normaliseOrder(order) {
  const type = ORDER_TYPES.includes(order?.type) ? order.type : null;
  const leaves = LEAVES.includes(type);
  return {
    type,
    name: leaves ? short(order.name, 80) : '',
    phone: leaves ? short(order.phone, 30) : '',
    address: type === 'delivery' ? short(order.address, 200) : '',
  };
}

const orderOf = (row) => ({ type: row.order_type || null, name: row.contact_name || '', phone: row.contact_phone || '', address: row.contact_address || '' });
const parse = (json) => { try { return JSON.parse(json) || []; } catch { return []; } };

const CONTACT = 'order_type, contact_name, contact_phone, contact_address';
const LOCAL = "strftime('%H:%M', created_at, 'localtime') AS hour, DATE(created_at, 'localtime') AS day, DATE('now', 'localtime') AS today";

/** Orders to prepare and to hand over, and those handed over today; the oldest first. */
/** `kitchen`: { states, toSend } of the saved orders (kitchenTickets.cjs). */
async function listOrders(db, kitchen) {
  const held = await db.getData(`SELECT id, items, sent, total, ${CONTACT}, ${LOCAL} FROM held_orders WHERE order_type IN ('takeaway', 'delivery') AND table_number IS NULL ORDER BY id`);
  const sales = await db.getData(
    `SELECT s.id, s.receipt_number, s.total, s.handed_at, ${CONTACT}, ${LOCAL},
            (SELECT COUNT(*) FROM kitchen_orders k WHERE k.sale_id = s.id AND k.status IN ('pending', 'preparing')) AS cooking
     FROM (SELECT * FROM sales WHERE order_type IN ('takeaway', 'delivery') AND status = 'paid') s
     WHERE (DATE(s.handed_at, 'localtime') = DATE('now', 'localtime') OR (s.handed_at IS NULL AND s.created_at >= datetime('now', '-3 days')))
       AND (SELECT ROUND(COALESCE(SUM(i.quantity), 0), 3) FROM sale_items i WHERE i.sale_id = s.id)
         > (SELECT ROUND(COALESCE(SUM(-i.quantity), 0), 3) FROM sale_items i JOIN sales r ON r.id = i.sale_id WHERE r.refund_of = s.id)
     ORDER BY s.id LIMIT 200`);
  const ids = (sales || []).map((sale) => sale.id);
  const items = ids.length === 0 ? [] : await db.getData(
    `SELECT i.sale_id, i.quantity, i.detail, p.unit, COALESCE(p.name, 'Article') AS name FROM sale_items i LEFT JOIN products p ON p.id = i.product_id
     WHERE i.sale_id IN (${ids.map(() => '?').join(',')}) ORDER BY i.id`, ids);
  const common = (row) => ({ ...orderOf(row), id: row.id, time: row.day === row.today ? row.hour : `${row.day.slice(8)}/${row.day.slice(5, 7)} ${row.hour}`, totalCents: centsFromDb(row.total) });
  return [
    ...(held || []).map((row) => ({
      ...common(row), paid: false, number: '', state: 'unpaid', kitchen: kitchen?.states.get(row.id) ?? null, toSend: kitchen?.toSend(row) ?? 0,
      lines: parse(row.items).map((item) => ({ quantity: item.quantity, ...(item.unit ? { unit: item.unit } : {}), name: item.name || '', detail: item.detail || '' })),
    })),
    ...(sales || []).map((row) => ({
      ...common(row), paid: true, number: row.receipt_number || `#${row.id}`, state: row.handed_at ? 'done' : Number(row.cooking) > 0 ? 'preparing' : 'ready',
      lines: items.filter((item) => item.sale_id === row.id).map((item) => ({ quantity: item.quantity, ...(measureOf(item.unit) ? { unit: item.unit } : {}), name: item.name, detail: item.detail || '' })),
    })),
  ];
}

/** Handed to the customer (or put back when it was a mistake). */
async function handOver(db, rawId, done) {
  const id = Number(rawId);
  await db.runQuery(
    `UPDATE sales SET handed_at = ${done ? "datetime('now')" : 'NULL'} WHERE id = ? AND order_type IN ('takeaway', 'delivery') AND status = 'paid'`, [id]);
  // What the kitchen had ready has gone out with it.
  if (done) await db.runQuery("UPDATE kitchen_orders SET status = 'served', served_at = COALESCE(served_at, datetime('now')), updated_at = datetime('now') WHERE sale_id = ? AND status = 'ready'", [id]);
  return { ok: true };
}

module.exports = { ORDER_TYPES, LEAVES, ORDER_LABELS, normaliseOrder, orderOf, listOrders, handOver };
