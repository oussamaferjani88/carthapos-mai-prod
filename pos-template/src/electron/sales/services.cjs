/**
 * Services and appointments (licence modules `services` and `appointments`; pages
 * src/pages/Services.jsx and Appointments.jsx).
 *
 * What the till sells is always a product: each service has its own `products` row
 * (`is_service = 1`, no stock), written here with the service. Its price, VAT, ticket, reports
 * and promotions are therefore those of any sale. Produits and Stock leave those rows out.
 * A service taken away is kept (`archived`), for the appointments and the sales that name it.
 *
 * An appointment keeps the service's name, duration and price of the day it was made. It is
 * paid at the sale screen (`pos:appointment-ticket`, then `appointmentId` in `pos:checkout`),
 * at the service's price of that moment; `sale_id` is the ticket that paid it.
 */
const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { vatRateIdForNewProduct } = require('./defaultVat.cjs');
const { SaleRefusal } = require('./saleRefusal.cjs');

const SERVICE_SCHEMA = Object.freeze([
  'ALTER TABLE products ADD COLUMN is_service INTEGER DEFAULT 0',
  "ALTER TABLE services ADD COLUMN category TEXT DEFAULT ''",
  'ALTER TABLE services ADD COLUMN is_active INTEGER DEFAULT 1',
  'ALTER TABLE services ADD COLUMN archived INTEGER DEFAULT 0',
  'ALTER TABLE services ADD COLUMN product_id INTEGER DEFAULT NULL',
  'ALTER TABLE appointments ADD COLUMN service_name TEXT DEFAULT NULL',
  'ALTER TABLE appointments ADD COLUMN duration INTEGER DEFAULT NULL',
  'ALTER TABLE appointments ADD COLUMN price DECIMAL(10,2) DEFAULT NULL',
  'ALTER TABLE appointments ADD COLUMN sale_id INTEGER DEFAULT NULL',
  'ALTER TABLE held_orders ADD COLUMN appointment_id INTEGER DEFAULT NULL',
]);

const STATUSES = ['scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'];
const FAMILY = 'Services';
/** Products that are goods, not services: `p` is the table's name in the query. */
const GOODS_SQL = (p) => `COALESCE(${p}.is_service, 0) = 0`;
/** Paid, and the service not given back since (`a`: appointments, `s`: services). */
const PAID_SQL = `(a.sale_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM sales r JOIN sale_items i ON i.sale_id = r.id WHERE r.refund_of = a.sale_id AND i.product_id = s.product_id))`;

const refuse = (code, message) => { throw new SaleRefusal(code, message); };
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const idOf = (value) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);
const minutes = (value, fallback) => {
  const number = Math.trunc(Number(value ?? fallback));
  if (!Number.isInteger(number) || number < 5 || number > 1440) refuse('invalid', tr('La durée va de 5 minutes à 24 heures'));
  return number;
};

