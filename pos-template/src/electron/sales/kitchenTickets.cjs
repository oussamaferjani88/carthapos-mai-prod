/**
 * What the kitchen is told, and when.
 *
 * A saved order (a table's, a phone order's) can be sent before it is paid: `held_orders.sent`
 * keeps how many units of each line the kitchen already has ({ « 12~3.7 »: 2 }), so the next
 * sending, or the payment, gives it only what is new. The kitchen tickets made that way carry
 * `held_order_id` until the order is paid, then the sale's id like any other.
 *
 * A dish taken off the order is taken off the tickets nobody has started; once cooking has
 * begun the ticket stays, and the cashier is told to warn the kitchen.
 */

const { lineId } = require('./productOptions.cjs');
const { articlesOf, roundQuantity } = require('../stock/units.cjs');
const { ORDER_LABELS } = require('./takeaway.cjs');
const { createKitchenOrder, broadcastKitchenEvent, safeJsonParse, syncSaleKitchenStatus } = require('../handlers/ipc-kitchen-handlers.cjs');

const isCooked = (row) => row?.requires_kitchen === 1 || row?.requires_kitchen === true;
const marks = (rows) => rows.map(() => '?').join(',');

/** « {"12":2} » as stored -> Map('12' -> 2). */
function readSent(raw) {
  try {
    return new Map(Object.entries(JSON.parse(raw || '{}') || {}).filter(([, quantity]) => Number(quantity) > 0).map(([line, quantity]) => [line, Number(quantity)]));
  } catch {
    return new Map();
  }
}
const writeSent = (sent) => (sent.size > 0 ? JSON.stringify(Object.fromEntries(sent)) : null);

/**
 * The dishes of sold lines, by department. A line: { line, id, name, quantity, price, options, detail, note };
 * a dish chosen in a set menu is cooked like any other, in its own department.
 */
async function departmentsOf(all, lines) {
  const dishes = lines.flatMap((item) => [
    { ...item, instructions: [item.detail, item.note] },
    ...(item.options || []).filter((option) => option.productId)
      .map((option) => ({ line: item.line, id: option.productId, part: option.id, name: option.name, unit: undefined, quantity: item.quantity, price: 0, instructions: [item.name, item.note] })),
  ]);
  const ids = [...new Set(dishes.map((dish) => dish.id).filter(Boolean))];
  if (ids.length === 0) return [];
  const rows = await all(`SELECT id, requires_kitchen, preparation_department, preparation_time FROM products WHERE id IN (${marks(ids)})`, ids);
  const products = new Map((rows || []).map((row) => [Number(row.id), row]));
  const departments = new Map();
  for (const dish of dishes) {
    const product = products.get(Number(dish.id));
    if (!isCooked(product)) continue;
    const name = product.preparation_department || 'Cuisine';
    if (!departments.has(name)) departments.set(name, []);
    const instructions = dish.instructions.filter(Boolean).join(', ');
    departments.get(name).push({
      line: String(dish.line ?? dish.id), id: dish.id, ...(dish.part ? { part: dish.part } : {}), name: dish.name, product_name: dish.name, quantity: dish.quantity, ...(dish.unit ? { unit: dish.unit } : {}), price: dish.price,
      ...(instructions ? { special_instructions: instructions } : {}),
      preparation_time: product.preparation_time || null,
    });
  }
  return [...departments].map(([department, items]) => ({ department, items }));
}

/** One kitchen ticket per department. */
async function createTickets(databaseManager, departments, { heldId = null, saleId = null, place, server, customer = '', notes = '' }) {
  const times = departments.flatMap(({ items }) => items.map((item) => item.preparation_time || 0));
  for (const { department, items } of departments) {
    await createKitchenOrder(databaseManager, {
      table_number: place, items, notes, priority: 'normal', sale_id: saleId, held_order_id: heldId,
      total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
      server_name: server, customer_name: customer, department, estimated_minutes: Math.max(0, ...times) || null,
    });
  }
}

/** Where the dishes go: the table, or how the order leaves. */
const placeOf = (table, orderType) => (table ? String(table) : ORDER_LABELS[orderType] || 'Comptoir');

/** The lines the kitchen does not have yet, with only the units that are new. */
const newLines = (lines, sent) => lines
  .map((line) => ({ ...line, quantity: roundQuantity(line.quantity - (sent.get(String(line.line)) || 0)) }))
  .filter((line) => line.quantity > 0);

