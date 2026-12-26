/**
 * The checks `add-sale` (the template's own sale screen, Sales.jsx)
 * now makes before it records anything (SHIP_PLAN.md §10, M6 security follow-up a).
 *
 * That screen keeps its own tax arithmetic (VAT added to the line total, §9.1), so
 * it is not routed through `pos:checkout`; instead the same principles apply here:
 *   - every line is a known product, a whole positive quantity, at the DATABASE price
 *     (a different price is refused and logged: the screen cannot lower a price);
 *   - the money is consistent with those prices: 0 ≤ discount ≤ gross, 0 ≤ tax ≤ gross,
 *     and total = gross − discount (VAT inside the prices) or the designed checkout's own
 *     figure for those lines and that discount (TTC VAT included, HT VAT added, the
 *     discount off the VAT-inclusive gross: pricing.cjs), to the cent. VAT is added on
 *     top only where a product is priced HT: "gross − discount + tax" on TTC prices
 *     charged the VAT twice and is refused; a subtotal, when sent, is the gross or the gross less the tax;
 *   - a paid sale cannot take more than the stock of a stock-managed product (checked
 *     again inside the transaction by `stockCheck`).
 * Lines are read as { id, price } or { product_id, unit_price } (the second
 * is what an older screen sent).
 */

const { tr } = require('../i18n/index.cjs');
const { fitsUnit, roundQuantity } = require('../stock/units.cjs');
const { isItemSql } = require('../stock/variants.cjs');
const { centsFromDb } = require('../money.cjs');
const { priceTicket } = require('./pricing.cjs');
const { loadGroups } = require('./productOptions.cjs');

const CENT = 1;

function refuse(message) {
  const error = new Error(tr('Vente refusée: {message}', { message }));
  error.code = 'legacy-sale-refused';
  return error;
}

/** The sale's lines normalised to { id, name, quantity, price } with DB prices; throws a refusal. */
async function checkLegacySale(db, sale, { userId } = {}) {
  const items = Array.isArray(sale?.items) ? sale.items : [];
  if (items.length === 0) throw new Error('Sale must contain at least one item');
  const lines = items.map((item) => ({
    ...item,
    id: Number(item?.id ?? item?.product_id),
    quantity: Number(item?.quantity),
    price: item?.price ?? item?.unit_price,
  }));
  for (const line of lines) {
    if (!Number.isInteger(line.id) || line.id <= 0) throw refuse('article invalide');
    if (!(line.quantity > 0)) throw refuse(tr('quantité invalide'));
  }
  const ids = [...new Set(lines.map((line) => line.id))];
  const rows = await db.getData(`SELECT id, name, price, unit, ${isItemSql('products')} AS is_item FROM products WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  const byId = new Map((rows || []).map((row) => [Number(row.id), row]));
  const groups = await loadGroups(db, ids);
  let grossCents = 0;
  for (const line of lines) {
    const product = byId.get(line.id);
    if (!product) throw refuse(`article #${line.id} introuvable`);
    if (Number(product.is_item) === 1) throw refuse(tr('« {name} » : choisissez la taille ou la couleur', { name: product.name }));
    if (!fitsUnit(line.quantity, product.unit)) throw refuse(tr('quantité invalide'));
    const needed = (groups.get(line.id) || []).find((group) => group.min > 0);
    if (needed) throw refuse(tr('« {name} » se vend avec un choix (« {name2} »), depuis l\'écran Ventes', { name: product.name, name2: needed.name }));
    // This path records plain products only.
    delete line.options;
    delete line.detail;
    const dbCents = centsFromDb(product.price);
    if (line.price !== undefined && line.price !== null && Math.abs(centsFromDb(line.price) - dbCents) > 0) {
      console.warn(`[SECURITY] add-sale price refused for user ${userId}: ${product.name} sent ${line.price}, database ${product.price}`);
      throw refuse(tr('prix de « {name} » différent du prix enregistré', { name: product.name }));
    }
    line.price = dbCents / 100;
    line.name = line.name || product.name;
    grossCents += Math.round(dbCents * line.quantity);
  }

  const discount = centsFromDb(sale.discount);
  const tax = centsFromDb(sale.tax);
  const total = centsFromDb(sale.total);
  // The ticket as the designed checkout prices it (VAT from the products' rates), read
  // only when the simpler forms do not fit; null when it cannot be priced.
  let ticket;
  const pricedTicket = async () => {
    if (ticket === undefined) {
      try {
        ticket = await priceTicket(
          db,
          lines.map((line) => ({ productId: line.id, quantity: line.quantity })),
          discount > 0 ? { type: 'amount', value: discount } : null,
        );
      } catch {
        ticket = null;
      }
    }
    return ticket;
  };
  const maxDiscount = discount > grossCents ? Math.max(grossCents, (await pricedTicket())?.grossCents ?? 0) : grossCents;
  if (discount < 0 || discount > maxDiscount) throw refuse('remise invalide');
  if (tax < 0 || tax > Math.max(grossCents, maxDiscount)) throw refuse('TVA invalide');
  const included = grossCents - discount;
  const fitsSimple = Math.abs(total - included) <= CENT;
  const fitsPriced = !fitsSimple && (await pricedTicket()) !== null && Math.abs(total - ticket.totalCents) <= CENT;
  if (!fitsSimple && !fitsPriced) {
    console.warn(`[SECURITY] add-sale total refused for user ${userId}: sent ${sale.total}, gross ${grossCents / 100}`);
    throw refuse(tr('le total ne correspond pas aux articles'));
  }
  if (sale.subtotal !== undefined && sale.subtotal !== null) {
    const subtotal = centsFromDb(sale.subtotal);
    const fits = [grossCents, grossCents - tax, grossCents - discount, grossCents - discount - tax].some((value) => Math.abs(subtotal - value) <= CENT);
    if (!fits) throw refuse(tr('le sous-total ne correspond pas aux articles'));
  }
  return lines;
}

/** Inside the transaction: a paid sale may not take more than a managed product's stock. */
function stockCheck(lines) {
  return async ({ all }) => {
    const needed = new Map();
    for (const line of lines) needed.set(line.id, roundQuantity((needed.get(line.id) || 0) + line.quantity));
    const ids = [...needed.keys()];
    const rows = await all(`SELECT id, name, stock, manage_stock FROM products WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    for (const row of rows) {
      const managed = !(row.manage_stock === 0 || row.manage_stock === false || row.manage_stock === '0');
      if (managed && (Number(row.stock) || 0) < needed.get(Number(row.id))) {
        throw refuse(tr('stock insuffisant pour « {name} » ({v})', { name: row.name, v: Number(row.stock) || 0 }));
      }
    }
  };
}

module.exports = { checkLegacySale, stockCheck };
