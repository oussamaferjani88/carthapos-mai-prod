/**
 * Table reservations. A table is « réservée » because of a confirmed reservation today, worked
 * out when the tables are read and never stored: a reservation cancelled, moved or deleted
 * frees its table by itself, and one for next week leaves it free today.
 *
 * `customer_id` links it to the client's file (module `customer-management`); the name and the
 * phone are kept with it, for the shops without that module and once a client is deleted.
 */

const { tr } = require('../i18n/index.cjs');
const RESERVATION_SCHEMA = Object.freeze([
  'ALTER TABLE table_reservations ADD COLUMN customer_id INTEGER DEFAULT NULL',
]);
/** Older versions stored « reserved » on the table, and it stayed there. */
const freeStoredReservations = (db) => db.runQuery("UPDATE restaurant_tables SET status = 'available' WHERE status = 'reserved'");

const STATUSES = ['confirmed', 'seated', 'completed', 'cancelled', 'no_show'];
const FIELDS = ['table_id', 'customer_id', 'customer_name', 'customer_phone', 'guests', 'reservation_date', 'reservation_time', 'duration_minutes', 'notes', 'status'];

async function listTables(db) {
  const tables = await db.getData('SELECT * FROM restaurant_tables ORDER BY id ASC', []);
  const rows = await db.getData("SELECT DISTINCT table_id FROM table_reservations WHERE status = 'confirmed' AND reservation_date = DATE('now', 'localtime')", []);
  const reserved = new Set(rows.map((row) => row.table_id));
  return tables.map((table) => (['available', 'reserved'].includes(table.status)
    ? { ...table, status: reserved.has(table.id) ? 'reserved' : 'available' } : table));
}

function listReservations(db, filters) {
  const wanted = Object.entries({ reservation_date: filters?.date, status: filters?.status, table_id: filters?.table_id }).filter(([, value]) => value);
  return db.getData(
    `SELECT r.*, COALESCE(c.name, r.customer_name) AS customer_name, COALESCE(NULLIF(c.phone, ''), r.customer_phone) AS customer_phone, t.table_number
     FROM table_reservations r LEFT JOIN restaurant_tables t ON t.id = r.table_id LEFT JOIN customers c ON c.id = r.customer_id
     ${wanted.length > 0 ? `WHERE ${wanted.map(([field]) => `r.${field} = ?`).join(' AND ')}` : ''}
     ORDER BY r.reservation_date DESC, r.reservation_time ASC`, wanted.map(([, value]) => value));
}

/** The fields sent, checked; the client's own name and phone when one is chosen. */
async function read(db, sent) {
  const values = Object.fromEntries(FIELDS.filter((field) => sent?.[field] !== undefined).map((field) => [field, sent[field]]));
  if (values.status !== undefined && !STATUSES.includes(values.status)) throw new Error(tr('Statut de réservation invalide'));
  if ('table_id' in values) values.table_id = Number(values.table_id) || null;
  if ('customer_id' in values) {
    values.customer_id = Number(values.customer_id) || null;
    if (values.customer_id) {
      const customer = await db.getRow('SELECT name, phone FROM customers WHERE id = ?', [values.customer_id]);
      if (!customer) throw new Error(tr('Ce client n\'existe plus, choisissez-en un autre'));
      Object.assign(values, { customer_name: customer.name, customer_phone: customer.phone || '' });
    }
  }
  if ('customer_name' in values && !String(values.customer_name ?? '').trim()) throw new Error(tr('Indiquez le nom du client'));
  return values;
}

async function addReservation(db, sent) {
  const values = { customer_phone: '', guests: 2, duration_minutes: 120, notes: '', ...(await read(db, { customer_name: '', ...sent })), status: 'confirmed' };
  if (!values.reservation_date || !values.reservation_time) throw new Error(tr('Indiquez le jour et l\'heure'));
  const fields = Object.keys(values);
  const { lastID } = await db.runQuery(
    `INSERT INTO table_reservations (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, Object.values(values));
  return { id: lastID, ...values };
}

async function updateReservation(db, id, sent) {
  const values = await read(db, sent);
  const fields = Object.keys(values);
  if (fields.length === 0) return { success: false, reason: 'No fields to update' };
  await db.runQuery(`UPDATE table_reservations SET ${fields.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`, [...Object.values(values), Number(id)]);
  return { success: true };
}

/** The client who booked this table today has ordered at it: they are here, the booking is done. */
const guestsArrived = (db, tableNumber, customerId) => db.runQuery(
  `UPDATE table_reservations SET status = 'seated' WHERE status = 'confirmed' AND reservation_date = DATE('now', 'localtime') AND customer_id = ?
     AND table_id = (SELECT id FROM restaurant_tables WHERE table_number = ?)`, [customerId, tableNumber]);

async function removeReservation(db, id) {
  await db.runQuery('DELETE FROM table_reservations WHERE id = ?', [Number(id)]);
  return { success: true };
}

module.exports = { RESERVATION_SCHEMA, freeStoredReservations, listTables, listReservations, addReservation, updateReservation, removeReservation, guestsArrived };
