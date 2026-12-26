/**
 * Promotions and coupons (licence module `promotions`): the owner's offers, their coupon codes,
 * and what each one took off. What they are worth: promotionRules.cjs.
 *
 *   - A sale is priced with the offers running at that moment, by the main process
 *     (pricing.cjs); the sale screen shows the same figures beforehand.
 *   - An offer with a `code` works only on a ticket whose cashier typed that code. A ticket
 *     takes one code. `max_uses` counts the paid tickets the code worked on.
 *   - What a line lost is on the line (`sale_items.promo_amount`, `promo_name`), so that a
 *     return gives back what was paid for it; `sale_promotions` holds one row per offer used.
 */

const { tr } = require('../i18n/index.cjs');
const { SaleRefusal } = require('./saleRefusal.cjs');
const { LINE_KINDS, TICKET_KINDS, isRunning } = require('./promotionRules.cjs');

const PROMOTION_SCHEMA = Object.freeze([
  `CREATE TABLE IF NOT EXISTS promotions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    value INTEGER NOT NULL DEFAULT 0,
    buy_count INTEGER NOT NULL DEFAULT 0,
    free_count INTEGER NOT NULL DEFAULT 0,
    scope TEXT NOT NULL DEFAULT 'all',
    targets TEXT NOT NULL DEFAULT '[]',
    min_total INTEGER NOT NULL DEFAULT 0,
    starts_on TEXT DEFAULT NULL,
    ends_on TEXT DEFAULT NULL,
    days TEXT NOT NULL DEFAULT '[]',
    from_time TEXT DEFAULT NULL,
    to_time TEXT DEFAULT NULL,
    code TEXT DEFAULT NULL,
    max_uses INTEGER DEFAULT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sale_promotions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL,
    promotion_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    code TEXT DEFAULT NULL,
    amount DECIMAL(10,2) NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS idx_sale_promotions_sale ON sale_promotions(sale_id)',
  'CREATE INDEX IF NOT EXISTS idx_sale_promotions_promotion ON sale_promotions(promotion_id)',
  'ALTER TABLE sale_items ADD COLUMN promo_amount DECIMAL(10,2) DEFAULT 0',
  'ALTER TABLE sale_items ADD COLUMN promo_name TEXT DEFAULT NULL',
]);

const MAX_CENTS = 100000000;
const refuse = (code, message) => { throw new SaleRefusal(code, message); };
const whole = (value, min, max) => {
  const number = Number(value);
  return value !== null && value !== '' && Number.isInteger(number) && number >= min && number <= max ? number : null;
};
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
/** « ete-20 » and « ETE 20 » are not the same code; « ete20 » and « ETE20 » are. */
const codeOf = (value) => text(value, 40).toUpperCase();
const list = (value) => { try { const read = JSON.parse(value || '[]'); return Array.isArray(read) ? read : []; } catch { return []; } };

const promotionOf = (row) => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  value: Number(row.value) || 0,
  buy: Number(row.buy_count) || 0,
  free: Number(row.free_count) || 0,
  scope: row.scope,
  targets: list(row.targets).map(String),
  minCents: Number(row.min_total) || 0,
  startsOn: row.starts_on || null,
  endsOn: row.ends_on || null,
  days: list(row.days).map(Number),
  fromTime: row.from_time || null,
  toTime: row.to_time || null,
  code: row.code || null,
  maxUses: row.max_uses === null || row.max_uses === undefined ? null : Number(row.max_uses),
  active: Number(row.active) === 1,
});

/** The owner's offer, checked; a refusal in words when something is missing. */
function cleanPromotion(raw) {
  const kind = [...LINE_KINDS, ...TICKET_KINDS].includes(raw?.kind) ? raw.kind : refuse('invalid-kind', tr('Choisissez le type de promotion'));
  const onTicket = TICKET_KINDS.includes(kind);
  const name = text(raw.name, 60) || refuse('no-name', tr('Donnez un nom à la promotion'));
  const percent = ['percent', 'bundle', 'ticket_percent'].includes(kind);
  const value = whole(raw.value, 1, percent ? 100 : MAX_CENTS);
  if (value === null) refuse('invalid-value', percent ? tr('Indiquez un pourcentage entre 1 et 100') : kind === 'lot' ? tr('Indiquez le prix du lot') : tr('Indiquez le montant de la remise'));
  let buy = 0;
  let free = 0;
  if (kind === 'bundle' || kind === 'lot') {
    buy = whole(raw.buy, 2, 100) ?? refuse('invalid-count', tr('Indiquez combien d\'articles il faut prendre (2 au moins)'));
    if (kind === 'bundle') {
      free = whole(raw.free, 1, 99) ?? refuse('invalid-count', tr('Indiquez combien d\'articles sont en promotion'));
      if (free >= buy) refuse('invalid-count', tr('Il faut prendre plus d\'articles qu\'il n\'y en a en promotion'));
    }
  }
  const scope = onTicket ? 'all' : ['all', 'family', 'product'].includes(raw.scope) ? raw.scope : 'all';
  const targets = scope === 'all' ? [] : [...new Set((Array.isArray(raw.targets) ? raw.targets : []).map((one) => String(one).slice(0, 120)).filter(Boolean))].slice(0, 1000);
  if (scope !== 'all' && targets.length === 0) refuse('no-target', scope === 'family' ? tr('Choisissez au moins une famille') : tr('Choisissez au moins un produit'));
  const date = (one) => (one ? (/^\d{4}-\d{2}-\d{2}$/.test(one) && !Number.isNaN(Date.parse(one)) ? one : refuse('invalid-date', tr('Date incorrecte'))) : null);
  const time = (one) => (one ? (/^([01]\d|2[0-3]):[0-5]\d$/.test(one) ? one : refuse('invalid-time', tr('Heure incorrecte'))) : null);
  const startsOn = date(raw.startsOn);
  const endsOn = date(raw.endsOn);
  if (startsOn && endsOn && endsOn < startsOn) refuse('invalid-date', tr('La promotion finit avant de commencer'));
  const fromTime = time(raw.fromTime);
  const toTime = time(raw.toTime);
  if (fromTime && fromTime === toTime) refuse('invalid-time', tr('L\'heure de fin est la même que l\'heure de début'));
  const days = [...new Set((Array.isArray(raw.days) ? raw.days : []).map(Number).filter((day) => day >= 1 && day <= 7 && Number.isInteger(day)))].sort();
  const code = codeOf(raw.code) || null;
  return {
    name, kind, value, buy, free, scope, targets, minCents: onTicket ? whole(raw.minCents ?? 0, 0, MAX_CENTS) ?? refuse('invalid-value', tr('Montant minimum incorrect')) : 0,
    startsOn, endsOn, days: days.length === 7 ? [] : days, fromTime, toTime, code,
    maxUses: code && raw.maxUses ? whole(raw.maxUses, 1, 1000000) ?? refuse('invalid-value', tr('Nombre d\'utilisations incorrect')) : null,
    active: raw.active !== false,
  };
}

async function savePromotion(db, raw) {
  const next = cleanPromotion(raw);
  const id = whole(raw.id, 1, Number.MAX_SAFE_INTEGER);
  if (next.code && (await db.getRow('SELECT id FROM promotions WHERE code = ? AND id <> ?', [next.code, id ?? 0]))) {
    refuse('code-taken', tr('Le code « {code} » sert déjà à une autre promotion', { code: next.code }));
  }
  const values = [next.name, next.kind, next.value, next.buy, next.free, next.scope, JSON.stringify(next.targets), next.minCents, next.startsOn, next.endsOn,
    JSON.stringify(next.days), next.fromTime, next.toTime, next.code, next.maxUses, next.active ? 1 : 0];
  if (id === null) {
    const result = await db.runQuery(
      `INSERT INTO promotions (name, kind, value, buy_count, free_count, scope, targets, min_total, starts_on, ends_on, days, from_time, to_time, code, max_uses, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, values);
    return { id: result?.lastID ?? result?.id ?? null };
  }
  if (!(await db.getRow('SELECT id FROM promotions WHERE id = ?', [id]))) refuse('no-promotion', tr('Promotion introuvable'));
  await db.runQuery(
    `UPDATE promotions SET name = ?, kind = ?, value = ?, buy_count = ?, free_count = ?, scope = ?, targets = ?, min_total = ?, starts_on = ?, ends_on = ?,
       days = ?, from_time = ?, to_time = ?, code = ?, max_uses = ?, active = ? WHERE id = ?`, [...values, id]);
  return { id };
}

