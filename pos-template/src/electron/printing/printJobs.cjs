/**
 * What is printed, and where.
 *
 * - A receipt goes to the receipt printer (the default one first). With none configured the
 *   caller is told so and opens Windows' own print window, as before.
 * - A kitchen ticket goes, by itself, to the printer of its department: the one chosen for it
 *   in Matériel, else the printer of that kind (Bar, Grill...), else the kitchen printer.
 *   The setting `printKitchen` stops it all. Dishes taken off an order are printed too:
 *   paper in the kitchen cannot be corrected.
 *
 * Kitchen tickets are read back from the database a moment after they are written, so an
 * order whose transaction failed prints nothing. Each printer does one ticket at a time.
 */

const { tr, getLocale } = require('../i18n/index.cjs');
const printers = require('./printers.cjs');
const { quantityText } = require('../stock/units.cjs');

const RETRY_MS = 1500;
const SETTLE_MS = 250;
/** The kinds of printer that serve one of the kitchen's usual departments. */
const KIND_OF_DEPARTMENT = { bar: 'bar', boulangerie: 'bakery', grill: 'grill', 'pâtisserie': 'dessert', desserts: 'dessert' };
const RECEIPT_PRINTER_SQL = `SELECT * FROM printer_configs WHERE is_enabled = 1 AND printer_type = 'receipt' ORDER BY is_default DESC, id ASC LIMIT 1`;

const itemsOf = (raw) => { try { const items = typeof raw === 'string' ? JSON.parse(raw) : raw; return Array.isArray(items) ? items : []; } catch { return []; } };
const localTime = (stored) => {
  const date = stored ? new Date(`${String(stored).replace(' ', 'T')}Z`) : new Date();
  return (Number.isNaN(date.getTime()) ? new Date() : date).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
};
const dishLines = (items) => items.flatMap((item) => [
  { text: `${item.unit ? quantityText(item.quantity, item.unit) : `${item.quantity} x`} ${item.name || item.product_name || ''}`, align: 'left', big: true },
  ...(item.special_instructions ? [{ text: `   ${item.special_instructions}`, align: 'left', bold: true }] : []),
]);

/** The paper of one or several kitchen tickets of the same order. */
function kitchenLines(orders) {
  const [first] = orders;
  const place = /^\d+$/.test(first.table_number || '') ? tr('Table {number}', { number: first.table_number }) : tr(first.table_number || 'Comptoir');
  return [
    { text: orders.length === 1 ? tr(first.department || 'Cuisine').toUpperCase() : tr('Cuisine').toUpperCase(), bold: true },
    { text: place, big: true },
    { label: tr('Commande {id}', { id: first.id }), value: localTime(first.created_at) },
    ...(first.server_name ? [{ text: tr('Serveur : {server_name}', { server_name: first.server_name }), align: 'left' }] : []),
    ...(first.customer_name ? [{ text: tr('Client : {customer_name}', { customer_name: first.customer_name }), align: 'left' }] : []),
    ...(['high', 'urgent'].includes(first.priority) ? [{ text: tr('URGENT'), big: true }] : []),
    ...orders.flatMap((order) => [{ sep: true }, ...(orders.length > 1 ? [{ text: tr(order.department || 'Cuisine'), bold: true }] : []), ...dishLines(itemsOf(order.items))]),
    ...(first.notes ? [{ sep: true }, { text: tr('Note : {notes}', { notes: first.notes }), align: 'left', bold: true }] : []),
  ];
}

const cancelledLines = ({ department, place, items }) => [
  { text: tr('*** ANNULÉ ***'), big: true },
  { text: tr(place || 'Comptoir'), big: true },
  { label: tr(department || 'Cuisine'), value: localTime() },
  { sep: true },
  ...dishLines(items),
  { text: tr('Ne pas préparer'), bold: true },
];

const testLines = (printer) => [
  { text: tr('Test d\'impression'), big: true },
  { text: printer.name, bold: true },
  { sep: true },
  { text: tr('Accents : é è ê à ù ç œ É À'), align: 'left' },
  { label: tr('Prix'), value: '12,500 DT' },
  { sep: true },
  { text: tr('Papier {v} mm', { v: printer.paper_width || 80 }), align: 'left' },
  { text: new Date().toLocaleString(getLocale()) },
  { text: tr('Si vous lisez ceci, l\'imprimante marche.') },
];

/**
 * `db`: getRow/getData; `hasModule`; `notify(message)`: tells the screen a kitchen ticket
 * did not come out. `out` and the delays: tests only.
 */
