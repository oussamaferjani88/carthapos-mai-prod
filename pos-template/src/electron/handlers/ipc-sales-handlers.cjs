/**
 * Sales IPC Handlers
 * Atomic transactions, full metadata persistence, kitchen orders, hold/recall
 *
 * Kitchen order creation is centralized via createKitchenOrder() from ipc-kitchen-handlers.
 * KEY FIX: Kitchen orders are ONLY created for non-pending (paid) sales.
 *          Pending sales create kitchen orders only when completed via complete-pending-sale.
 *          This prevents duplicate kitchen orders for the same sale.
 */

const { tr } = require('../i18n/index.cjs');
const { openOrdersRefusal } = require('../sales/openOrders.cjs');
const { createKitchenOrder } = require('./ipc-kitchen-handlers.cjs');
const { sessionAuthor } = require('../security/session.cjs');
const { recordSale } = require('../sales/recordSale.cjs');
const { takeSold } = require('../production/recipes.cjs');
const { settleBatches } = require('../stock/batches.cjs');
const { applySale, readProgram } = require('../sales/loyalty.cjs');
const { checkLegacySale, stockCheck } = require('../sales/legacySaleCheck.cjs');

const { payAppointment, requireUnpaid } = require('../sales/services.cjs');

function registerSalesHandlers(ipcMainInstance, databaseManager, hasModule = async () => false) {
  /** Points are earned only in a shop with the loyalty module. */
  const loyaltyOf = async (customerId) => (customerId && await hasModule('loyalty') ? { program: await readProgram((...args) => databaseManager.getRow(...args)) } : null);
  console.log('💰 Registering sales IPC handlers...');

  const getDb = () => databaseManager.getDatabase();
  const db = getDb();
  if (!db) {
    console.warn('⚠️ Database not available for sales handlers');
    return;
  }

  // ── Add Sale (atomic transaction) ──────────────────────────────────
  ipcMainInstance.handle('add-sale', async (event, sale) => {
    const {
      items, subtotal, total, tax, discount, discount_percentage,
      payment_method, customer_id, table_id, notes, status
    } = sale;
    // The cashier of the sale is the session user, whatever the screen sent.
    const user_id = sessionAuthor(event, 'add-sale', sale.user_id).id;

    if (!items || items.length === 0) {
      throw new Error('Sale must contain at least one item');
    }
    if (!user_id) {
      throw new Error('user_id is required');
    }

    // The screen's lines and money are checked against the database (prices, totals,
    // stock: sales/legacySaleCheck.cjs) before anything is written.
    const lines = await checkLegacySale(databaseManager, sale, { userId: user_id });
    const isPaid = (status || 'paid') !== 'pending';
    // The appointment this sale pays (sales/services.cjs).
    const appointmentId = isPaid && sale.appointment_id && await hasModule('appointments') ? Number(sale.appointment_id) : null;
    const check = isPaid ? stockCheck(lines) : undefined;

    // One place writes a sale (sales/recordSale.cjs); pos:checkout uses it too.
    const recorded = await recordSale(databaseManager, {
      userId: user_id, items: lines, subtotal, total, tax, discount,
      payment_method, customer_id, table_id, notes, status, loyalty: await loyaltyOf(customer_id),
      check: appointmentId ? async (tx) => { await requireUnpaid(tx.get, appointmentId); await check(tx); } : check,
      batches: await hasModule('serial-batch'),
      recipes: await hasModule('production'),
    });
    if (appointmentId) {
      await payAppointment(databaseManager, appointmentId, { saleId: recorded.id, lines: lines.map((line) => ({ productId: line.id, unitPriceCents: Math.round(Number(line.price) * 100) })) })
        .catch((error) => console.error(`[add-sale] sale ${recorded.id} recorded, appointment ${appointmentId} not marked:`, error.message));
    }
    return recorded;
  });

  // ── Get Sales ──────────────────────────────────────────────────────
  ipcMainInstance.handle('get-sales', async () => {
    return databaseManager.getData(
      'SELECT s.*, u.full_name as user_name FROM sales s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC'
    );
  });

  // ── Get Sale Details ───────────────────────────────────────────────
  ipcMainInstance.handle('get-sale-details', async (event, id) => {
    const row = await databaseManager.getRow(
      `SELECT s.*, c.name as customer_name, c.email as customer_email, c.phone as customer_phone
       FROM sales s LEFT JOIN customers c ON s.customer_id = c.id WHERE s.id = ?`, [id]
    );
    if (!row) return null;

    const items = await databaseManager.getData(
      `SELECT si.*, p.name as product_name FROM sale_items si
       LEFT JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [id]
    );
    row.items = items || [];
    return row;
  });

  // ── Get Sales Data (for reports) ───────────────────────────────────
  ipcMainInstance.handle('get-sales-data', async () => {
    return databaseManager.getData(
      `SELECT s.*, u.full_name as user_name, c.name as customer_name
       FROM sales s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN customers c ON c.id = s.customer_id
       ORDER BY s.created_at DESC`
    );
  });

  // ── Cancel Sale (cascade: cancel kitchen orders + restore stock) ──
  ipcMainInstance.handle('cancel-sale', async (event, saleId) => {
    const sale = await databaseManager.getRow('SELECT * FROM sales WHERE id = ?', [saleId]);
    if (!sale) throw new Error('Sale not found');
    if (sale.status === 'cancelled') throw new Error('Sale already cancelled');
    // A paid ticket is never erased: the money and the stock come back through a return.
    if (sale.status !== 'pending') throw new Error(tr('Ticket payé: faites un retour (sales/refundSale.cjs)'));

    await databaseManager.runTransaction(async ({ run, get, all }) => {
      // 1. Mark sale as cancelled
      await run("UPDATE sales SET status = 'cancelled', kitchen_status = 'cancelled', updated_at = datetime('now') WHERE id = ?", [saleId]);

      // 2. Cancel active kitchen orders for this sale
      const kitchenOrders = await all(
        "SELECT id, status FROM kitchen_orders WHERE sale_id = ? AND status NOT IN ('completed', 'cancelled')",
        [saleId]
      );
      for (const ko of kitchenOrders) {
        await run(
          "UPDATE kitchen_orders SET status = 'cancelled', cancel_reason = 'Vente annulée', completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now') WHERE id = ?",
          [ko.id]
        );
      }

      // 3. Restore stock for pending sales (paid sales have already deducted stock)
      if (sale.status === 'pending') {
        const saleItems = await all('SELECT * FROM sale_items WHERE sale_id = ?', [saleId]);
        for (const item of saleItems) {
          const prod = await get('SELECT manage_stock FROM products WHERE id = ?', [item.product_id]);
          if (prod && (prod.manage_stock === 0 || prod.manage_stock === false)) continue; // non-managed: never decremented
          await run('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
        }
      }

      // 4. Free the table if one was assigned
      if (sale.table_id) {
        await run("UPDATE restaurant_tables SET status = 'available' WHERE id = ?", [sale.table_id]);
      }
    });

    return { success: true };
  });

  // ── Hold Order ─────────────────────────────────────────────────────
  ipcMainInstance.handle('hold-order', async (event, order) => {
    const { items, table_id, table_number, total, subtotal, tax, discount, discount_percentage, customer_id, notes } = order;
    const full = await openOrdersRefusal(databaseManager);
    if (full) return full;
    return databaseManager.runQuery(
      `INSERT INTO held_orders (items, table_id, table_number, total, subtotal, tax, discount, discount_percentage, customer_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        JSON.stringify(items || []),
        table_id || null,
        table_number || null,
        total || 0,
        subtotal || 0,
        tax || 0,
        discount || 0,
        discount_percentage || 0,
        customer_id || null,
        notes || ''
      ]
    );
  });

  // ── Get Held Orders ────────────────────────────────────────────────
  ipcMainInstance.handle('get-held-orders', async () => {
    const rows = await databaseManager.getData(
      'SELECT * FROM held_orders ORDER BY created_at DESC'
    );
    return (rows || []).map(row => ({
      ...row,
      items: typeof row.items === 'string' ? JSON.parse(row.items) : (row.items || [])
    }));
  });

  // ── Delete Held Order ──────────────────────────────────────────────
  ipcMainInstance.handle('delete-held-order', async (event, id) => {
    return databaseManager.runQuery('DELETE FROM held_orders WHERE id = ?', [id]);
  });

  // ── Restore Held Order ─────────────────────────────────────────────
  ipcMainInstance.handle('restore-held-order', async (event, id) => {
    const row = await databaseManager.getRow('SELECT * FROM held_orders WHERE id = ?', [id]);
    if (!row) return null;
    // Delete after restore to prevent ghost orders / infinite restore loops
    await databaseManager.runQuery('DELETE FROM held_orders WHERE id = ?', [id]);
    return {
      ...row,
      items: typeof row.items === 'string' ? JSON.parse(row.items) : (row.items || [])
    };
  });

  // ── Get Sales History (paginated, filterable) ──────────────────────
  ipcMainInstance.handle('get-sales-history', async (event, filters = {}) => {
    const { search, date_from, date_to, status, page = 0, limit = 50 } = filters;
    let where = [];
    let params = [];

    if (search) {
      where.push(`(s.receipt_number LIKE ? OR c.name LIKE ? OR s.payment_method LIKE ?)`);
      const q = `%${search}%`;
      params.push(q, q, q);
    }
    if (date_from) { where.push(`DATE(s.created_at) >= DATE(?)`); params.push(date_from); }
    if (date_to) { where.push(`DATE(s.created_at) <= DATE(?)`); params.push(date_to); }
    if (status) { where.push(`s.status = ?`); params.push(status); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const countRow = await databaseManager.getRow(
      `SELECT COUNT(*) as total FROM sales s LEFT JOIN customers c ON c.id = s.customer_id ${whereClause}`, params
    );

    const sales = await databaseManager.getData(
      `SELECT s.*, u.full_name as user_name, c.name as customer_name
       FROM sales s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN customers c ON c.id = s.customer_id
       ${whereClause}
       ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, page * limit]
    );

    return { sales: sales || [], total: countRow?.total || 0 };
  });

  // ── Get Sale Items ────────────────────────────────────────────────
  ipcMainInstance.handle('get-sale-items', async (event, saleId) => {
    const items = await databaseManager.getData(
      `SELECT si.*, p.name as product_name FROM sale_items si
       LEFT JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [saleId]
    );
    return items || [];
  });

  // ── Complete Pending Sale ─────────────────────────────────────────
  ipcMainInstance.handle('complete-pending-sale', async (event, data) => {
    const { sale_id, payment_method } = data;
    const sale = await databaseManager.getRow('SELECT * FROM sales WHERE id = ?', [sale_id]);
    if (!sale) throw new Error('Sale not found');
    if (sale.status !== 'pending') throw new Error('Sale is not pending');

    const loyalty = await loyaltyOf(sale.customer_id);
    const withRecipes = await hasModule('production');
    await databaseManager.runTransaction(async ({ run, get, all }) => {
      // 1. Mark sale as paid
      await run("UPDATE sales SET status = 'paid', kitchen_status = 'pending', payment_method = ?, updated_at = datetime('now') WHERE id = ?", [payment_method, sale_id]);

      // 2. Fetch sale items (needed for stock + kitchen)
      const saleItems = await all('SELECT si.*, p.name as product_name, p.requires_kitchen, p.preparation_department, p.preparation_time FROM sale_items si LEFT JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?', [sale_id]);

      // 3. Deduct stock + record movements (atomic)
      const userRow = await get('SELECT full_name FROM users WHERE id = ?', [sale.user_id]);
      const userName = userRow?.full_name || `User #${sale.user_id}`;

      for (const item of saleItems) {
        const productId = item.product_id;
        const productName = item.product_name || `Product #${productId}`;
        const qty = item.quantity;

        const prod = await get('SELECT stock, manage_stock FROM products WHERE id = ?', [productId]);
        const stockBefore = prod?.stock || 0;
        const isStockManaged = !(prod && (prod.manage_stock === 0 || prod.manage_stock === false));
        if (isStockManaged) {
          await run('UPDATE products SET stock = ROUND(stock - ?, 3) WHERE id = ?', [qty, productId]);
          await settleBatches({ run, get, all }, productId);
        }
        const stockAfter = isStockManaged ? stockBefore - qty : stockBefore;

        await run(
          `INSERT INTO stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, reason, reference, user_name)
           VALUES (?, ?, 'sale', ?, ?, ?, ?, ?, ?)`,
          [productId, productName, qty, stockBefore, stockAfter, `Vente #${sale_id} (complétée)`, `SALE-${sale_id}`, userName]
        );
      }

      if (withRecipes) await takeSold({ run, get, all }, saleItems.map((item) => ({ id: item.product_id, quantity: item.quantity })), { saleId: sale_id, userName });

      // 4. Update shift totals
      const activeShift = await get(
        `SELECT id FROM shifts WHERE status = 'open' AND user_id = ? ORDER BY opened_at DESC LIMIT 1`,
        [sale.user_id]
      );
      if (activeShift) {
        const payMethod = (payment_method || 'cash').toLowerCase();
        let cashInc = 0, cardInc = 0, otherInc = 0;
        if (payMethod === 'cash' || payMethod === 'espèces' || payMethod === 'especes') cashInc = sale.total;
        else if (payMethod === 'card' || payMethod === 'carte') cardInc = sale.total;
        else otherInc = sale.total;
        await run('UPDATE shifts SET cash_sales = COALESCE(cash_sales,0)+?, card_sales = COALESCE(card_sales,0)+?, other_sales = COALESCE(other_sales,0)+? WHERE id = ?',
          [cashInc, cardInc, otherInc, activeShift.id]);
      }

      // 5. Update customer stats
      if (sale.customer_id) {
        await run(`UPDATE customers SET visit_count = visit_count + 1, total_spent = total_spent + ?, last_visit_date = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
          [sale.total, sale.customer_id]);
        if (loyalty) await applySale({ run, get }, { customerId: sale.customer_id, saleId: sale.id, totalCents: Math.round((sale.total || 0) * 100), ...loyalty, userName });
      }

      // 6. Create kitchen orders by department (this is the ONLY place for pending→paid)
      {
        const tableNumber = sale.table_id
          ? ((await get('SELECT table_number FROM restaurant_tables WHERE id = ?', [sale.table_id]))?.table_number || String(sale.table_id))
          : 'Comptoir';
        const serverName = userName;

        const departmentGroups = {};
        let maxPrepTime = null;

        for (const item of saleItems) {
          const isKitchen = item.requires_kitchen === 1 || item.requires_kitchen === true;
          if (!isKitchen) continue;

          const dept = item.preparation_department || 'Cuisine';
          if (!departmentGroups[dept]) departmentGroups[dept] = [];
          departmentGroups[dept].push({
            id: item.product_id,
            name: item.product_name,
            product_name: item.product_name,
            quantity: item.quantity,
            price: item.price,
            preparation_time: item.preparation_time || null
          });

          if (item.preparation_time) {
            maxPrepTime = maxPrepTime ? Math.max(maxPrepTime, item.preparation_time) : item.preparation_time;
          }
        }

        for (const [department, deptItems] of Object.entries(departmentGroups)) {
          try {
            await createKitchenOrder(databaseManager, {
              table_number: tableNumber,
              items: deptItems,
              notes: sale.notes || '',
              priority: 'normal',
              sale_id: sale_id,
              total: deptItems.reduce((sum, i) => sum + (i.price * i.quantity), 0),
              server_name: serverName,
              customer_name: '',
              department,
              estimated_minutes: maxPrepTime,
            });
            console.log(`[complete-pending-sale] Kitchen order created for dept "${department}" — sale #${sale_id}`);
          } catch (kitchenErr) {
            console.error(`[complete-pending-sale] Failed kitchen order for dept "${department}":`, kitchenErr.message);
          }
        }
      }
    });

    return { success: true };
  });
}

module.exports = { registerSalesHandlers };
