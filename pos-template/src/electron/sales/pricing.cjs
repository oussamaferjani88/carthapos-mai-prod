/**
 * The price of a ticket, decided in the main process only (SHIP_PLAN.md §9, M5).
 *
 * Inputs are the product rows read from SQLite (never prices from the renderer) and
 * the cart's lines { productId, quantity }. Everything is integer cents.
 *
 * Tax model (the template's own fields, one consistent reading):
 *   - a product's VAT rate is its `vat_rate_id` row in `vat_rates` when that row is
 *     active, else 0; with the `taxEnabled` setting off every rate is 0;
 *   - `price_type` 'ttc' (the default): the price includes VAT, which is extracted:
 *     vat = round(line × rate / (100 + rate)); 'ht': VAT is added on top:
 *     vat = round(line × rate / 100), line total = line + vat;
 *   - the ticket discount (percent of the gross, or an amount, capped at the gross) is
 *     taken off the VAT-inclusive gross; the VAT shrinks in proportion;
 *   - a promotion on an article comes off its line first (promotionRules.cjs), its VAT in
 *     proportion; a promotion on the ticket comes off the lines left, then the discount;
 *   - a loyalty reward comes off what is left (loyalty.cjs `rewardCents`), the same way:
 *     `discountCents` is all of it together, `rewardCents` the reward's part and
 *     `offerCents` the promotions'.
 *
 * The renderer shows the same figures with the vendored `ticketTotals`
 * (frontend .../widgets/salesData.ts); tests/layout-renderer pins the two together.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { OptionRefusal, chooseOptions, detailOf, lineId, loadGroups, parseLineId } = require('./productOptions.cjs');
const { isItemSql } = require('../stock/variants.cjs');
const { rewardCents } = require('./loyalty.cjs');
const { promotionOffers } = require('./promotionRules.cjs');
const { SaleRefusal } = require('./saleRefusal.cjs');
const { articlesOf, fitsUnit, measureOf, roundQuantity } = require('../stock/units.cjs');

const MAX_LINES = 200;
const MAX_QUANTITY = 9999;
const METHODS = Object.freeze(['cash', 'card', 'other']);

/**
 * The cart's lines, merged per product and choices; throws on anything malformed. A line's
 * `productId` is the line's id (« 12 », or « 12~3.7 » with its choices: productOptions.cjs).
 */
function normaliseLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) throw new SaleRefusal('empty-cart', tr('Vente refusée: le ticket est vide'));
  if (lines.length > MAX_LINES) throw new SaleRefusal('invalid-line', tr('Vente refusée: plus de {MAX_LINES} lignes', { MAX_LINES }));
  const merged = new Map();
  for (const line of lines) {
    const parsed = parseLineId(line?.productId);
    const quantity = Number(line?.quantity);
    if (!parsed) throw new SaleRefusal('invalid-line', tr('Vente refusée: article invalide'));
    // Three decimals at most here; whether this product takes them: priceTicket.
    if (!(quantity > 0) || quantity > MAX_QUANTITY || !fitsUnit(quantity, 'kg')) {
      throw new SaleRefusal('invalid-quantity', tr('Vente refusée: quantité invalide'));
    }
    const id = lineId(parsed.productId, parsed.optionIds);
    merged.set(id, { ...parsed, quantity: roundQuantity((merged.get(id)?.quantity || 0) + quantity) });
  }
  for (const { quantity } of merged.values()) {
    if (quantity > MAX_QUANTITY) throw new SaleRefusal('invalid-quantity', tr('Vente refusée: quantité invalide'));
  }
  return [...merged.values()].map(({ productId, optionIds, quantity }) => ({ productId, quantity, ...(optionIds.length > 0 ? { optionIds } : {}) }));
}

/** A discount { type: 'percent' | 'amount', value } or null; throws when malformed. */
function normaliseDiscount(discount) {
  if (discount === null || discount === undefined) return null;
  const value = Number(discount.value);
  if (discount.type === 'percent' && Number.isFinite(value) && value >= 0 && value <= 100) return { type: 'percent', value };
  if (discount.type === 'amount' && Number.isInteger(value) && value >= 0) return { type: 'amount', value };
  throw new SaleRefusal('invalid-discount', tr('Vente refusée: remise invalide'));
}

/** VAT (cents) and VAT-inclusive total (cents) of one line. */
function lineAmounts(unitPriceCents, quantity, ratePercent, priceType) {
  const base = Math.round(unitPriceCents * quantity);
  if (!ratePercent) return { totalCents: base, vatCents: 0 };
  if (priceType === 'ht') {
    const vatCents = Math.round((base * ratePercent) / 100);
    return { totalCents: base + vatCents, vatCents };
  }
  return { totalCents: base, vatCents: Math.round((base * ratePercent) / (100 + ratePercent)) };
}

/**
 * The ticket's figures from priced lines [{ unitPriceCents, quantity, vatRate, priceType }]
 * and a normalised discount; with a `reward`, the lines also carry { productId, parentId,
 * ownPriceCents }; a promotion's part is `offerCents` on its line, or `ticketOfferCents` for
 * the whole ticket. Pure: the same function the renderer mirrors.
 */
