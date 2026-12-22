/**
 * Sets one product's stock and records the movement, in one transaction: the ONE place
 * that moves stock by hand. Moved from the `stock:adjust` handler
 * (ipc-stock-handlers.cjs), which now calls it; the designed Stock page's channels
 * (ipc-pos-stock-handlers.cjs, M6) call it too.
 *
 * Same rules as before: the new level is rounded (three decimals for a weight) and never below zero; no change is a
 * no-op ({ id: null, noChange: true }); an 'adjustment' becomes 'in' or 'out' by its sign;
 * the movement carries the reason, the reference and the author's name (always the
 * session user's, set by the caller).
 */

const { measureOf, roundQuantity } = require('./units.cjs');

/**
 * Moves a product's stock by `delta` inside the caller's transaction, with its movement
 * (deliveries and counts move many products at once). Never below zero: units already
 * gone cannot leave twice.
 */
async function moveStock({ run, get, all }, { productId, delta, type, reason = '', reference = '', userName = '' }) {
  const product = await get('SELECT stock, name FROM products WHERE id = ?', [productId]);
  const before = product.stock || 0;
  const after = Math.max(0, roundQuantity(before + delta));
  if (after === before) return { id: null, noChange: true };
  await run('UPDATE products SET stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [after, productId]);
  // Required here: batches.cjs moves stock too.
  await require('./batches.cjs').settleBatches({ run, get, all }, productId);
  const movement = await run(
    `INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, reference, user_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [productId, product.name, type, roundQuantity(Math.abs(after - before)), before, after, reason || '', reference || '', userName || '']
  );
  return { id: movement.lastID, stock_before: before, stock_after: after, movement_type: type };
}

async function setStockLevel(databaseManager, { productId, newStock, reason = '', reference = '', movementType = 'adjustment', userName = '' }) {
  return databaseManager.runTransaction(async ({ run, get, all }) => {
    const product = await get('SELECT stock, unit FROM products WHERE id = ?', [productId]);
    if (!product) throw new Error('Product not found');
    const stockBefore = product.stock || 0;
    const target = Math.max(0, measureOf(product.unit)?.decimals ? roundQuantity(newStock) : Math.round(newStock));
    if (target === stockBefore) return { id: null, noChange: true };
    const diff = roundQuantity(target - stockBefore);
    let type = movementType || 'adjustment';
    if (diff > 0 && type === 'adjustment') type = 'in';
    if (diff < 0 && type === 'adjustment') type = 'out';
    return moveStock({ run, get, all }, { productId, delta: diff, type, reason, reference, userName });
  });
}

module.exports = { setStockLevel, moveStock };