/** Past tickets keep what they had: `sale_promotions` holds the name. */
const removePromotion = (db, id) => db.runQuery('DELETE FROM promotions WHERE id = ?', [Number(id)]);

/** Every offer, with the tickets it was used on and what it cost the shop. */
async function listPromotions(db, now = new Date()) {
  const rows = await db.getData(
    `SELECT p.*, COUNT(u.id) AS uses, COALESCE(SUM(u.amount), 0) AS given FROM promotions p LEFT JOIN sale_promotions u ON u.promotion_id = p.id
     GROUP BY p.id ORDER BY p.active DESC, p.id DESC`);
  return (rows || []).map((row) => {
    const promotion = promotionOf(row);
    const uses = Number(row.uses) || 0;
    return { ...promotion, uses, givenCents: Math.round((Number(row.given) || 0) * 100), running: promotion.active && isRunning(promotion, now) && !(promotion.maxUses !== null && uses >= promotion.maxUses) };
  });
}

/** The offers that need no code. */
const automaticPromotions = async (db) => ((await db.getData('SELECT * FROM promotions WHERE active = 1 AND code IS NULL ORDER BY id')) || []).map(promotionOf);

const usesOf = async (get, id) => Number((await get('SELECT COUNT(*) AS n FROM sale_promotions WHERE promotion_id = ?', [id]))?.n) || 0;

