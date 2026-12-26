/**
 * The designed Stock page's IPC (SHIP_PLAN.md §10, M6): read the products with their
 * live quantities, adjust a quantity, restock, set the low-stock threshold.
 *
 * Access (security/channelRules.cjs): the list needs Lecture on inventory, each change
 * Écriture on inventory. No free SQL; every statement is fixed and parameterised. Only
 * a product id and a number cross over: never a price, never an author. Quantities move
 * through the template's own stock logic (stock/stockLevel.cjs, as `stock:adjust`), so
 * every change leaves a stock movement under the session user's name; a threshold
 * change leaves an audit entry under the session user.
 *
 * A business refusal returns { ok: false, code, message } so the page can show a
 * translated notice; the guard's refusals (no session, no permission) are thrown.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { requirePermission, sessionAuthor } = require('../security/session.cjs');
const { setStockLevel } = require('../stock/stockLevel.cjs');
const { StockRefusal } = require('../stock/stockRefusal.cjs');
const { syncRecipes } = require('../production/recipes.cjs');
const batches = require('../stock/batches.cjs');
const { receiveDelivery, cancelDelivery, paySupplier, listDeliveries, supplierAccounts } = require('../stock/purchases.cjs');
const { fitsUnit, measureOf, quantityText, roundQuantity } = require('../stock/units.cjs');
const { GOODS_SQL } = require('../sales/services.cjs');
const { SHELF_SQL, saveVariants } = require('../stock/variants.cjs');
const { importCatalogue } = require('../stock/catalogueImport.cjs');
const { listFamilies, saveFamilies } = require('../sales/kitchenFamilies.cjs');
const { startCount, setCounted, currentCount, cancelCount, closeCount, listCounts } = require('../stock/stockCounts.cjs');

/** A restock tops a product up to this multiple of its threshold (the editor's demo rule). */
const RESTOCK_MULTIPLIER = 4;
const MAX_QUANTITY = 100000;

const refuse = (code, message) => ({ ok: false, code, message });

