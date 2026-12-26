/**
 * The designed Sales page's IPC (SHIP_PLAN.md §9, M5): read the catalogue, search a
 * product, read the register and the held tickets, hold / recall a ticket, check out.
 *
 * Access (security/channelRules.cjs): reads need the session's Lecture on sales (the
 * catalogue: sales or inventory); a hold or a checkout needs sales Écriture. No free SQL:
 * every statement is fixed and parameterised.
 *
 * The cart lives in the renderer; only { productId, quantity } lines (the id carries the
 * line's choices: sales/productOptions.cjs), a discount and the
 * payment cross over. The main process prices them from SQLite (sales/pricing.cjs),
 * refuses a total that does not match, checks the register and the stock, and records
 * the sale through the same function as `add-sale` (sales/recordSale.cjs): receipt
 * number, stock movements, shift takings and kitchen orders are decided in one place.
 * The author is the session user (sessionAuthor), never an id from the screen.
 *
 * A business refusal returns { ok: false, code, message } (codes below) so the page can
 * show a translated, non-blocking notice; the guard's refusals (no session, no
 * permission) are thrown as everywhere else.
 */

const { tr } = require('../i18n/index.cjs');
const { centsFromDb } = require('../money.cjs');
const { sessionAuthor } = require('../security/session.cjs');
const { METHODS, SaleRefusal, lineAmounts, priceTicket } = require('../sales/pricing.cjs');
const { expiredUnits } = require('../stock/batches.cjs');
const { findByLabel } = require('../scale/scaleLabels.cjs');
const { recordSale } = require('../sales/recordSale.cjs');
const { cookedProducts, dropOrders, giveToSale, kitchenStates, mergeInto, placeOf, readSent, unsentOf, updateKitchen, writeSent } = require('../sales/kitchenTickets.cjs');
const { OptionRefusal, lineId, listSetup, loadGroups, parseLineId, removeGroup, saveGroup, saveMenu, setMenuOnSale, unitsOf } = require('../sales/productOptions.cjs');
const { handOver, LEAVES, listOrders, normaliseOrder, orderOf } = require('../sales/takeaway.cjs');
const { measureOf, roundQuantity } = require('../stock/units.cjs');
const { SOLD_SQL } = require('../production/recipes.cjs');
const { saleableRows } = require('../stock/variants.cjs');
const { listFamilies } = require('../sales/kitchenFamilies.cjs');
const { vatRateIdForNewProduct } = require('../sales/defaultVat.cjs');
const { guestsArrived } = require('../sales/reservations.cjs');
const { GOODS_SQL, appointmentTicket, payAppointment, requireUnpaid } = require('../sales/services.cjs');
const { openOrdersRefusal } = require('../sales/openOrders.cjs');
const promotions = require('../sales/promotions.cjs');
const { readProgram, readReward, receiptPoints, requirePoints } = require('../sales/loyalty.cjs');
const { ticketCustomer } = require('./ipc-pos-loyalty-handlers.cjs');
const { findRefundable, loadRefundable, recordRefund, refundableView } = require('../sales/refundSale.cjs');

const FIND_LIMIT = 50;
const RECENT_LIMIT = 10;

/** Lowercase, accents folded, so "the" matches "Thé" (as the editor's search). */
const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const refusal = (error) => ({ ok: false, code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) });

