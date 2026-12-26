/**
 * How many orders may wait to be paid at the same time (tables, takeaway, held tickets):
 * the shop's setting `maxOpenOrders` (Paramètres → Général), 1 to 100, 20 until it is set.
 */
const { tr } = require('../i18n/index.cjs');
const KEY = 'maxOpenOrders';
const DEFAULT_OPEN_ORDERS = 20;
const MAX_OPEN_ORDERS = 100;

const isOpenOrdersLimit = (value) => /^\d{1,3}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= MAX_OPEN_ORDERS;

async function openOrdersLimit(db) {
  const row = await db.getRow('SELECT value FROM settings WHERE key = ?', [KEY]).catch(() => null);
  return isOpenOrdersLimit(row?.value) ? Number(row.value) : DEFAULT_OPEN_ORDERS;
}

/** The refusal of one more order when the shop is at its limit, else null. */
async function openOrdersRefusal(db) {
  const [held, limit] = await Promise.all([db.getRow('SELECT COUNT(*) AS n FROM held_orders'), openOrdersLimit(db)]);
  if ((held?.n || 0) < limit) return null;
  return { ok: false, code: 'hold-limit', message: tr('Déjà {n} commandes en attente de paiement (maximum : {limit}). Encaissez-en une, ou changez ce nombre dans Paramètres → Général.', { n: held.n, limit }) };
}

module.exports = { DEFAULT_OPEN_ORDERS, MAX_OPEN_ORDERS, isOpenOrdersLimit, openOrdersRefusal };