/**
 * Takes units off the waiting tickets of a saved order. `gone`: Map(line -> units).
 * Returns the names of the dishes already being prepared; `removed` gets what was taken off,
 * for the kitchen's printer.
 */
async function takeBack({ run, all }, heldId, gone, removed = []) {
  if (gone.size === 0) return [];
  const tickets = await all("SELECT id, status, items, department, table_number FROM kitchen_orders WHERE held_order_id = ? AND status <> 'cancelled' ORDER BY id DESC", [heldId]);
  const left = new Map();
  const names = new Map();
  for (const ticket of (tickets || []).sort((a, b) => (b.status === 'pending') - (a.status === 'pending'))) {
    let touched = false;
    const off = [];
    const items = safeJsonParse(ticket.items).map((item) => {
      const units = gone.get(String(item.line));
      if (!units) return item;
      const key = `${item.line}/${item.part ?? 0}`;
      const wanted = left.has(key) ? left.get(key) : units;
      const taken = ticket.status === 'pending' ? Math.min(wanted, item.quantity) : 0;
      left.set(key, roundQuantity(wanted - taken));
      names.set(key, item.name);
      touched = touched || taken > 0;
      if (taken > 0) off.push({ ...item, quantity: taken });
      return { ...item, quantity: roundQuantity(item.quantity - taken) };
    }).filter((item) => item.quantity > 0);
    if (!touched) continue;
    removed.push({ department: ticket.department, place: ticket.table_number, items: off });
    if (items.length === 0) {
      await run("UPDATE kitchen_orders SET status = 'cancelled', cancel_reason = 'Retiré de la commande', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", [ticket.id]);
      broadcastKitchenEvent('kitchen:order-cancelled', { id: ticket.id, status: 'cancelled' });
    } else {
      await run("UPDATE kitchen_orders SET items = ?, total = ?, updated_at = datetime('now') WHERE id = ?",
        [JSON.stringify(items), items.reduce((sum, item) => sum + (Number(item.price) || 0) * item.quantity, 0), ticket.id]);
      broadcastKitchenEvent('kitchen:order-updated', { id: ticket.id, items });
    }
  }
  return [...new Set([...left].filter(([, units]) => units > 0).map(([key]) => names.get(key)))];
}

/** The units sent that the order no longer holds. */
const goneFrom = (sent, lines) => {
  const kept = new Map(lines.map((line) => [String(line.line), line.quantity]));
  return new Map([...sent].map(([line, units]) => [line, roundQuantity(units - (kept.get(line) || 0))]).filter(([, units]) => units > 0));
};

/**
 * Brings the kitchen up to date with a saved order: what left it is taken back and, when
 * `send`, what is new is sent. Returns { sent: units sent, toSend: units still to send, cooking: names }.
 */
async function updateKitchen(databaseManager, { heldId, lines, send, place, server, customer }) {
  const removed = [];
  const result = await databaseManager.runTransaction(async (tx) => {
    const row = await tx.get('SELECT sent FROM held_orders WHERE id = ?', [heldId]);
    const sent = readSent(row?.sent);
    const gone = goneFrom(sent, lines);
    const cooking = await takeBack(tx, heldId, gone, removed);
    for (const [line, units] of gone) sent.set(line, roundQuantity(sent.get(line) - units));
    const departments = await departmentsOf(tx.all, newLines(lines, sent));
    const cooked = new Set(departments.flatMap(({ items }) => items.map((item) => item.line)));
    const fresh = newLines(lines, sent).filter((line) => cooked.has(String(line.line)));
    const units = fresh.reduce((sum, line) => sum + articlesOf(line.quantity, line.unit), 0);
    if (send) {
      await createTickets(databaseManager, departments, { heldId, place, server, customer });
      for (const line of fresh) sent.set(String(line.line), roundQuantity((sent.get(String(line.line)) || 0) + line.quantity));
    }
    for (const [line, quantity] of sent) if (quantity <= 0) sent.delete(line);
    await tx.run('UPDATE held_orders SET sent = ? WHERE id = ?', [writeSent(sent), heldId]);
    if (place) await tx.run("UPDATE kitchen_orders SET table_number = ?, customer_name = ? WHERE held_order_id = ? AND status IN ('pending', 'preparing', 'ready')", [place, customer || '', heldId]);
    return { sent: send ? units : 0, toSend: send ? 0 : units, cooking };
  });
  databaseManager.printJobs?.kitchenCancelled(removed);
  return result;
}

