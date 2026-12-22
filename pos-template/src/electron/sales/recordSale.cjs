/**
 * Records one sale in a single transaction: the ONE place that writes a sale, its
 * receipt number, its lines, the stock movements and decrements, the open shift's
 * takings, the customer stats, the table and the kitchen orders.
 *
 * Moved unchanged from the `add-sale` handler (ipc-sales-handlers.cjs), which now calls
 * it; the designed Sales page's `pos:checkout` (ipc-pos-sales-handlers.cjs) calls it
 * too, with amounts priced from the database (sales/pricing.cjs).
 *
 * Amounts are the template's REAL currency units (sales.total, sale_items.price).
 * `check({ get, all })`, when given, runs first inside the transaction; a throw aborts
 * the sale (pos:checkout refuses insufficient stock there, so no other sale can take the
 * same units in between).
 * `loyalty`: { program, reward? } in a shop with the module (sales/loyalty.cjs): the points of
 * the customer move with the sale.
 * `promotions`: what the offers took off, one entry each (sales/promotions.cjs); a line's own
 * part is its `promo_amount` and `promo_name`.
 * `batches`: the shop follows its batches (stock/batches.cjs): the first to expire is sold first.
 * `recipes`: dishes take their ingredients (production/recipes.cjs).
 */

const { roundQuantity } = require('../stock/units.cjs');
const { managed } = require('./productOptions.cjs');
const { ORDER_LABELS } = require('./takeaway.cjs');
const { applySale } = require('./loyalty.cjs');
const { recordPromotions } = require('./promotions.cjs');
const { settleBatches, takeForSale } = require('../stock/batches.cjs');
const { takeSold } = require('../production/recipes.cjs');
const { createTickets, departmentsOf, newLines } = require('./kitchenTickets.cjs');

