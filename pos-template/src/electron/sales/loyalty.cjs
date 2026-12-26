/**
 * The loyalty programme (licence module `loyalty`): what a sale earns, the rewards points
 * buy, and the journal of every point given or taken.
 *
 *   - The rule and the levels are the `loyaltyProgram` setting; rewards are rows. All of it
 *     is in the shop's database, so a backup holds it.
 *   - `customers.loyalty_points` is the balance. It only moves through `movePoints`, which
 *     writes the journal line (`loyalty_movements`) in the same transaction.
 *   - A reward is an amount off, a percentage off, or one unit of a product for free. Its
 *     worth is computed in the main process (`rewardCents`); the renderer shows the same
 *     figure (frontend .../widgets/salesData.ts), pinned together by tests/layout-renderer.
 *   - A level is about the points a customer ever gained: using a reward never lowers it.
 */

const { tr } = require('../i18n/index.cjs');
const { SaleRefusal } = require('./saleRefusal.cjs');

const LOYALTY_SCHEMA = Object.freeze([
  `CREATE TABLE IF NOT EXISTS loyalty_rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    points_cost INTEGER NOT NULL,
    type TEXT NOT NULL,
    value INTEGER NOT NULL DEFAULT 0,
    product_id INTEGER DEFAULT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS loyalty_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    sale_id INTEGER DEFAULT NULL,
    kind TEXT NOT NULL,
    points INTEGER NOT NULL,
    label TEXT DEFAULT '',
    user_name TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS idx_loyalty_movements_customer ON loyalty_movements(customer_id)',
  'CREATE INDEX IF NOT EXISTS idx_loyalty_movements_sale ON loyalty_movements(sale_id)',
]);

const REWARD_TYPES = Object.freeze(['amount', 'percent', 'product']);
const MAX_POINTS = 1000000;
const PROGRAM_KEY = 'loyaltyProgram';
/** 1 point for each 1.00 spent. The highest level first. */
const DEFAULT_PROGRAM = Object.freeze({
  points: 1,
  perCents: 100,
  levels: Object.freeze([
    { name: 'Platine', min: 1000 }, { name: 'Or', min: 500 }, { name: 'Argent', min: 200 }, { name: 'Bronze', min: 0 },
  ]),
});

/** SQL: the points a customer spent on rewards (level = balance + these). */
const POINTS_USED_SQL = `(SELECT COALESCE(-SUM(m.points), 0) FROM loyalty_movements m WHERE m.customer_id = customers.id AND m.kind IN ('reward', 'reward-back'))`;

const whole = (value, min, max) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : null;
};
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Levels cleaned: named, one per threshold, the highest first, always one that starts at 0. */
function cleanLevels(levels) {
  const byMin = new Map();
  for (const level of Array.isArray(levels) ? levels : []) {
    const name = text(level?.name, 30);
    const min = whole(level?.min, 0, MAX_POINTS);
    if (name && min !== null) byMin.set(min, { name, min });
  }
  const sorted = [...byMin.values()].sort((a, b) => b.min - a.min);
  if (sorted.length === 0) return null;
  sorted[sorted.length - 1] = { ...sorted[sorted.length - 1], min: 0 };
  return sorted;
}

/** `get(sql, params)`: the manager's getRow or a transaction's get. */
async function readProgram(get) {
  const row = await get('SELECT value FROM settings WHERE key = ?', [PROGRAM_KEY]);
  let saved = null;
  try { saved = JSON.parse(row?.value || 'null'); } catch { /* unreadable: the default rule */ }
  return {
    points: whole(saved?.points, 1, 1000) ?? DEFAULT_PROGRAM.points,
    perCents: whole(saved?.perCents, 1, 100000000) ?? DEFAULT_PROGRAM.perCents,
    levels: cleanLevels(saved?.levels) ?? DEFAULT_PROGRAM.levels.map((level) => ({ ...level })),
  };
}

/** Saves the parts given (the rule, the levels) and returns the whole programme. */
async function saveProgram(db, change) {
  const now = await readProgram((...args) => db.getRow(...args));
  const next = { ...now };
  if (change?.points !== undefined || change?.perCents !== undefined) {
    const points = whole(change.points, 1, 1000);
    const perCents = whole(change.perCents, 1, 100000000);
    if (points === null || perCents === null) throw new SaleRefusal('invalid-rule', tr('Règle refusée: indiquez des nombres plus grands que zéro'));
    Object.assign(next, { points, perCents });
  }
  if (change?.levels !== undefined) {
    const levels = cleanLevels(change.levels);
    if (!levels) throw new SaleRefusal('invalid-levels', tr('Niveaux refusés: gardez au moins un niveau'));
    next.levels = levels;
  }
  await db.runQuery('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [PROGRAM_KEY, JSON.stringify(next)]);
  return next;
}

/** What a ticket of `totalCents` earns. */
const pointsFor = (totalCents, program) => Math.max(0, Math.floor((totalCents * program.points) / program.perCents));

const rewardOf = (row) => ({
  id: row.id,
  name: row.name,
  cost: Number(row.points_cost),
  type: row.type,
  value: Number(row.value) || 0,
  productId: row.product_id ? String(row.product_id) : null,
  productName: row.product_name || '',
  active: Number(row.active) === 1,
});
const REWARD_SQL = `SELECT r.*, p.name AS product_name FROM loyalty_rewards r LEFT JOIN products p ON p.id = r.product_id`;

async function listRewards(db) {
  return ((await db.getData(`${REWARD_SQL} ORDER BY r.points_cost, r.id`)) || []).map(rewardOf);
}

async function saveReward(db, reward) {
  const name = text(reward?.name, 60);
  const cost = whole(reward?.cost, 1, MAX_POINTS);
  const type = REWARD_TYPES.includes(reward?.type) ? reward.type : null;
  if (!name) throw new SaleRefusal('no-name', tr('Donnez un nom à la récompense'));
  if (cost === null) throw new SaleRefusal('invalid-cost', tr('Indiquez combien de points elle coûte'));
  if (!type) throw new SaleRefusal('invalid-reward', tr('Récompense inconnue'));
  let value = 0;
  let productId = null;
  if (type === 'product') {
    productId = whole(reward.productId, 1, Number.MAX_SAFE_INTEGER);
    const product = productId === null ? null : await db.getRow('SELECT id, parent_id FROM products WHERE id = ?', [productId]);
    if (!product) throw new SaleRefusal('unknown-product', tr('Choisissez le produit offert'));
  } else {
    value = whole(reward.value, 1, type === 'percent' ? 100 : 100000000);
    if (value === null) throw new SaleRefusal('invalid-value', type === 'percent' ? tr('Indiquez un pourcentage entre 1 et 100') : tr('Indiquez le montant offert'));
  }
  const values = [name, cost, type, value, productId, reward.active === false ? 0 : 1];
  const id = whole(reward.id, 1, Number.MAX_SAFE_INTEGER);
  if (id === null) {
    const result = await db.runQuery('INSERT INTO loyalty_rewards (name, points_cost, type, value, product_id, active) VALUES (?, ?, ?, ?, ?, ?)', values);
    return { id: result?.lastID ?? result?.id ?? null };
  }
  if (!(await db.getRow('SELECT id FROM loyalty_rewards WHERE id = ?', [id]))) throw new SaleRefusal('no-reward', tr('Récompense introuvable'));
  await db.runQuery('UPDATE loyalty_rewards SET name = ?, points_cost = ?, type = ?, value = ?, product_id = ?, active = ? WHERE id = ?', [...values, id]);
  return { id };
}

const removeReward = (db, id) => db.runQuery('DELETE FROM loyalty_rewards WHERE id = ?', [Number(id)]);

/** The reward a cashier chose, as the shop defines it now; a refusal when it is not offered. */
async function readReward(db, rawId) {
  const id = whole(rawId, 1, Number.MAX_SAFE_INTEGER);
  const row = id === null ? null : await db.getRow(`${REWARD_SQL} WHERE r.id = ?`, [id]);
  if (!row || Number(row.active) !== 1) throw new SaleRefusal('no-reward', tr('Vente refusée: cette récompense n\'est plus proposée'));
  return rewardOf(row);
}

/**
 * What a reward takes off, never more than `remainingCents` (the ticket after its own
 * discount). `lines`: [{ productId, parentId, ownCents }], ownCents = one unit of the product
 * alone, VAT included, without its supplements (they stay paid). 0: nothing on the ticket
 * for it. Of several sizes, the dearest one is offered.
 */
function rewardCents(reward, lines, remainingCents) {
  if (!reward) return 0;
  let worth = 0;
  if (reward.type === 'percent') worth = Math.round((remainingCents * reward.value) / 100);
  else if (reward.type === 'amount') worth = reward.value;
  else {
    const free = lines.filter((line) => [line.productId, line.parentId].some((id) => id !== null && id !== undefined && String(id) === reward.productId));
    worth = Math.max(0, ...free.map((line) => line.ownCents));
  }
  return Math.max(0, Math.min(worth, remainingCents));
}

/** Moves a customer's points and writes why, in the caller's transaction. Never below 0. */
async function movePoints({ run, get }, { customerId, saleId = null, kind, points, label = '', userName = '' }) {
  const row = await get('SELECT loyalty_points FROM customers WHERE id = ?', [customerId]);
  if (!row) return 0;
  const before = Number(row.loyalty_points) || 0;
  const moved = Math.max(points, -before);
  if (moved === 0) return 0;
  await run("UPDATE customers SET loyalty_points = ?, updated_at = datetime('now') WHERE id = ?", [before + moved, customerId]);
  await run('INSERT INTO loyalty_movements (customer_id, sale_id, kind, points, label, user_name) VALUES (?, ?, ?, ?, ?, ?)',
    [customerId, saleId, kind, moved, label, userName]);
  return moved;
}

/** The points of a sale just recorded: the reward first, then what the paid total earns. */
async function applySale(tx, { customerId, saleId, totalCents, program, reward = null, userName }) {
  if (reward) await movePoints(tx, { customerId, saleId, kind: 'reward', points: -reward.cost, label: reward.name, userName });
  await movePoints(tx, { customerId, saleId, kind: 'earn', points: pointsFor(totalCents, program), userName });
}

/** Refuses a reward the customer cannot pay for; runs inside the sale's transaction. */
async function requirePoints(get, customerId, reward) {
  const row = await get('SELECT name, loyalty_points FROM customers WHERE id = ?', [customerId]);
  const points = Number(row?.loyalty_points) || 0;
  if (points < reward.cost) {
    throw new SaleRefusal('not-enough-points', tr('Vente refusée: {v} a {points} points, « {name} » en demande {cost}', { v: row?.name || 'ce client', points, name: reward.name, cost: reward.cost }));
  }
}

/**
 * A return: the points of the money given back are taken, in proportion of what the sale
 * earned (so several returns add up exactly); the reward's points come back once the whole
 * ticket did.
 */
async function applyRefund(tx, { sale, refundId, totalCents, leftCents, everything, userName }) {
  const sumOf = async (sql, params) => Number((await tx.get(`SELECT COALESCE(SUM(points), 0) AS n FROM loyalty_movements WHERE ${sql}`, params))?.n) || 0;
  const earned = await sumOf("kind = 'earn' AND sale_id = ?", [sale.id]);
  const taken = -(await sumOf("kind = 'refund' AND sale_id IN (SELECT id FROM sales WHERE refund_of = ?)", [sale.id]));
  const keeps = everything || totalCents <= 0 ? 0 : Math.floor((earned * leftCents) / totalCents);
  const take = Math.max(0, earned - keeps - taken);
  const customerId = sale.customer_id;
  if (take > 0) await movePoints(tx, { customerId, saleId: refundId, kind: 'refund', points: -take, userName });
  const used = everything ? -(await sumOf("kind = 'reward' AND sale_id = ?", [sale.id])) : 0;
  if (used > 0) await movePoints(tx, { customerId, saleId: refundId, kind: 'reward-back', points: used, userName });
}

/** What the receipt says of a sale's (or a return's) points. */
async function receiptPoints(db, { saleId, customerId }) {
  const rows = (await db.getData('SELECT kind, points FROM loyalty_movements WHERE sale_id = ?', [saleId])) || [];
  const sum = (kinds) => rows.filter((row) => kinds.includes(row.kind)).reduce((total, row) => total + Number(row.points), 0);
  const row = await db.getRow('SELECT loyalty_points FROM customers WHERE id = ?', [customerId]);
  return { gained: sum(['earn', 'refund']), used: sum(['reward', 'reward-back']), balance: Number(row?.loyalty_points) || 0 };
}

/** The owner's own correction. `points`: how many to add (or take, when negative). */
async function adjustPoints(db, { customerId, points, reason }, author) {
  const id = whole(customerId, 1, Number.MAX_SAFE_INTEGER);
  const change = whole(points, -MAX_POINTS, MAX_POINTS);
  if (id === null || change === null || change === 0) throw new SaleRefusal('invalid-points', tr('Indiquez combien de points ajouter ou retirer'));
  return db.runTransaction(async (tx) => {
    const row = await tx.get('SELECT loyalty_points FROM customers WHERE id = ?', [id]);
    if (!row) throw new SaleRefusal('no-customer', tr('Client introuvable'));
    if ((Number(row.loyalty_points) || 0) + change < 0) throw new SaleRefusal('invalid-points', tr('Ce client n\'a que {v} points', { v: Number(row.loyalty_points) || 0 }));
    await movePoints(tx, { customerId: id, kind: 'adjust', points: change, label: text(reason, 120), userName: author.name });
    return { balance: (Number(row.loyalty_points) || 0) + change };
  });
}

/** A customer's last movements, the newest first. */
async function pointsHistory(db, customerId) {
  const rows = await db.getData(
    `SELECT m.id, m.kind, m.points, m.label, m.user_name, m.created_at, s.receipt_number FROM loyalty_movements m
     LEFT JOIN sales s ON s.id = m.sale_id WHERE m.customer_id = ? ORDER BY m.id DESC LIMIT 100`, [Number(customerId)]);
  return (rows || []).map((row) => ({
    id: row.id, kind: row.kind, points: Number(row.points), label: row.label || '', user: row.user_name || '', createdAt: row.created_at, receiptNumber: row.receipt_number || '',
  }));
}

module.exports = {
  LOYALTY_SCHEMA, REWARD_TYPES, DEFAULT_PROGRAM, POINTS_USED_SQL, readProgram, saveProgram, pointsFor, listRewards, saveReward, removeReward, readReward,
  rewardCents, movePoints, applySale, requirePoints, applyRefund, receiptPoints, adjustPoints, pointsHistory,
};