/** The offer behind a code the cashier typed; a refusal when it cannot be used now. */
async function readCoupon(db, rawCode, now = new Date()) {
  const code = codeOf(rawCode);
  const row = code ? await db.getRow('SELECT * FROM promotions WHERE code = ? AND active = 1', [code]) : null;
  if (!row) refuse('no-coupon', tr('Le code « {v} » n\'existe pas', { v: code || '?' }));
  const promotion = promotionOf(row);
  if (promotion.endsOn && !isRunning({ endsOn: promotion.endsOn }, now)) refuse('coupon-over', tr('Le code « {code} » n\'est plus valable', { code }));
  if (!isRunning(promotion, now)) refuse('coupon-not-now', tr('Le code « {code} » n\'est pas valable maintenant', { code }));
  if (promotion.maxUses !== null && (await usesOf((...args) => db.getRow(...args), promotion.id)) >= promotion.maxUses) refuse('coupon-used', tr('Le code « {code} » a déjà été utilisé', { code }));
  return promotion;
}

/** Inside the sale's transaction: the last use of a code is given once. */
async function requireCoupon(get, promotion) {
  if (promotion.maxUses !== null && (await usesOf(get, promotion.id)) >= promotion.maxUses) refuse('coupon-used', tr('Vente refusée: le code « {code} » a déjà été utilisé', { code: promotion.code }));
}

/** Writes what a sale's offers took off, in its transaction. `applied`: [{ id, name, code, cents }]. */
async function recordPromotions(run, saleId, applied) {
  for (const { id, name, code, cents } of applied || []) {
    await run('INSERT INTO sale_promotions (sale_id, promotion_id, name, code, amount) VALUES (?, ?, ?, ?, ?)', [saleId, id, name, code || null, cents / 100]);
  }
}

/** A family that changes its name keeps its promotions. `db`: { all, run }. */
async function renamePromotedFamily({ all, run }, from, to) {
  for (const row of (await all("SELECT id, targets FROM promotions WHERE scope = 'family'", [])) || []) {
    const targets = list(row.targets);
    if (targets.includes(from)) await run('UPDATE promotions SET targets = ? WHERE id = ?', [JSON.stringify([...new Set(targets.map((name) => (name === from ? to : name)))]), row.id]);
  }
}

module.exports = { PROMOTION_SCHEMA, savePromotion, removePromotion, listPromotions, automaticPromotions, readCoupon, requireCoupon, recordPromotions, renamePromotedFamily };