function createPrintJobs({ db, hasModule = async () => true, notify = () => {}, out = printers, retryMs = RETRY_MS, settleMs = SETTLE_MS }) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const busy = new Map();

  /** One ticket at a time per printer; a printer that was not reached is tried once more. */
  function print(printer, lines, options) {
    const work = async () => {
      try {
        await out.printTicket(printer, lines, options);
      } catch (error) {
        if (error.reached !== false) throw error; // it may have printed: never twice
        await wait(retryMs);
        await out.printTicket(printer, lines, options);
      }
    };
    const job = (busy.get(printer.id) || Promise.resolve()).then(work);
    busy.set(printer.id, job.catch(() => {}));
    return job;
  }

  async function receipt(lines, options) {
    const printer = await db.getRow(RECEIPT_PRINTER_SQL);
    if (!printer) return { printed: false, reason: 'no-printer' };
    try {
      await print(printer, lines, options);
      return { printed: true, printer: printer.name };
    } catch (error) {
      return { printed: false, reason: 'failed', message: error.message };
    }
  }

  /** department -> { printer, auto, copies, delay, group } or null without a printer. */
  async function routeOf(department) {
    const name = String(department || 'Cuisine');
    const route = await db.getRow('SELECT * FROM department_printer_routes WHERE department = ? COLLATE NOCASE', [name]);
    const options = { copies: Math.min(10, Math.max(1, Number(route?.copies) || 1)), delay: Number(route?.print_delay_ms) || 0, group: Boolean(route?.group_orders) };
    if (route?.printer_id) {
      const chosen = await db.getRow('SELECT * FROM printer_configs WHERE id = ? AND is_enabled = 1', [route.printer_id]);
      if (chosen) return { printer: chosen, auto: Boolean(route.auto_print), ...options };
    }
    const kind = KIND_OF_DEPARTMENT[name.toLowerCase()] || 'kitchen';
    const printer = await db.getRow("SELECT * FROM printer_configs WHERE is_enabled = 1 AND printer_type IN (?, 'kitchen') ORDER BY printer_type = ? DESC, is_default DESC, id ASC LIMIT 1", [kind, kind]);
    return printer ? { printer, auto: true, ...options } : null;
  }

  async function automatic() {
    if (!(await hasModule('kitchen'))) return false;
    const row = await db.getRow("SELECT value FROM settings WHERE key = 'printKitchen'");
    return row?.value !== 'false' && row?.value !== '0';
  }

  const failed = (what, printer, error) => notify({ what, printer: printer.name, message: error.message });

  const waiting = new Set();
  let timer = null;
  let flushing = Promise.resolve();
  async function flush() {
    const ids = [...waiting];
    waiting.clear();
    timer = null;
    if (ids.length === 0 || !(await automatic())) return;
    const orders = await db.getData(`SELECT * FROM kitchen_orders WHERE status <> 'cancelled' AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ids);
    const tickets = new Map();
    for (const order of orders) {
      const route = await routeOf(order.department);
      if (!route?.auto) continue;
      const same = `${route.printer.id}/${order.held_order_id ? `h${order.held_order_id}` : `s${order.sale_id}`}`;
      const key = route.group && (order.held_order_id || order.sale_id) ? same : `o${order.id}`;
      if (!tickets.has(key)) tickets.set(key, { route, orders: [] });
      tickets.get(key).orders.push(order);
    }
    await Promise.all([...tickets.values()].map(async ({ route, orders: together }) => {
      if (route.delay) await wait(route.delay);
      try {
        await print(route.printer, kitchenLines(together), { copies: route.copies });
      } catch (error) {
        failed(tr('Commande {id} ({v})', { id: together[0].id, v: tr(together[0].table_number || 'Comptoir') }), route.printer, error);
      }
    }));
  }

  /** A kitchen ticket was just written. */
  function kitchenOrder(id) {
    waiting.add(id);
    if (!timer) timer = setTimeout(() => { flushing = flush().catch((error) => console.error('[Print] kitchen:', error.message)); }, settleMs);
  }

  /** Dishes the kitchen must no longer cook: [{ department, place, items: [{ name, quantity }] }]. */
  async function kitchenCancelled(tickets) {
    try {
      if (tickets.length === 0 || !(await automatic())) return;
      for (const ticket of tickets) {
        const route = await routeOf(ticket.department);
        if (!route?.auto) continue;
        await print(route.printer, cancelledLines(ticket)).catch((error) => failed(tr('Annulation ({v})', { v: tr(ticket.place || 'Comptoir') }), route.printer, error));
      }
    } catch (error) {
      console.error('[Print] kitchen:', error.message);
    }
  }

  /** The print button of the kitchen screen: whatever the automatic setting says. */
  async function kitchenAgain(id) {
    const order = await db.getRow('SELECT * FROM kitchen_orders WHERE id = ?', [id]);
    if (!order) throw new Error(tr('Commande introuvable'));
    const lines = kitchenLines([order]);
    const route = await routeOf(order.department);
    if (!route) return { printed: false, reason: 'no-printer', lines };
    try {
      await print(route.printer, lines);
      return { printed: true, printer: route.printer.name };
    } catch (error) {
      return { printed: false, reason: 'failed', message: error.message };
    }
  }

  /** Every kitchen ticket asked for so far has been dealt with (tests). */
  const idle = async () => { while (timer) await wait(5); await flushing; await Promise.all(busy.values()); };

  return { receipt, kitchenOrder, kitchenCancelled, kitchenAgain, testPage: (printer) => print(printer, testLines(printer)), idle };
}

module.exports = { createPrintJobs, kitchenLines, RECEIPT_PRINTER_SQL };