/** The product the till sells for this service: made once, then kept the same as it. */
async function writeProduct({ get, run }, service) {
  const values = [service.name, service.price, service.description || '', service.category || FAMILY, service.category || FAMILY, service.is_active && !service.archived ? 1 : 0];
  const known = service.product_id ? await get('SELECT id FROM products WHERE id = ?', [service.product_id]) : null;
  if (known) {
    await run('UPDATE products SET name = ?, price = ?, description = ?, category = ?, family = ?, on_sale = ?, is_service = 1, manage_stock = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [...values, known.id]);
    return;
  }
  const vatRateId = await vatRateIdForNewProduct({ get }, undefined);
  const { lastID } = await run(
    `INSERT INTO products (name, price, description, category, family, on_sale, cost_price, stock, min_stock, unit, supplier, vat_rate_id, price_type, requires_kitchen, manage_stock, is_service)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, '', '', ?, 'ttc', 0, 0, 1)`, [...values, vatRateId]);
  await run('UPDATE services SET product_id = ? WHERE id = ?', [lastID, service.id]);
}

/** Services and appointments written before they were linked: at each start, once each. */
async function linkOldServices(db) {
  await db.runTransaction(async (tx) => {
    for (const service of await tx.all('SELECT * FROM services WHERE product_id IS NULL', [])) await writeProduct(tx, service);
    await tx.run(
      `UPDATE appointments SET
         service_name = (SELECT name FROM services s WHERE s.id = service_id),
         duration = COALESCE(duration, (SELECT duration FROM services s WHERE s.id = service_id)),
         price = COALESCE(price, (SELECT price FROM services s WHERE s.id = service_id))
       WHERE service_name IS NULL AND service_id IS NOT NULL`, []);
  });
}

const listServices = (db) => db.getData('SELECT * FROM services WHERE COALESCE(archived, 0) = 0 ORDER BY name COLLATE NOCASE');

/** Appointments still to come (or to pay today) that need this service. */
async function requireFree(get, id) {
  const { n } = await get(
    `SELECT COUNT(*) AS n FROM appointments a JOIN services s ON s.id = a.service_id
     WHERE a.service_id = ? AND a.status NOT IN ('cancelled', 'no_show') AND NOT ${PAID_SQL} AND DATE(a.appointment_date) >= DATE('now', 'localtime')`, [id]);
  if (n > 0) refuse('service-booked', n > 1 ? tr('{n} rendez-vous à venir pour ce service : changez leur service ou annulez-les d\'abord', { n }) : tr('Un rendez-vous à venir pour ce service : changez son service ou annulez-le d\'abord'));
}

/** Creates a service, or changes the one named by `id`. */
function saveService(db, sent, id = null) {
  return db.runTransaction(async (tx) => {
    const before = id === null ? null : await tx.get('SELECT * FROM services WHERE id = ? AND COALESCE(archived, 0) = 0', [idOf(id)]) ?? refuse('no-service', tr('Ce service n\'existe plus'));
    const name = text(sent?.name, 80) || refuse('invalid', tr('Le nom du service est obligatoire'));
    const amount = Number(sent?.price);
    if (sent?.price === '' || sent?.price === null || !Number.isFinite(amount) || amount < 0 || amount > 999999) refuse('invalid', tr('Prix invalide'));
    if (await tx.get('SELECT id FROM services WHERE name = ? COLLATE NOCASE AND id <> ? AND COALESCE(archived, 0) = 0', [name, before?.id ?? 0])) refuse('twin', tr('Il y a déjà un service « {name} »', { name }));
    const isActive = sent.is_active === undefined ? before?.is_active ?? 1 : sent.is_active ? 1 : 0;
    if (before && Number(before.is_active) === 1 && !isActive) await requireFree(tx.get, before.id);
    const values = [name, text(sent.description, 500), centsFromDb(amount) / 100, minutes(sent.duration, before?.duration ?? 30), text(sent.category, 40), isActive];
    const serviceId = before
      ? (await tx.run('UPDATE services SET name = ?, description = ?, price = ?, duration = ?, category = ?, is_active = ? WHERE id = ?', [...values, before.id]), before.id)
      : (await tx.run('INSERT INTO services (name, description, price, duration, category, is_active) VALUES (?, ?, ?, ?, ?, ?)', values)).lastID;
    await writeProduct(tx, await tx.get('SELECT * FROM services WHERE id = ?', [serviceId]));
    return { id: serviceId };
  });
}

/** Taken off every list; its name is free again. */
function removeService(db, id) {
  return db.runTransaction(async (tx) => {
    const service = await tx.get('SELECT * FROM services WHERE id = ? AND COALESCE(archived, 0) = 0', [idOf(id)]) ?? refuse('no-service', tr('Ce service n\'existe plus'));
    await requireFree(tx.get, service.id);
    await writeProduct(tx, { ...service, archived: 1 });
    await tx.run('UPDATE services SET archived = 1, name = ? WHERE id = ?', [`${service.name} (retiré ${service.id})`, service.id]);
    return { success: true };
  });
}

/** The appointments, of one day when `date` is given. `price`: what will be asked, or what was paid. */
async function listAppointments(db, date) {
  const rows = await db.getData(
    `SELECT a.*, ${PAID_SQL} AS paid, s.price AS price_now, s.archived, p.receipt_number
     FROM appointments a LEFT JOIN services s ON s.id = a.service_id LEFT JOIN sales p ON p.id = a.sale_id
     ${date ? 'WHERE DATE(a.appointment_date) = DATE(?)' : ''} ORDER BY a.appointment_date ASC, a.id ASC`, date ? [date] : []);
  return (rows || []).map(({ price_now: now, archived, receipt_number: receipt, ...row }) => {
    const paid = Number(row.paid) === 1;
    const live = row.service_id !== null && now !== null && Number(archived ?? 0) === 0;
    return { ...row, paid, price: !paid && live ? now : row.price, service_gone: !live, receipt_number: paid ? receipt : null };
  });
}

const unpaid = async (get, id) => {
  const row = await get(`SELECT a.*, ${PAID_SQL} AS paid, s.product_id, s.archived FROM appointments a LEFT JOIN services s ON s.id = a.service_id WHERE a.id = ?`, [idOf(id)])
    ?? refuse('no-appointment', tr('Ce rendez-vous n\'existe plus'));
  if (Number(row.paid) === 1) refuse('appointment-paid', tr('Ce rendez-vous est déjà encaissé'));
  return row;
};

/** Creates an appointment, or changes the one named by `id` (never a paid one). */
function saveAppointment(db, sent, id = null) {
  return db.runTransaction(async (tx) => {
    const before = id === null ? null : await unpaid(tx.get, id);
    const date = text(sent?.appointmentDate, 25);
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(date) || Number.isNaN(Date.parse(date))) refuse('invalid', tr('Date ou heure invalide'));
    const customer = idOf(sent.customerId) ? await tx.get('SELECT id, name, phone FROM customers WHERE id = ?', [idOf(sent.customerId)]) ?? refuse('no-customer', tr('Ce client n\'existe plus')) : null;
    const name = customer?.name ?? (text(sent.customerName, 80) || refuse('invalid', tr('Choisissez un client')));
    const service = idOf(sent.serviceId) ? await tx.get('SELECT * FROM services WHERE id = ?', [idOf(sent.serviceId)]) : null;
    const chosen = service && service.id !== before?.service_id;
    if ((idOf(sent.serviceId) && !service) || (chosen && (Number(service.archived) === 1 || Number(service.is_active) === 0))) refuse('no-service', tr('Ce service n\'est plus proposé : choisissez-en un autre'));
    const values = [customer?.id ?? null, name, customer ? customer.phone || '' : text(sent.customerPhone, 30), service?.id ?? null,
      chosen || !before ? service?.name ?? null : before.service_name, chosen || !before ? service?.price ?? null : before.price,
      service || sent.duration ? minutes(sent.duration, service?.duration ?? 30) : null, date, text(sent.notes, 500)];
    if (before) {
      await tx.run('UPDATE appointments SET customer_id = ?, customer_name = ?, customer_phone = ?, service_id = ?, service_name = ?, price = ?, duration = ?, appointment_date = ?, notes = ? WHERE id = ?', [...values, before.id]);
      return { id: before.id };
    }
    const status = STATUSES.includes(sent.status) ? sent.status : 'scheduled';
    const { lastID } = await tx.run(
      'INSERT INTO appointments (customer_id, customer_name, customer_phone, service_id, service_name, price, duration, appointment_date, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [...values, status]);
    return { id: lastID };
  });
}

function setAppointmentStatus(db, id, status) {
  if (!STATUSES.includes(status)) refuse('invalid', tr('Statut inconnu'));
  return db.runTransaction(async (tx) => {
    const row = await unpaid(tx.get, id);
    await tx.run('UPDATE appointments SET status = ? WHERE id = ?', [status, row.id]);
    return { success: true };
  });
}

/** What the sale screen opens to have an appointment paid: its service, and who it is for. */
async function appointmentTicket(db, id) {
  const row = await unpaid((...args) => db.getRow(...args), id);
  if (row.status === 'cancelled' || row.status === 'no_show') refuse('appointment-cancelled', tr('Ce rendez-vous est annulé'));
  const product = row.product_id && Number(row.archived ?? 0) === 0 ? await db.getRow('SELECT id FROM products WHERE id = ? AND COALESCE(on_sale, 1) <> 0', [row.product_id]) : null;
  if (!product) refuse('no-service', tr('Ce service n\'est plus proposé : modifiez le rendez-vous pour en choisir un autre'));
  const held = await db.getRow('SELECT id FROM held_orders WHERE appointment_id = ? ORDER BY id DESC LIMIT 1', [row.id]);
  return { appointmentId: row.id, productId: String(product.id), customerId: row.customer_id, ticketId: held?.id ?? null };
}

/** The sale that pays an appointment: refused when another one already did. */
const requireUnpaid = async (get, id) => { await unpaid(get, id); };

/** The ticket is paid; without the appointment's service on it, it paid something else. */
async function payAppointment(db, id, { saleId, lines }) {
  const row = await db.getRow('SELECT a.id, s.product_id FROM appointments a JOIN services s ON s.id = a.service_id WHERE a.id = ?', [idOf(id)]);
  const line = row && lines.find((candidate) => Number(candidate.productId) === Number(row.product_id));
  if (line) await db.runQuery("UPDATE appointments SET sale_id = ?, price = ?, status = 'completed' WHERE id = ?", [saleId, line.unitPriceCents / 100, row.id]);
}

module.exports = {
  SERVICE_SCHEMA, GOODS_SQL, linkOldServices, listServices, saveService, removeService,
  listAppointments, saveAppointment, setAppointmentStatus, appointmentTicket, requireUnpaid, payAppointment,
};