function registerPosStockHandlers(ipcMain, databaseManager, hasModule = async () => false) {
  const db = databaseManager;

  const rowOf = (row) => ({
    id: String(row.id),
    name: row.name,
    category: row.family || row.category || '',
    stock: Number(row.stock) || 0,
    threshold: Number(row.min_stock) || 0,
    priceCents: centsFromDb(row.price),
    costCents: row.cost_price === null || row.cost_price === undefined ? null : centsFromDb(row.cost_price),
    manageStock: !(row.manage_stock === 0 || row.manage_stock === false || row.manage_stock === '0'),
    barcode: row.barcode || null,
    ...(measureOf(row.unit) ? { unit: measureOf(row.unit).unit } : {}),
  });
  const COLUMNS = 'id, name, category, family, stock, min_stock, price, cost_price, manage_stock, barcode, unit';
  const productRow = async (id) => {
    const row = await db.getRow(`SELECT ${COLUMNS} FROM products WHERE id = ?`, [id]);
    return row ? rowOf(row) : null;
  };
  const idOf = (value) => {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  ipcMain.handle('pos:stock-list', async () => {
    // A dish made on order has no stock: its ingredients do (production/recipes.cjs).
    const dishes = await hasModule('production') ? " AND id NOT IN (SELECT product_id FROM recipes WHERE mode = 'sale')" : '';
    const rows = await db.getData(`SELECT ${COLUMNS} FROM products WHERE ${SHELF_SQL('products')} AND ${GOODS_SQL('products')}${dishes} ORDER BY name COLLATE NOCASE`);
    return (rows || []).map(rowOf);
  });

  ipcMain.handle('pos:stock-adjust', async (event, change) => {
    const author = sessionAuthor(event, 'pos:stock-adjust', change?.user_id);
    const id = idOf(change?.productId);
    const delta = Number(change?.delta);
    if (!id) return refuse('unknown-product', tr('Article introuvable'));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > MAX_QUANTITY) return refuse('invalid-quantity', tr('Quantité invalide'));
    const product = await productRow(id);
    if (!product) return refuse('unknown-product', tr('Article introuvable'));
    if (!fitsUnit(delta, product.unit)) return refuse('invalid-quantity', tr('Quantité invalide'));
    if (roundQuantity(product.stock + delta) < 0) return refuse('below-zero', tr('Stock insuffisant: {name} ({stock})', { name: product.name, stock: quantityText(product.stock, product.unit) }));
    await setStockLevel(db, {
      productId: id,
      newStock: product.stock + delta,
      reason: typeof change?.reason === 'string' && change.reason.trim() ? change.reason.trim().slice(0, 200) : 'Ajustement (page Stock)',
      reference: 'STOCK-PAGE',
      userName: author.name,
    });
    return { ok: true, product: await productRow(id) };
  });

  ipcMain.handle('pos:stock-restock', async (event, request) => {
    const author = sessionAuthor(event, 'pos:stock-restock', request?.user_id);
    const id = idOf(request?.productId);
    if (!id) return refuse('unknown-product', tr('Article introuvable'));
    const product = await productRow(id);
    if (!product) return refuse('unknown-product', tr('Article introuvable'));
    if (product.threshold <= 0) return refuse('no-threshold', tr('Aucun seuil d\'alerte pour {name}', { name: product.name }));
    const target = Math.max(product.stock, product.threshold * RESTOCK_MULTIPLIER);
    if (target === product.stock) return { ok: true, product, noChange: true };
    await setStockLevel(db, {
      productId: id,
      newStock: target,
      reason: 'Réapprovisionnement (page Stock)',
      reference: 'STOCK-PAGE',
      movementType: 'in',
      userName: author.name,
    });
    return { ok: true, product: await productRow(id) };
  });

  ipcMain.handle('pos:stock-set-threshold', async (event, change) => {
    const author = sessionAuthor(event, 'pos:stock-set-threshold', change?.user_id);
    const id = idOf(change?.productId);
    const threshold = Number(change?.threshold);
    if (!id) return refuse('unknown-product', tr('Article introuvable'));
    if (!(threshold >= 0) || threshold > MAX_QUANTITY) return refuse('invalid-quantity', tr('Seuil invalide'));
    const product = await productRow(id);
    if (!product) return refuse('unknown-product', tr('Article introuvable'));
    if (!fitsUnit(threshold, product.unit)) return refuse('invalid-quantity', tr('Seuil invalide'));
    if (product.threshold === threshold) return { ok: true, product, noChange: true };
    await db.runQuery('UPDATE products SET min_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [threshold, id]);
    await db.runQuery(
      `INSERT INTO audit_logs (timestamp, user_id, user_name, action_type, entity_type, entity_id, old_value, new_value, notes)
       VALUES (datetime('now'), ?, ?, 'PRODUCT_THRESHOLD', 'product', ?, ?, ?, ?)`,
      [author.id, author.name, id, String(product.threshold), String(threshold), `Seuil d'alerte de « ${product.name} » : ${product.threshold} → ${threshold}`]
    ).catch(() => {});
    return { ok: true, product: await productRow(id) };
  });

  // A refusal is an answer the page shows; anything else is thrown.
  const answer = (channel, work) => ipcMain.handle(channel, async (event, sent) => {
    const author = sessionAuthor(event, channel);
    try {
      return { ok: true, ...(await work(sent, author, event)) };
    } catch (error) {
      if (error instanceof StockRefusal) return refuse(error.code, error.message);
      throw error;
    }
  });

  // ── Supplier deliveries (stock/purchases.cjs; licence module `suppliers`) ──
  ipcMain.handle('pos:purchases', (_event, supplierId) => listDeliveries(db, supplierId));
  ipcMain.handle('pos:supplier-accounts', () => supplierAccounts(db));
  answer('pos:purchase-receive', async (delivery, author) => receiveDelivery(db, author, delivery, { batches: await hasModule('serial-batch') }));
  answer('pos:purchase-cancel', (id, author) => cancelDelivery(db, author, id));
  answer('pos:supplier-pay', (payment, author) => paySupplier(db, author, payment));

  // ── Batch numbers and expiry dates (stock/batches.cjs; licence module `serial-batch`) ──
  ipcMain.handle('pos:batches', () => batches.listBatches(db));
  answer('pos:batch-save', (batch, author) => batches.saveBatch(db, author, batch));
  answer('pos:batch-remove', (asked, author) => batches.removeUnits(db, author, asked));
  answer('pos:batch-trace', (number) => batches.traceBatch(db, number));
  answer('pos:batch-warning', (days) => batches.saveWarningDays(db, days));

  // ── Counting the shop (stock/stockCounts.cjs; every licence) ──
  ipcMain.handle('pos:count-current', () => currentCount(db));
  ipcMain.handle('pos:count-history', () => listCounts(db));
  answer('pos:count-start', (family, author) => startCount(db, author, family));
  answer('pos:count-set', (line) => setCounted(db, line));
  answer('pos:count-cancel', () => cancelCount(db));
  answer('pos:count-close', (options, author) => closeCount(db, author, options?.zeroMissing === true));
  answer('pos:variants-save', async (item, author) => {
    const saved = await saveVariants(db, item, author);
    await db.runTransaction(syncRecipes);
    return saved;
  });
  answer('pos:catalogue-import', async (list, author, event) => {
    if (list?.updateExisting) requirePermission(event, 'inventory', 'update');
    return importCatalogue(db, list, author, { kitchen: await hasModule('kitchen') });
  });
  // What goes to the kitchen, family by family (licence module `kitchen`).
  ipcMain.handle('pos:kitchen-families', () => listFamilies({ get: (...args) => db.getRow(...args), all: (...args) => db.getData(...args) }));
  ipcMain.handle('pos:kitchen-families-save', (_event, answers) => saveFamilies(db, answers));
}

module.exports = { registerPosStockHandlers, RESTOCK_MULTIPLIER };