/** The saved orders that are about to go: the kitchen forgets what it has not started. */
async function dropOrders(databaseManager, heldIds) {
  const cooking = [];
  const removed = [];
  for (const heldId of heldIds) {
    cooking.push(...await databaseManager.runTransaction(async (tx) => {
      const row = await tx.get('SELECT sent FROM held_orders WHERE id = ?', [heldId]);
      const names = await takeBack(tx, heldId, readSent(row?.sent), removed);
      await tx.run('UPDATE kitchen_orders SET held_order_id = NULL WHERE held_order_id = ?', [heldId]);
      await tx.run('DELETE FROM held_orders WHERE id = ?', [heldId]);
      return names;
    }));
  }
  databaseManager.printJobs?.kitchenCancelled(removed);
  return [...new Set(cooking)];
}

/** Saved orders that became part of another one: what the kitchen has of them follows. */
async function mergeInto(databaseManager, targetId, sourceIds) {
  const sources = sourceIds.filter((id) => id !== targetId);
  if (sources.length === 0) return;
  await databaseManager.runTransaction(async ({ run, get }) => {
    const sent = readSent((await get('SELECT sent FROM held_orders WHERE id = ?', [targetId]))?.sent);
    for (const id of sources) {
      for (const [line, units] of readSent((await get('SELECT sent FROM held_orders WHERE id = ?', [id]))?.sent)) sent.set(line, roundQuantity((sent.get(line) || 0) + units));
      await run('UPDATE kitchen_orders SET held_order_id = ? WHERE held_order_id = ?', [targetId, id]);
      await run('DELETE FROM held_orders WHERE id = ?', [id]);
    }
    await run('UPDATE held_orders SET sent = ? WHERE id = ?', [writeSent(sent), targetId]);
  });
}

/** A paid order's tickets become the sale's, whose kitchen state is that of the slowest one. */
async function giveToSale(databaseManager, heldId, saleId) {
  await databaseManager.runQuery('UPDATE kitchen_orders SET sale_id = ?, held_order_id = NULL WHERE held_order_id = ?', [saleId, heldId]);
  const slowest = await databaseManager.getRow(
    `SELECT status FROM kitchen_orders WHERE sale_id = ? AND status <> 'cancelled'
     ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'preparing' THEN 1 WHEN 'ready' THEN 2 WHEN 'served' THEN 3 ELSE 4 END LIMIT 1`, [saleId]);
  if (slowest) await syncSaleKitchenStatus(databaseManager, saleId, slowest.status);
}

/** heldId -> 'preparing' | 'ready', for the orders the kitchen has and has not served. */
async function kitchenStates(db) {
  const rows = await db.getData(
    `SELECT held_order_id AS id, SUM(status IN ('pending', 'preparing')) AS cooking FROM kitchen_orders
     WHERE held_order_id IS NOT NULL AND status IN ('pending', 'preparing', 'ready') GROUP BY held_order_id`);
  return new Map((rows || []).map((row) => [row.id, Number(row.cooking) > 0 ? 'preparing' : 'ready']));
}

/** The products cooked to order, and what each menu answer is. */
async function cookedProducts(db) {
  const [products, answers] = await Promise.all([
    db.getData('SELECT id FROM products WHERE requires_kitchen = 1'),
    db.getData('SELECT i.id FROM option_items i JOIN products p ON p.id = i.product_id WHERE p.requires_kitchen = 1'),
  ]);
  return { products: new Set((products || []).map((row) => Number(row.id))), answers: new Set((answers || []).map((row) => Number(row.id))) };
}

/** Units of a saved order the kitchen should have and does not. */
function unsentOf(row, cooked) {
  const sent = readSent(row.sent);
  return safeJsonParse(row.items).reduce((sum, item) => {
    const options = Array.isArray(item.options) ? item.options : [];
    if (!cooked.products.has(Number(item.id)) && !options.some((id) => cooked.answers.has(Number(id)))) return sum;
    return sum + articlesOf(Math.max(0, roundQuantity((Number(item.quantity) || 0) - (sent.get(String(lineId(item.id, options))) || 0))), item.unit);
  }, 0);
}

module.exports = { cookedProducts, unsentOf, readSent, writeSent, departmentsOf, createTickets, placeOf, newLines, updateKitchen, dropOrders, mergeInto, giveToSale, kitchenStates };