function ticketTotals(lines, discount, reward = null, ticketOfferCents = 0) {
  let grossCents = 0;
  let netCents = 0;
  let vatCents = 0;
  let itemCount = 0;
  const priced = lines.map((line) => {
    const amounts = lineAmounts(line.unitPriceCents, line.quantity, line.vatRate, line.priceType);
    const net = amounts.totalCents - (line.offerCents || 0);
    const lineVat = line.offerCents ? Math.round((amounts.vatCents * net) / amounts.totalCents) : amounts.vatCents;
    grossCents += amounts.totalCents;
    netCents += net;
    vatCents += lineVat;
    itemCount += articlesOf(line.quantity, line.unit);
    return { ...line, lineTotalCents: amounts.totalCents, vatCents: lineVat };
  });
  const offerCents = grossCents - netCents + ticketOfferCents;
  const remaining = grossCents - offerCents;
  let discountCents = offerCents;
  if (discount?.type === 'percent') discountCents += Math.round((remaining * discount.value) / 100);
  if (discount?.type === 'amount') discountCents += Math.min(discount.value, remaining);
  let offered = 0;
  if (reward) {
    offered = rewardCents(reward, lines.map((line) => ({ productId: line.productId, parentId: line.parentId, ownCents: lineAmounts(line.ownPriceCents, 1, line.vatRate, line.priceType).totalCents })), grossCents - discountCents);
    discountCents += offered;
  }
  const totalCents = grossCents - discountCents;
  const taxCents = netCents > 0 ? Math.round((vatCents * totalCents) / netCents) : 0;
  return { lines: priced, itemCount, grossCents, discountCents, taxCents, subtotalCents: totalCents - taxCents, totalCents, ...(reward ? { rewardCents: offered } : {}), ...(offerCents > 0 ? { offerCents } : {}) };
}

/** Whether VAT applies (the `taxEnabled` setting; absent = on, as Sales.jsx). */
async function taxEnabled(db) {
  const row = await db.getRow("SELECT value FROM settings WHERE key = 'taxEnabled'").catch(() => null);
  return !row || row.value === 'true' || row.value === true || row.value === 1 || row.value === '1';
}

/**
 * Prices the cart from the database. Returns the totals plus, per line, the product's
 * name, stock and stock rule, for the checkout to check and record. `promotions`: the
 * offers that may apply (the running ones do): `applied` says which did, for how much.
 */
async function priceTicket(db, rawLines, rawDiscount, reward = null, promotions = [], now = new Date()) {
  const lines = normaliseLines(rawLines);
  const discount = normaliseDiscount(rawDiscount);
  const ids = [...new Set(lines.map((line) => line.productId))];
  const rows = await db.getData(
    `SELECT p.id, p.parent_id, p.name, p.price, p.stock, p.manage_stock, p.price_type, p.unit, p.family, p.category, v.rate AS vat_rate, v.is_active AS vat_active,
            ${isItemSql('p')} AS is_item
     FROM products p LEFT JOIN vat_rates v ON v.id = p.vat_rate_id
     WHERE p.id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  const byId = new Map((rows || []).map((row) => [Number(row.id), row]));
  const withTax = await taxEnabled(db);
  const groups = await loadGroups(db, ids);
  const priced = lines.map(({ productId, quantity, optionIds = [] }) => {
    const row = byId.get(productId);
    if (!row) throw new SaleRefusal('unknown-product', tr('Vente refusée: article #{productId} introuvable', { productId }));
    if (Number(row.is_item) === 1) throw new SaleRefusal('options-missing', tr('Vente refusée: « {name} » : choisissez la taille ou la couleur', { name: row.name }));
    if (!fitsUnit(quantity, row.unit)) throw new SaleRefusal('invalid-quantity', tr('Vente refusée: « {name} » se vend en quantité entière', { name: row.name }));
    const rate = withTax && row.vat_rate !== null && row.vat_rate !== undefined && Number(row.vat_active) !== 0 ? Number(row.vat_rate) || 0 : 0;
    let options;
    try {
      options = chooseOptions(row.name, groups.get(productId), optionIds);
    } catch (error) {
      throw error instanceof OptionRefusal ? new SaleRefusal(error.code, tr('Vente refusée: {message}', { message: error.message })) : error;
    }
    return {
      id: lineId(productId, optionIds),
      productId,
      parentId: row.parent_id ?? null,
      family: row.family || row.category || '',
      name: row.name,
      options,
      detail: detailOf(options),
      quantity,
      ...(measureOf(row.unit) ? { unit: measureOf(row.unit).unit } : {}),
      unitPriceCents: centsFromDb(row.price) + options.reduce((sum, option) => sum + option.priceCents, 0),
      ownPriceCents: centsFromDb(row.price),
      vatRate: rate,
      priceType: row.price_type === 'ht' ? 'ht' : 'ttc',
      stock: Number(row.stock) || 0,
      manageStock: !(row.manage_stock === 0 || row.manage_stock === false || row.manage_stock === '0'),
    };
  });
  const offers = promotionOffers(priced, promotions, now);
  const withOffers = priced.map((line, index) => (offers.lines[index] ? { ...line, offerCents: offers.lines[index].cents, offerName: offers.lines[index].name } : line));
  const codes = new Map(promotions.map((promotion) => [promotion.id, promotion.code]));
  return {
    discount, ...ticketTotals(withOffers, discount, reward, offers.ticket?.cents || 0),
    applied: offers.applied.map((offer) => ({ ...offer, code: codes.get(offer.id) || null })), ticketOffer: offers.ticket,
  };
}

module.exports = { MAX_LINES, MAX_QUANTITY, METHODS, SaleRefusal, normaliseLines, normaliseDiscount, lineAmounts, ticketTotals, taxEnabled, priceTicket };