function registerPosSalesHandlers(ipcMain, databaseManager, hasModule = async () => false) {
  const db = databaseManager;

  /** The ticket's customer (shops with the customers module), else null; a stranger is refused. */
  const customerOf = async (rawId) => {
    if (rawId === undefined || rawId === null || !(await hasModule('customer-management'))) return null;
    const row = await db.getRow('SELECT id, name, phone, address, loyalty_points FROM customers WHERE id = ?', [Number(rawId)]);
    if (!row) throw new SaleRefusal('no-customer', tr('Ce client n\'existe plus : choisissez-le de nouveau'));
    return ticketCustomer(row);
  };

  /** The offers a ticket may have: those that need no code, and the one whose code was typed. */
  const offersOf = async (coupon) => {
    if (!(await hasModule('promotions'))) return { all: [], coupon: null };
    const typed = coupon ? await promotions.readCoupon(db, coupon) : null;
    return { all: [...(await promotions.automaticPromotions(db)), ...(typed ? [typed] : [])], coupon: typed };
  };

  const cookedRow = (row, groups) => Number(row.requires_kitchen) === 1 || (groups.get(row.id) || []).some((group) => group.options.some((option) => option.cooked));
  async function loadProducts() {
    const goodsOnly = await hasModule('services') ? '' : ` AND ${GOODS_SQL('p')}`;
    const rows = await db.getData(
      `SELECT p.id, p.name, p.price, p.category, p.family, p.barcode, p.stock, p.min_stock, p.manage_stock, p.requires_kitchen,
              p.parent_id, p.size, p.color, p.variant_position, p.price_type, p.unit, p.is_service, v.rate AS vat_rate, v.is_active AS vat_active
       FROM products p LEFT JOIN vat_rates v ON v.id = p.vat_rate_id
       WHERE COALESCE(p.on_sale, 1) <> 0 AND ${SOLD_SQL('p')}${goodsOnly}
       ORDER BY p.name COLLATE NOCASE`
    );
    const groups = await loadGroups(db);
    // What has expired is still in the stock, but nobody can buy it.
    const expired = await hasModule('serial-batch') ? await expiredUnits(db) : new Map();
    return saleableRows(rows || []).map((row) => ({
      id: String(row.id),
      name: row.name,
      ...(row.parent_id ? { parentId: String(row.parent_id), size: row.size || '', color: row.color || '' } : {}),
      ...(row.hasVariants ? { hasVariants: true } : {}),
      category: row.family || row.category || '',
      ...(measureOf(row.unit) ? { unit: measureOf(row.unit).unit } : {}),
      priceCents: centsFromDb(row.price),
      stock: expired.has(String(row.id)) ? Math.max(0, roundQuantity((Number(row.stock) || 0) - expired.get(String(row.id)))) : Number(row.stock) || 0,
      lowStockThreshold: Number(row.min_stock) || 0,
      manageStock: !(row.manage_stock === 0 || row.manage_stock === false || row.manage_stock === '0'),
      barcode: row.barcode || null,
      vatRate: row.vat_rate !== null && row.vat_rate !== undefined && Number(row.vat_active) !== 0 ? Number(row.vat_rate) || 0 : 0,
      priceType: row.price_type === 'ht' ? 'ht' : 'ttc',
      ...(cookedRow(row, groups) ? { kitchen: true } : {}),
      ...(Number(row.is_service) === 1 ? { service: true } : {}),
      ...(groups.has(row.id) ? { optionGroups: groups.get(row.id).map(({ id, name, min, max, options }) => ({
        id, name, min, max, options: options.map(({ productId, cooked, ...option }) => option),
      })) } : {}),
    }));
  }

  async function openShiftOf(userId) {
    return db.getRow(
      `SELECT id, opening_float, cash_sales, card_sales, other_sales, paid_out, opened_at FROM shifts
       WHERE status = 'open' AND user_id = ? ORDER BY opened_at DESC LIMIT 1`,
      [userId]
    );
  }

  // ── Reads ─────────────────────────────────────────────────────────────
  ipcMain.handle('pos:catalog', async () => {
    // Families nobody said anything about: their dishes would be sold and never cooked.
    const unsaid = (await hasModule('kitchen'))
      ? new Set((await listFamilies({ get: (...args) => db.getRow(...args), all: (...args) => db.getData(...args) })).filter((family) => family.cooked === null).map((family) => family.name))
      : new Set();
    const [products, categoryRows, taxRow] = await Promise.all([
      loadProducts(),
      db.getData('SELECT name FROM categories ORDER BY id'),
      db.getRow("SELECT value FROM settings WHERE key = 'taxEnabled'").catch(() => null),
    ]);
    // The categories the products use, in the order of the categories table, then the rest.
    const used = new Set(products.map((product) => product.category).filter(Boolean));
    const ordered = (categoryRows || []).map((row) => row.name).filter((name) => used.has(name));
    const categories = [...ordered, ...[...used].filter((name) => !ordered.includes(name)).sort((a, b) => a.localeCompare(b))];
    const taxEnabled = !taxRow || taxRow.value === 'true' || taxRow.value === '1';
    return { promotions: (await offersOf()).all, products: products.map(({ vatRate, ...product }) => ({ ...product, ...(!product.kitchen && !product.service && unsaid.has(product.category) && !product.optionGroups?.length ? { kitchenUnsaid: true } : {}), vatRate: taxEnabled ? vatRate : 0 })), categories, taxEnabled };
  });

  ipcMain.handle('pos:find-products', async (_event, query) => {
    const text = String(query ?? '').trim();
    if (text === '' || text.length > 100) return { match: 'none', products: [] };
    const products = await loadProducts();
    const byBarcode = products.filter((product) => product.barcode && product.barcode === text);
    if (byBarcode.length > 0) return { match: 'barcode', products: byBarcode };
    if (await hasModule('weight-scale')) {
      const weighed = await findByLabel(db, text, products, (product) => lineAmounts(product.priceCents, 1, product.vatRate, product.priceType).totalCents);
      if (weighed) return weighed;
    }
    const needle = fold(text);
    return { match: 'name', products: products.filter((product) => fold(product.name).includes(needle)).slice(0, FIND_LIMIT) };
  });

  // The product photos, apart from the catalogue: they weigh far more than the rest, and
  // the catalogue is read again after every sale while the photos are read once per visit.
  ipcMain.handle('pos:product-images', async () => {
    const rows = await db.getData("SELECT id, image, image_settings FROM products WHERE image IS NOT NULL AND image <> ''");
    const images = {};
    for (const row of rows || []) {
      let framing = {};
      try {
        framing = JSON.parse(row.image_settings || '{}') || {};
      } catch {
        // Unreadable framing: the photo is shown centred.
      }
      const number = (value) => (Number.isFinite(value) ? value : undefined);
      images[String(row.id)] = {
        src: row.image,
        fit: ['cover', 'contain', 'fill'].includes(framing.fit) ? framing.fit : 'cover',
        zoom: number(framing.zoom),
        posX: number(framing.posX),
        posY: number(framing.posY),
      };
    }
    return { images };
  });

  // The cashier's till, the number the next ticket will get, and her own latest paid
  // sales (the payment pad's history dialog).
  ipcMain.handle('pos:register', async (event) => {
    const author = sessionAuthor(event, 'pos:register');
    const [shift, last, recent] = await Promise.all([
      openShiftOf(author.id),
      db.getRow('SELECT COALESCE(MAX(id), 0) AS id FROM sales'),
      db.getData(
        `SELECT s.id, s.receipt_number, s.total, s.payment_method, strftime('%H:%M', s.created_at, 'localtime') AS time,
                (SELECT COALESCE(SUM(CASE WHEN quantity = CAST(quantity AS INTEGER) THEN quantity ELSE 1 END), 0) FROM sale_items WHERE sale_id = s.id) AS items
         FROM sales s WHERE s.user_id = ? AND s.status = 'paid' ORDER BY s.id DESC LIMIT ${RECENT_LIMIT}`,
        [author.id]
      ),
    ]);
    const till = shift
      ? {
        status: 'open',
        shiftId: shift.id,
        openingFloatCents: centsFromDb(shift.opening_float),
        cashCents: centsFromDb(shift.cash_sales),
        cardCents: centsFromDb(shift.card_sales),
        otherCents: centsFromDb(shift.other_sales),
        openedAt: shift.opened_at,
      }
      : { status: 'closed', shiftId: null, openingFloatCents: null, cashCents: null, cardCents: null, otherCents: null, openedAt: null };
    return {
      ...till,
      nextReceiptNumber: Number(last?.id || 0) + 1,
      recentSales: (recent || []).map((sale) => ({
        id: sale.receipt_number || `#${sale.id}`,
        time: sale.time || '',
        items: Number(sale.items) || 0,
        payment: ['cash', 'card'].includes(sale.payment_method) ? sale.payment_method : 'other',
        amountCents: centsFromDb(sale.total),
      })),
    };
  });

  const readItems = (raw) => {
    try { return (typeof raw === 'string' ? JSON.parse(raw) : raw) || []; } catch { return []; }
  };
  const tableName = (value) => (value === undefined || value === null ? '' : String(value).trim().slice(0, 40));
  /** The table a ticket names: its exact name, else the only one with that number (« 4 » finds « T4 »). */
  const findTable = async (name) => {
    const exact = await db.getRow('SELECT id, table_number, status FROM restaurant_tables WHERE table_number = ?', [name]);
    if (exact || !/^\d+$/.test(name)) return exact || null;
    const rows = await db.getData('SELECT id, table_number, status FROM restaurant_tables');
    const same = (rows || []).filter((row) => Number(String(row.table_number).replace(/\D/g, '') || NaN) === Number(name));
    return same.length === 1 ? same[0] : null;
  };
  /** A table's open order: the oldest held ticket that carries its number. */
  const orderOfTable = (number) => db.getRow(
    'SELECT id, items, discount, discount_percentage, guests, sent, customer_id, customer_name FROM held_orders WHERE table_number = ? ORDER BY id ASC LIMIT 1', [number]);
  const setTableStatus = (number, status) => db.runQuery(
    "UPDATE restaurant_tables SET status = ? WHERE table_number = ? AND status NOT IN ('merged','out_of_service')", [status, number]);
  /** Free the table once its order is gone; keep it occupied while a part is still owed. */
  const releaseTable = async (number) => {
    if (number) await setTableStatus(number, (await orderOfTable(number)) ? 'occupied' : 'available');
  };
  const discountOf = (row) => {
    const percent = Number(row.discount_percentage) || 0;
    const amountCents = centsFromDb(row.discount);
    return percent > 0 ? { type: 'percent', value: percent } : amountCents > 0 ? { type: 'amount', value: amountCents } : null;
  };
  /** The notes on the lines (« sans sel »), by line id. */
  const notesOf = (lines) => new Map((Array.isArray(lines) ? lines : []).flatMap((line) => {
    const parsed = parseLineId(line?.productId);
    const note = typeof line?.note === 'string' ? line.note.trim().slice(0, 200) : '';
    return parsed && note ? [[String(lineId(parsed.productId, parsed.optionIds)), note]] : [];
  }));
  /** Priced lines as the kitchen reads them. */
  const kitchenLines = (priced, notes) => priced.lines.map((line) => ({
    line: String(line.id), id: line.productId, name: line.name, unit: line.unit, quantity: line.quantity, price: line.unitPriceCents / 100, options: line.options, detail: line.detail, note: notes.get(String(line.id)),
  }));
  const heldIdsOf = async (number) => ((await db.getData('SELECT id FROM held_orders WHERE table_number = ?', [number])) || []).map((row) => row.id);
  const heldValues = (priced, notes = new Map()) => {
    const items = priced.lines.map((line) => ({
      id: line.productId, name: line.name, ...(line.unit ? { unit: line.unit } : {}), quantity: line.quantity, price: line.unitPriceCents / 100,
      ...(line.options.length > 0 ? { options: line.options.map((option) => option.id), detail: line.detail } : {}),
      ...(notes.has(String(line.id)) ? { note: notes.get(String(line.id)) } : {}),
    }));
    return [JSON.stringify(items), priced.totalCents / 100, priced.subtotalCents / 100, priced.taxCents / 100, priced.discountCents / 100,
      priced.discount?.type === 'percent' ? priced.discount.value : 0];
  };
  const sumLines = (...lists) => {
    const byId = new Map();
    for (const line of lists.flat()) {
      const parsed = parseLineId(line.productId);
      if (!parsed) throw new SaleRefusal('invalid-line', tr('Vente refusée: article invalide'));
      const id = lineId(parsed.productId, parsed.optionIds);
      byId.set(id, roundQuantity((byId.get(id) || 0) + (Number(line.quantity) || 0)));
    }
    return [...byId].filter(([, quantity]) => quantity > 0).map(([productId, quantity]) => ({ productId, quantity }));
  };
  const heldLineId = (item) => lineId(item.id, Array.isArray(item.options) ? item.options : []);
  const heldLines = (row) => readItems(row.items).map((item) => ({ productId: heldLineId(item), quantity: Number(item.quantity) || 0, ...(item.note ? { note: item.note } : {}) }));

  ipcMain.handle('pos:held-tickets', async () => {
    const [states, cooked] = await Promise.all([kitchenStates(db), cookedProducts(db)]);
    const rows = await db.getData(`SELECT id, items, total, created_at, table_number, guests, bill_requested, order_type, contact_name, contact_phone, contact_address, sent, customer_name FROM held_orders ORDER BY created_at ASC, id ASC`);
    return (rows || []).map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      totalCents: centsFromDb(row.total),
      tableNumber: row.table_number || null,
      guests: Number(row.guests) || 0,
      billRequested: Number(row.bill_requested) === 1,
      customerName: row.customer_name || '',
      order: orderOf(row),
      kitchen: states.get(row.id) ?? null,
      toSend: unsentOf(row, cooked),
      lines: readItems(row.items).map((item) => ({ productId: String(heldLineId(item)), name: item.name || '', ...(item.detail ? { detail: item.detail } : {}), ...(item.unit ? { unit: item.unit } : {}), quantity: Number(item.quantity) || 0, unitPriceCents: centsFromDb(item.price) })),
    }));
  });

  // ── Hold / recall (the template's held_orders, readable by its own Sales page) ──
  // A ticket with a table number is that table's open order: there is one per table, it
  // is updated in place (its start time stays) and it lives until it is paid or emptied.
  // `send`: the kitchen is given what it does not have yet, before any payment.
  ipcMain.handle('pos:hold-ticket', async (event, ticket) => {
    const author = sessionAuthor(event, 'pos:hold-ticket');
    const told = (cooking) => (cooking.length > 0 ? { cooking } : {});
    try {
      const asked = tableName(ticket?.tableNumber);
      const tableRow = asked ? await findTable(asked) : null;
      const table = tableRow?.table_number ?? asked;
      // The table this ticket was opened from ('' when it was not opened from one).
      const opened = tableName(ticket?.openedTable);
      if (opened && (!Array.isArray(ticket?.lines) || ticket.lines.length === 0)) {
        const cooking = await dropOrders(db, await heldIdsOf(opened));
        await releaseTable(opened);
        return { ok: true, id: null, ...told(cooking) };
      }
      // A takeaway order reopened from its list is updated in place, as a table's is.
      const reopened = Number(ticket?.openedHeld) || 0;
      if (reopened && (!Array.isArray(ticket?.lines) || ticket.lines.length === 0)) {
        const row = await db.getRow('SELECT id FROM held_orders WHERE id = ? AND table_number IS NULL', [reopened]);
        return { ok: true, id: null, ...told(row ? await dropOrders(db, [row.id]) : []) };
      }
      const order = normaliseOrder(ticket?.order);
      const contact = [order.type, order.name || null, order.phone || null, order.address || null];
      const tableOrder = table ? await orderOfTable(table) : null;
      const current = tableOrder ?? (reopened && !table ? await db.getRow('SELECT id, items, discount, discount_percentage, guests, sent, customer_id, customer_name FROM held_orders WHERE id = ? AND table_number IS NULL', [reopened]) : null);
      // Adding to a table that already has an order of its own never replaces that order.
      const joins = Boolean(tableOrder) && opened !== table;
      // Joining a table's order: its own customer stays, unless this ticket names one.
      const chosen = await customerOf(ticket?.customerId);
      const customer = chosen ? [chosen.id, chosen.name] : joins ? [current.customer_id, current.customer_name] : [null, null];
      const lines = joins ? sumLines(heldLines(current), ticket?.lines || []) : ticket?.lines;
      const priced = await priceTicket(db, lines, ticket?.discount, null, (await offersOf()).all);
      const notes = new Map([...(current && lines !== ticket?.lines ? notesOf(heldLines(current)) : []), ...notesOf(ticket?.lines)]);
      const guests = Math.max(0, Math.min(99, Math.trunc(Number(ticket?.guests)) || 0));
      let id = current?.id ?? null;
      if (current) {
        await db.runQuery(
          `UPDATE held_orders SET items = ?, total = ?, subtotal = ?, tax = ?, discount = ?, discount_percentage = ?, guests = ?, order_type = ?, contact_name = ?, contact_phone = ?, contact_address = ?, customer_id = ?, customer_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [...heldValues(priced, notes), guests || Number(current.guests) || 0, ...contact, ...customer, current.id]
        );
      } else {
        const full = await openOrdersRefusal(db);
        if (full) return full;
        const result = await db.runQuery(
          `INSERT INTO held_orders (items, total, subtotal, tax, discount, discount_percentage, notes, table_id, table_number, guests, order_type, contact_name, contact_phone, contact_address, customer_id, customer_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [...heldValues(priced, notes), '', tableRow?.id ?? null, table || null, guests, ...contact, ...customer]
        );
        id = result?.lastID ?? result?.id ?? null;
      }
      // The appointment this ticket is for stays with it, to be paid when it is.
      if (ticket?.appointmentId) await db.runQuery('UPDATE held_orders SET appointment_id = (SELECT id FROM appointments WHERE id = ?) WHERE id = ?', [Number(ticket.appointmentId), id]);
      // A takeaway order given a table became that table's.
      const before = reopened && table ? await db.getRow('SELECT id FROM held_orders WHERE id = ? AND table_number IS NULL', [reopened]) : null;
      const moved = opened && opened !== table;
      await mergeInto(db, id, [...(before ? [before.id] : []), ...(moved ? await heldIdsOf(opened) : [])]);
      if (table) await setTableStatus(table, 'occupied');
      if (table && customer[0]) await guestsArrived(db, table, customer[0]);
      if (moved) await releaseTable(opened);
      const kitchen = await updateKitchen(db, {
        heldId: id, lines: kitchenLines(priced, notes), send: ticket?.send === true, place: placeOf(table, order.type), server: author.name, customer: order.name,
      });
      return { ok: true, id, ...(ticket?.send === true ? { sent: kitchen.sent } : {}), ...(kitchen.toSend > 0 ? { toSend: kitchen.toSend } : {}), ...told(kitchen.cooking) };
    } catch (error) {
      if (error instanceof SaleRefusal) return refusal(error);
      throw error;
    }
  });

  ipcMain.handle('pos:recall-ticket', async (_event, id) => {
    const heldId = Number(id);
    if (!Number.isInteger(heldId) || heldId <= 0) return { ok: false, code: 'no-held', message: tr('Aucun ticket en attente') };
    const row = await db.getRow('SELECT id, items, discount, discount_percentage, table_number, guests, order_type, contact_name, contact_phone, contact_address, sent, customer_id, appointment_id FROM held_orders WHERE id = ?', [heldId]);
    if (!row) return { ok: false, code: 'no-held', message: tr('Aucun ticket en attente') };
    // A table's or a takeaway order stays saved while it is on screen (it is paid or replaced
    // later); so does any order the kitchen has, to know what was sent.
    const sent = readSent(row.sent);
    const stays = Boolean(row.table_number) || LEAVES.includes(row.order_type) || sent.size > 0;
    if (!stays) await db.runQuery('DELETE FROM held_orders WHERE id = ?', [heldId]);
    return {
      ok: true,
      tableNumber: row.table_number || null,
      heldId: stays && !row.table_number ? row.id : null,
      ...(row.appointment_id ? { appointmentId: row.appointment_id } : {}),
      order: orderOf(row),
      customer: await customerOf(row.customer_id).catch(() => null),
      guests: Number(row.guests) || 0,
      lines: readItems(row.items).map((item) => ({ productId: String(heldLineId(item)), name: item.name || '', quantity: Number(item.quantity) || 0, ...(item.note ? { note: item.note } : {}), ...(sent.has(String(heldLineId(item))) ? { sent: sent.get(String(heldLineId(item))) } : {}) })).filter((line) => line.quantity > 0),
      discount: discountOf(row),
    };
  });

  // ── A table's open order, from the floor plan ──────────────────────────
  ipcMain.handle('pos:table-order', async (_event, change) => {
    const table = tableName(change?.tableNumber);
    const order = table ? await orderOfTable(table) : null;
    if (!order) return { ok: false, code: 'no-order', message: tr('Cette table n\'a pas de commande') };
    if (change.action === 'bill') {
      await db.runQuery('UPDATE held_orders SET bill_requested = ? WHERE id = ?', [change.value ? 1 : 0, order.id]);
      return { ok: true };
    }
    if (change.action === 'guests') {
      const guests = Math.trunc(Number(change.value));
      if (!Number.isInteger(guests) || guests < 0 || guests > 99) return { ok: false, code: 'invalid', message: tr('Nombre de couverts invalide') };
      await db.runQuery('UPDATE held_orders SET guests = ? WHERE id = ?', [guests, order.id]);
      return { ok: true };
    }
    if (change.action === 'move') {
      const target = tableName(change.value);
      const row = target && target !== table ? await db.getRow('SELECT id, status FROM restaurant_tables WHERE table_number = ?', [target]) : null;
      if (!row) return { ok: false, code: 'no-table', message: tr('Table introuvable') };
      if ((await orderOfTable(target)) || ['occupied', 'merged', 'out_of_service'].includes(row.status)) {
        return { ok: false, code: 'table-busy', message: tr('La table {target} n\'est pas libre', { target }) };
      }
      await db.runQuery('UPDATE held_orders SET table_number = ?, table_id = ? WHERE table_number = ?', [target, row.id, table]);
      await db.runQuery('UPDATE restaurant_tables SET waiter = (SELECT waiter FROM restaurant_tables WHERE table_number = ?) WHERE table_number = ?', [table, target]);
      await db.runQuery("UPDATE kitchen_orders SET table_number = ? WHERE held_order_id = ? AND status IN ('pending', 'preparing', 'ready')", [target, order.id]);
      await setTableStatus(target, 'occupied');
      await releaseTable(table);
      return { ok: true };
    }
    return { ok: false, code: 'invalid', message: tr('Action inconnue') };
  });

  // An appointment to be paid (sales/services.cjs): its service and its customer.
  ipcMain.handle('pos:appointment-ticket', async (_event, id) => {
    try {
      const { customerId, ...ticket } = await appointmentTicket(db, id);
      return { ok: true, ...ticket, customer: await customerOf(customerId).catch(() => null) };
    } catch (error) {
      if (error instanceof SaleRefusal) return refusal(error);
      throw error;
    }
  });

  // ── Returns (sales/refundSale.cjs): find the ticket, see what is left of it, give back ──
  const refusable = async (work) => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof SaleRefusal || error instanceof OptionRefusal) return refusal(error);
      throw error;
    }
  };
  ipcMain.handle('pos:refund-search', (_event, query) => findRefundable(db, query));
  ipcMain.handle('pos:refund-sale', (event, saleId) => refusable(async () => {
    const author = sessionAuthor(event, 'pos:refund-sale');
    const sale = await loadRefundable({ get: (...args) => db.getRow(...args), all: (...args) => db.getData(...args) }, saleId);
    const shift = await openShiftOf(author.id);
    return {
      ok: true,
      ...refundableView(sale),
      registerOpen: Boolean(shift),
      drawerCents: shift ? centsFromDb(shift.opening_float) + centsFromDb(shift.cash_sales) - centsFromDb(shift.paid_out) : 0,
    };
  }));
  ipcMain.handle('pos:refund', (event, asked) => refusable(async () => {
    const author = sessionAuthor(event, 'pos:refund', asked?.user_id);
    return { ok: true, receipt: await recordRefund(db, author, asked) };
  }));

  // ── Promotions and coupons (sales/promotions.cjs; licence module `promotions`) ──
  ipcMain.handle('pos:promotions', () => promotions.listPromotions(db));
  ipcMain.handle('pos:promotion-save', (_event, promotion) => refusable(async () => ({ ok: true, ...(await promotions.savePromotion(db, promotion)) })));
  ipcMain.handle('pos:promotion-delete', async (_event, id) => { await promotions.removePromotion(db, id); return { ok: true }; });
  ipcMain.handle('pos:coupon', (_event, code) => refusable(async () => ({ ok: true, promotion: await promotions.readCoupon(db, code) })));

  // ── Supplements and set menus (sales/productOptions.cjs), takeaway (sales/takeaway.cjs) ──
  ipcMain.handle('pos:options-setup', () => listSetup(db));
  ipcMain.handle('pos:options-save', (_event, group) => refusable(async () => ({ ok: true, ...(await saveGroup(db, group)) })));
  ipcMain.handle('pos:options-delete', (_event, id) => refusable(async () => ({ ok: true, ...(await removeGroup(db, id)) })));
  ipcMain.handle('pos:menu-save', (_event, menu) => refusable(async () => {
    const vatRateId = await vatRateIdForNewProduct({ get: (...args) => db.getRow(...args) }, undefined);
    return { ok: true, ...(await saveMenu(db, menu, vatRateId)) };
  }));
  ipcMain.handle('pos:menu-on-sale', async (_event, productId, onSale) => ({ ok: true, ...(await setMenuOnSale(db, productId, onSale === true)) }));
  ipcMain.handle('pos:takeaway-orders', async () => {
    const [states, cooked] = await Promise.all([kitchenStates(db), cookedProducts(db)]);
    return listOrders(db, { states, toSend: (row) => unsentOf(row, cooked) });
  });
  ipcMain.handle('pos:takeaway-handover', (_event, saleId, done) => handOver(db, saleId, done !== false));

  /** A paid order leaves the saved ones: what it lost meanwhile is taken back from the kitchen. */
  const closePaid = async (heldId, saleId, priced) => {
    if (priced) await updateKitchen(db, { heldId, lines: kitchenLines(priced, new Map()), send: false });
    await giveToSale(db, heldId, saleId);
  };

  // ── Checkout ──────────────────────────────────────────────────────────
  ipcMain.handle('pos:checkout', async (event, payment) => {
    const author = sessionAuthor(event, 'pos:checkout', payment?.user_id);
    try {
      const method = payment?.method;
      if (!METHODS.includes(method)) throw new SaleRefusal('invalid-method', tr('Vente refusée: moyen de paiement inconnu'));
      const customer = await customerOf(payment?.customerId);
      const withPoints = Boolean(customer) && await hasModule('loyalty');
      const asksReward = payment?.rewardId !== undefined && payment?.rewardId !== null;
      if (asksReward && !withPoints) throw new SaleRefusal('no-customer', tr('Vente refusée: choisissez d\'abord le client de la récompense'));
      const reward = asksReward ? await readReward(db, payment.rewardId) : null;
      const offers = await offersOf(payment?.coupon);
      const priced = await priceTicket(db, payment?.lines, payment?.discount, reward, offers.all);
      if (reward && priced.rewardCents === 0) {
        throw new SaleRefusal('reward-unused', tr('Vente refusée: rien sur ce ticket pour « {name} »', { name: reward.name }));
      }

      // The total the cashier saw must be the one the database gives.
      const expected = Number(payment?.expectedTotalCents);
      if (!Number.isInteger(expected) || expected !== priced.totalCents) {
        console.warn(`[SECURITY] pos:checkout total refused for user ${author.id}: sent ${payment?.expectedTotalCents}, computed ${priced.totalCents}`);
        throw new SaleRefusal('total-mismatch', tr('Vente refusée: le total ne correspond pas aux articles'), { totalCents: priced.totalCents });
      }

      let receivedCents = null;
      if (method === 'cash' && payment?.receivedCents !== undefined && payment?.receivedCents !== null) {
        receivedCents = Number(payment.receivedCents);
        if (!Number.isInteger(receivedCents) || receivedCents < priced.totalCents) {
          throw new SaleRefusal('insufficient-payment', tr('Vente refusée: montant reçu insuffisant'), { totalCents: priced.totalCents });
        }
      }

      if (!(await openShiftOf(author.id))) throw new SaleRefusal('register-closed', tr('Vente refusée: la caisse est fermée, ouvrez-la d\'abord'));

      const tableNumber = payment?.tableNumber;
      let tableId = null;
      if (tableNumber !== undefined && tableNumber !== null && tableNumber !== '') {
        const table = await findTable(tableName(tableNumber));
        tableId = table?.id ?? null;
      }
      const order = normaliseOrder(payment?.order);
      const notes = typeof payment?.notes === 'string' ? payment.notes.slice(0, 500) : '';

      // The order this pays, when it was saved: the kitchen may already have all or part of it.
      const opened = tableName(payment?.openedTable);
      const reopened = Number(payment?.openedHeld) || 0;
      const saved = opened ? await orderOfTable(opened)
        : reopened ? await db.getRow('SELECT id, sent FROM held_orders WHERE id = ? AND table_number IS NULL', [reopened]) : null;
      const sent = readSent(saved?.sent);
      const lineNotes = notesOf(payment?.lines);
      const appointmentId = payment?.appointmentId && await hasModule('appointments') ? Number(payment.appointmentId) : null;

      const result = await recordSale(db, {
        userId: author.id,
        alreadySent: sent,
        batches: await hasModule('serial-batch'),
        recipes: await hasModule('production'),
        items: priced.lines.map((line) => ({
          line: String(line.id),
          note: lineNotes.get(String(line.id)),
          id: line.productId,
          name: line.name,
          unit: line.unit,
          quantity: line.quantity,
          price: line.unitPriceCents / 100,
          options: line.options,
          detail: line.detail,
          vat_rate: line.vatRate,
          vat_amount: line.vatCents / 100,
          promo_amount: (line.offerCents || 0) / 100,
          promo_name: line.offerName,
        })),
        promotions: priced.applied,
        subtotal: priced.subtotalCents / 100,
        total: priced.totalCents / 100,
        tax: priced.taxCents / 100,
        discount: priced.discountCents / 100,
        payment_method: method,
        table_id: tableId,
        notes,
        order,
        customer_id: customer?.id ?? null,
        loyalty: withPoints ? { program: await readProgram((...args) => db.getRow(...args)), reward } : null,
        status: 'paid',
        // Inside the transaction: no other sale can take the same units in between.
        check: async ({ all, get }) => {
          if (reward) await requirePoints(get, customer.id, reward);
          if (offers.coupon) await promotions.requireCoupon(get, offers.coupon);
          if (appointmentId) await requireUnpaid(get, appointmentId);
          const units = unitsOf(priced.lines);
          const ids = [...units.keys()];
          const rows = await all(`SELECT id, name, stock, manage_stock FROM products WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
          const short = rows.filter((row) => {
            const managed = !(row.manage_stock === 0 || row.manage_stock === false || row.manage_stock === '0');
            return managed && (Number(row.stock) || 0) < units.get(Number(row.id));
          });
          if (short.length > 0) {
            throw new SaleRefusal('insufficient-stock', tr('Vente refusée: stock insuffisant ({v})', { v: short.map((row) => `${row.name}: ${Number(row.stock) || 0}`).join(', ') }),
              { products: short.map((row) => ({ productId: String(row.id), name: row.name, available: Number(row.stock) || 0, requested: units.get(Number(row.id)) })) });
          }
        },
      });

      if (appointmentId) {
        await payAppointment(db, appointmentId, { saleId: result.id, lines: priced.lines })
          .catch((error) => console.error(`[pos:checkout] sale ${result.id} recorded, appointment ${appointmentId} not marked:`, error.message));
      }

      const paidAt = opened || tableName(payment?.tableNumber);
      if (paidAt && customer) {
        await guestsArrived(db, paidAt, customer.id)
          .catch((error) => console.error(`[pos:checkout] sale ${result.id} recorded, reservation not marked:`, error.message));
      }

      // The paid ticket was a table's open order: it is closed, or only the paid part of a
      // split bill leaves it. Never fails the sale, which is already recorded.
      if (opened) {
        try {
          const order = await orderOfTable(opened);
          if (order) {
            const rest = payment?.split ? sumLines(heldLines(order), priced.lines.map((line) => ({ productId: line.id, quantity: -line.quantity }))) : [];
            if (rest.length > 0) {
              const left = await priceTicket(db, rest, Number(order.discount_percentage) > 0 ? discountOf(order) : null, null, (await offersOf()).all);
              await db.runQuery(
                'UPDATE held_orders SET items = ?, total = ?, subtotal = ?, tax = ?, discount = ?, discount_percentage = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [...heldValues(left, notesOf(heldLines(order))), order.id]);
              // The part paid takes its dishes out of what was sent; the rest is as it was.
              for (const line of priced.lines) {
                const units = Math.max(0, roundQuantity((sent.get(String(line.id)) || 0) - line.quantity));
                if (units > 0) sent.set(String(line.id), units); else sent.delete(String(line.id));
              }
              await db.runQuery('UPDATE held_orders SET sent = ? WHERE id = ?', [writeSent(sent), order.id]);
            } else {
              await closePaid(order.id, result.id, payment?.split ? null : priced);
              await db.runQuery('DELETE FROM held_orders WHERE table_number = ?', [opened]);
            }
          }
          await releaseTable(opened);
        } catch (error) {
          console.error(`[pos:checkout] sale ${result.id} recorded, table ${opened} not closed:`, error.message);
        }
      }

      // The same for a takeaway order that was waiting to be paid.
      if (reopened && !opened && saved) {
        await closePaid(saved.id, result.id, priced)
          .then(() => db.runQuery('DELETE FROM held_orders WHERE id = ?', [saved.id]))
          .catch((error) => console.error(`[pos:checkout] sale ${result.id} recorded, held order ${reopened} not closed:`, error.message));
      }

      const sale = await db.getRow('SELECT created_at FROM sales WHERE id = ?', [result.id]);
      return {
        ok: true,
        receipt: {
          saleId: result.id,
          receiptNumber: result.receipt_number,
          createdAt: sale?.created_at ?? null,
          cashier: author.name,
          method,
          ...(LEAVES.includes(order.type) ? { order } : {}),
          ...(customer ? { customer: customer.name } : {}),
          ...(reward ? { reward: { name: reward.name, cents: priced.rewardCents } } : {}),
          ...(withPoints ? { loyalty: await receiptPoints(db, { saleId: result.id, customerId: customer.id }) } : {}),
          lines: priced.lines.map((line) => ({
            productId: String(line.id), name: line.name, ...(line.detail ? { detail: line.detail } : {}), ...(line.unit ? { unit: line.unit } : {}), quantity: line.quantity,
            unitPriceCents: line.unitPriceCents, lineTotalCents: line.lineTotalCents, vatRate: line.vatRate,
            ...(line.offerCents ? { offer: { name: line.offerName, cents: line.offerCents } } : {}),
          })),
          ...(priced.ticketOffer ? { ticketOffer: { name: priced.ticketOffer.name, cents: priced.ticketOffer.cents } } : {}),
          ...(priced.offerCents ? { offerCents: priced.offerCents } : {}),
          itemCount: priced.itemCount,
          grossCents: priced.grossCents,
          discountCents: priced.discountCents,
          subtotalCents: priced.subtotalCents,
          taxCents: priced.taxCents,
          totalCents: priced.totalCents,
          receivedCents,
          changeCents: receivedCents === null ? null : receivedCents - priced.totalCents,
        },
      };
    } catch (error) {
      if (error instanceof SaleRefusal) {
        console.warn(`[pos:checkout] refused for user ${author.id}: ${error.code}`);
        return refusal(error);
      }
      throw error;
    }
  });
}

module.exports = { registerPosSalesHandlers, FIND_LIMIT };