async function recordSale(databaseManager, sale) {
  const {
    userId: user_id, items, subtotal, total, tax, discount,
    payment_method, customer_id, table_id, notes, status, check, order, alreadySent, loyalty, promotions, batches = false, recipes = false,
  } = sale;

  const saleStatus = status || 'paid';
  const isPending = saleStatus === 'pending';

  return databaseManager.runTransaction(async ({ run, get, all }) => {
    if (check) await check({ get, all });

    // 0. Find active shift to link sale to it
    const activeShift = await get(
      `SELECT id, cash_sales, card_sales, other_sales FROM shifts
       WHERE status = 'open' AND user_id = ? ORDER BY opened_at DESC LIMIT 1`,
      [user_id]
    );

    // 1. Insert sale header (with shift_id if shift is active)
    const saleResult = await run(
      `INSERT INTO sales (subtotal, total, tax, discount, payment_method, customer_id, user_id, table_id, notes, shift_id, status, kitchen_status,
         order_type, contact_name, contact_phone, contact_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        subtotal || 0,
        total || 0,
        tax || 0,
        discount || 0,
        isPending ? 'pending' : (payment_method || 'cash'),
        customer_id || null,
        user_id,
        table_id || null,
        notes || '',
        activeShift ? activeShift.id : null,
        saleStatus,
        isPending ? 'not_started' : 'pending',
        order?.type || null, order?.name || null, order?.phone || null, order?.address || null
      ]
    );
    const saleId = saleResult.lastID;

    const receiptNumber = `R${String(saleId).padStart(6, '0')}`;
    await run('UPDATE sales SET receipt_number = ? WHERE id = ?', [receiptNumber, saleId]);

    // 2. Insert sale items + record inventory movements
    const userRow = await get('SELECT full_name FROM users WHERE id = ?', [user_id]);
    const userName = userRow?.full_name || `User #${user_id}`;

    /** Takes a product off the shelf and writes the movement. */
    const takeOut = async (productId, name, quantity, saleItemId) => {
      // Stock deduction: allow zero/negative stock (warning only, never block sale).
      // Non-stock-managed products (manage_stock = 0) are never decremented,
      // but the sale is still recorded as a movement so sold quantities show up.
      const prod = await get('SELECT stock, manage_stock, unit FROM products WHERE id = ?', [productId]);
      const stockBefore = prod?.stock || 0;
      const isStockManaged = !prod || managed(prod.manage_stock);
      if (isStockManaged) {
        if (batches) await takeForSale({ run, get, all }, { productId, name, quantity, stock: stockBefore, unit: prod?.unit, saleItemId });
        await run('UPDATE products SET stock = ROUND(stock - ?, 3) WHERE id = ?', [quantity, productId]);
        await settleBatches({ run, get, all }, productId);
      }
      await run(
        `INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, reference, user_name)
         VALUES (?, ?, 'sale', ?, ?, ?, ?, ?, ?)`,
        [productId, name || `Product #${productId}`, quantity, stockBefore, isStockManaged ? roundQuantity(stockBefore - quantity) : stockBefore,
          `Vente #${saleId}`, `SALE-${saleId}`, userName]
      );
    };

    for (const item of items) {
      const itemVatRate = item.vat_rate || 0;
      const itemVatAmount = item.vat_amount || 0;
      const { lastID: saleItemId } = await run(
        `INSERT INTO sale_items (sale_id, product_id, quantity, price, vat_rate, vat_amount, options, detail, promo_amount, promo_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [saleId, item.id, item.quantity, item.price, itemVatRate, itemVatAmount, item.options?.length ? JSON.stringify(item.options) : null, item.detail || null, item.promo_amount || 0, item.promo_name || null]
      );

      if (!isPending) {
        await takeOut(item.id, item.name, item.quantity, saleItemId);
        for (const option of item.options || []) if (option.productId) await takeOut(option.productId, option.name, item.quantity, saleItemId);
      }
    }

    if (recipes && !isPending) {
      const sold = items.flatMap((item) => [item.id, ...(item.options || []).map((option) => option.productId).filter(Boolean)].map((id) => ({ id, quantity: item.quantity })));
      await takeSold({ run, get, all }, sold, { saleId, userName });
    }

    await recordPromotions(run, saleId, promotions);

    // 3. Free the table if one was assigned
    if (table_id) {
      await run(
        'UPDATE restaurant_tables SET status = ? WHERE id = ?',
        ['available', table_id]
      );
    }

    if (!isPending) {
      // 4. Update customer stats if customer_id provided
      if (customer_id) {
        const custRow = await get(
          'SELECT id FROM customers WHERE id = ?',
          [customer_id]
        );

        if (custRow) {
          await run(
            `UPDATE customers SET
              visit_count = visit_count + 1,
              total_spent = total_spent + ?,
              last_visit_date = datetime('now'),
              updated_at = datetime('now')
             WHERE id = ?`,
            [total || 0, customer_id]
          );
          if (loyalty) {
            await applySale({ run, get }, { customerId: customer_id, saleId, totalCents: Math.round((total || 0) * 100), ...loyalty, userName });
          }
        }
      }

      // 5. Update active shift totals
      if (activeShift) {
        const payMethod = (payment_method || 'cash').toLowerCase();
        let cashInc = 0, cardInc = 0, otherInc = 0;
        if (payMethod === 'cash' || payMethod === 'espèces' || payMethod === 'especes') {
          cashInc = total || 0;
        } else if (payMethod === 'card' || payMethod === 'carte') {
          cardInc = total || 0;
        } else {
          otherInc = total || 0;
        }

        await run(
          `UPDATE shifts SET
            cash_sales  = COALESCE(cash_sales, 0) + ?,
            card_sales  = COALESCE(card_sales, 0) + ?,
            other_sales = COALESCE(other_sales, 0) + ?
           WHERE id = ?`,
          [cashInc, cardInc, otherInc, activeShift.id]
        );
      }
    }

    // 6. Create kitchen orders by department (ALWAYS — any payment method, pending or paid)
    {
      const tableNumber = table_id
        ? ((await get('SELECT table_number FROM restaurant_tables WHERE id = ?', [table_id]))?.table_number || String(table_id))
        : ORDER_LABELS[order?.type] || 'Comptoir';
      const serverName = userRow?.full_name || `User #${user_id}`;

      // What the kitchen already has of this order (sent before it was paid) is not sent again.
      const lines = items.map((item) => ({ ...item, line: item.line ?? item.id }));
      const departments = await departmentsOf(all, newLines(lines, alreadySent || new Map()));
      try {
        await createTickets(databaseManager, departments, {
          saleId, place: tableNumber, server: serverName, customer: order?.name || '',
          // Notes on the dishes are printed beside each one.
          notes: items.some((item) => item.note) ? '' : notes || '',
        });
      } catch (kitchenErr) {
        console.error('[Sales] Failed to create kitchen orders:', kitchenErr.message);
      }
    }

    console.log(`✅ Sale #${saleId} completed (atomic, user=${user_id})`);
    return { id: saleId, receipt_number: receiptNumber };
  });
}

module.exports = { recordSale };
