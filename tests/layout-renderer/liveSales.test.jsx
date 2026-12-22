/**
 * The POS's Sales provider (pos-template/src/layout-renderer/LiveSalesProvider.jsx) on
 * the designed Tuiles Sales page (tiles grid, chips, ticket cart), with a fake
 * window.electronAPI: the catalogue and stock come from `pos:catalog`, the cart lives in
 * the renderer, checkout sends only lines + the total shown, refusals become notices,
 * the receipt shows what the main process recorded. Plus: the renderer's ticket
 * arithmetic (vendored widgets/salesData.ts) is the main process's (sales/pricing.cjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LayoutPage from '../../pos-template/src/layout-renderer/LayoutPage.jsx';
import { ticketTotals as rendererTotals } from '../../pos-template/src/vendor/pos-ui/index.ts';
import { escapeHtml, receiptHtml, receiptLines } from '../../pos-template/src/lib/receiptPrint.js';

const require = createRequire(import.meta.url);
const { ticketTotals: mainTotals } = require('../../pos-template/src/electron/sales/pricing.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1254; } });
Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1366 });
Object.defineProperty(window, 'innerHeight', { configurable: true, value: 742 });

const PUBLISHED = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'fixtures', 'publish-payload-tuiles.json'), 'utf8'));
const CONFIG = { theme: { language: 'fr' }, layout: { schemaVersion: 1, document: PUBLISHED.layoutDocument } };
const configFor = (design) => {
  const payload = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'fixtures', `publish-payload-${design}.json`), 'utf8'));
  return { theme: { language: 'fr' }, layout: { schemaVersion: 1, document: payload.layoutDocument } };
};

const PRODUCTS = [
  { id: '1', name: 'Café', category: 'Boissons', priceCents: 250, stock: 10, lowStockThreshold: 2, manageStock: true, barcode: '6191234500017', vatRate: 19, priceType: 'ttc' },
  { id: '2', name: 'Thé', category: 'Boissons', priceCents: 200, stock: 1, lowStockThreshold: 2, manageStock: true, barcode: null, vatRate: 7, priceType: 'ht' },
  { id: '3', name: 'Croissant', category: 'Pâtisserie', priceCents: 120, stock: 0, lowStockThreshold: 0, manageStock: true, barcode: null, vatRate: 0, priceType: 'ttc' },
];

function fakeApi(overrides = {}) {
  return {
    posCatalog: vi.fn(async () => ({ products: PRODUCTS, categories: ['Boissons', 'Pâtisserie'], taxEnabled: true })),
    posRegister: vi.fn(async () => ({ status: 'open', openingFloatCents: 10000, cashCents: 0, cardCents: 0, otherCents: 0, nextReceiptNumber: 42, recentSales: [] })),
    posHeldTickets: vi.fn(async () => []),
    posFindProducts: vi.fn(async (query) => (query === '6191234500017'
      ? { match: 'barcode', products: [PRODUCTS[0]] }
      : { match: 'name', products: PRODUCTS.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())) })),
    posHoldTicket: vi.fn(async () => ({ ok: true, id: 1 })),
    posRecallTicket: vi.fn(async () => ({ ok: false, code: 'no-held' })),
    posCheckout: vi.fn(async (payment) => ({
      ok: true,
      receipt: {
        saleId: 42, receiptNumber: 'R000042', cashier: 'Caissière Une', method: payment.method,
        lines: payment.lines.map((line) => {
          const p = PRODUCTS.find((x) => x.id === String(line.productId));
          return { productId: p.id, name: p.name, quantity: line.quantity, unitPriceCents: p.priceCents, lineTotalCents: p.priceCents * line.quantity, vatRate: p.vatRate };
        }),
        itemCount: 0, grossCents: payment.expectedTotalCents, discountCents: 0, subtotalCents: 0, taxCents: 80, totalCents: payment.expectedTotalCents,
        receivedCents: payment.receivedCents ?? null, changeCents: payment.receivedCents ? payment.receivedCents - payment.expectedTotalCents : null,
      },
    })),
    // The Dashboard reads must NOT be called on the Sales page (a cashier has no Lecture on it).
    dashboardKpis: vi.fn(async () => { throw new Error('should not be called'); }),
    ...overrides,
  };
}

let root;
let host;
afterEach(() => {
  if (root) act(() => root.unmount());
  host?.remove();
  root = null;
  document.body.innerHTML = '';
});

async function mount(api, props = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<LayoutPage config={props.config ?? CONFIG} pageId="sales" dataApi={api} fallback={<p data-testid="legacy-sales">legacy</p>} {...props} />);
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const click = async (element) => { await act(async () => { element.click(); await new Promise((r) => setTimeout(r, 10)); }); };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 250)); });

describe('the designed Sales page on live data', () => {
  it('draws the catalogue from pos:catalog with live stock, never the demo products', async () => {
    const api = fakeApi();
    await mount(api);
    expect(q('layout-fallback')).toBeNull();
    expect(api.posCatalog).toHaveBeenCalled();
    expect(api.dashboardKpis).not.toHaveBeenCalled();
    expect(q('product-card-1').textContent).toContain('Café');
    expect(q('product-card-3').getAttribute('data-in-stock')).toBe('false');
    expect(document.body.textContent).not.toContain('Croissant au beurre'); // no demo catalogue
  });

  it('builds a cart in the renderer, totals by the shared rule, and pays by card with only lines + the shown total', async () => {
    const api = fakeApi();
    await mount(api);
    await click(q('product-card-1'));
    await click(q('product-card-1'));
    await click(q('product-card-2'));
    expect(q('ticket-line-1')).not.toBeNull();
    // Café 2×250 TTC + Thé 200 HT +7 % = 714
    expect(q('ticket-total').textContent).toContain('7.14');
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(api.posCheckout).toHaveBeenCalledTimes(1);
    const payment = api.posCheckout.mock.calls[0][0];
    expect(payment).toEqual(expect.objectContaining({ method: 'card', expectedTotalCents: 714, lines: [{ productId: 1, quantity: 2 }, { productId: 2, quantity: 1 }] }));
    expect(Object.keys(payment.lines[0])).toEqual(['productId', 'quantity']); // no price, no user id
    expect(payment.user_id).toBeUndefined();
    expect(q('receipt-dialog').textContent).toContain('R000042');
    expect(q('ticket-line-1')).toBeNull(); // the cart is emptied
    expect(api.posCatalog.mock.calls.length).toBeGreaterThan(1); // stock re-read after the sale
  });

  it('till closed: paying offers to open it, then the payment goes on', async () => {
    let open = false;
    const closed = { status: 'closed', nextReceiptNumber: 42, recentSales: [] };
    const base = fakeApi();
    const api = fakeApi({
      posRegister: vi.fn(async () => (open ? base.posRegister() : closed)),
      openShift: vi.fn(async () => { open = true; return { id: 1 }; }),
    });
    await mount(api);
    await click(q('product-card-1'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    expect(q('open-register-dialog')).not.toBeNull();
    // « Plus tard » keeps the ticket and charges nothing.
    await click(q('open-register-later'));
    expect(q('open-register-dialog')).toBeNull();
    expect(q('ticket-line-1')).not.toBeNull();
    await click(q('ticket-charge'));
    const input = q('open-register-float');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '50,5');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(api.posCheckout).not.toHaveBeenCalled();
    await click(q('open-register-confirm'));
    await flush();
    expect(api.openShift).toHaveBeenCalledWith({ opening_float: 50.5 });
    expect(api.posCheckout).toHaveBeenCalledTimes(1);
    expect(q('receipt-dialog').textContent).toContain('R000042');
  });

  it('till closed meanwhile: the refusal offers to open it, never closing one already open', async () => {
    const ok = fakeApi().posCheckout;
    const api = fakeApi({ openShift: vi.fn() });
    api.posCheckout = vi.fn(async (payment) => (api.posCheckout.mock.calls.length === 1 ? { ok: false, code: 'register-closed' } : ok(payment)));
    await mount(api);
    await click(q('product-card-1'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(q('open-register-dialog')).not.toBeNull();
    await click(q('open-register-confirm'));
    await flush();
    expect(api.openShift).not.toHaveBeenCalled(); // posRegister says it is open again
    expect(api.posCheckout).toHaveBeenCalledTimes(2);
  });

  it('cash: the dialog takes the amount received and shows the change; the receipt keeps both', async () => {
    const api = fakeApi();
    await mount(api);
    await click(q('product-card-1'));
    await click(q('ticket-method-cash'));
    await click(q('ticket-charge'));
    expect(q('cash-dialog')).not.toBeNull();
    const input = q('cash-received');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, '10');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(q('cash-change').textContent).toContain('7.50');
    await click(q('cash-confirm'));
    await flush();
    expect(api.posCheckout.mock.calls[0][0]).toEqual(expect.objectContaining({ method: 'cash', receivedCents: 1000, expectedTotalCents: 250 }));
    expect(q('receipt-change').textContent).toContain('7.50');
    expect(q('receipt-received').textContent).toContain('10.00');
  });

  it('a refusal from the main process is a notice; the cart is kept and the stock re-read', async () => {
    const api = fakeApi({ posCheckout: vi.fn(async () => ({ ok: false, code: 'insufficient-stock', message: 'x', details: { products: [{ productId: '2', name: 'Thé', available: 0, requested: 1 }] } })) });
    await mount(api);
    const reads = api.posCatalog.mock.calls.length;
    await click(q('product-card-2'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(document.body.textContent).toContain('Stock insuffisant : Thé');
    expect(q('receipt-dialog')).toBeNull();
    expect(q('ticket-charge').disabled).toBe(false); // the ticket still holds the line
    expect(api.posCatalog.mock.calls.length).toBeGreaterThan(reads);
  });

  it("the guard's refusal (no session) is a translated notice", async () => {
    const api = fakeApi({ posCheckout: vi.fn(async () => { throw new Error("Error invoking remote method 'pos:checkout': Error: Non authentifié: session absente"); }) });
    await mount(api);
    await click(q('product-card-1'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(document.body.textContent).toContain('Session expirée : reconnectez-vous');
    expect(document.body.textContent).not.toContain('pos:checkout');
  });

  it('without sales Écriture the ticket refuses changes up front (no IPC write)', async () => {
    const api = fakeApi();
    await mount(api, { canWriteSales: false });
    await click(q('product-card-1'));
    expect(document.body.textContent).toContain('Action non autorisée');
    expect(api.posCheckout).not.toHaveBeenCalled();
    expect(api.posHoldTicket).not.toHaveBeenCalled();
  });

  it('the stock limit comes from the database: one Thé left, a second click is refused', async () => {
    const api = fakeApi();
    await mount(api);
    await click(q('product-card-2'));
    await click(q('product-card-2'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(api.posCheckout).toHaveBeenCalledWith(expect.objectContaining({ lines: [{ productId: 2, quantity: 1 }] }));
  });
});

describe('one ticket arithmetic', () => {
  it('the renderer\'s ticketTotals equals the main process\'s on 2 000 random tickets', () => {
    let seed = 7;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const RATES = [0, 5.5, 7, 10, 13, 19, 20];
    for (let i = 0; i < 2000; i++) {
      const lines = Array.from({ length: 1 + Math.floor(random() * 6) }, () => ({
        unitPriceCents: Math.floor(random() * 5000), quantity: 1 + Math.floor(random() * 9),
        vatRate: RATES[Math.floor(random() * RATES.length)], priceType: random() < 0.3 ? 'ht' : 'ttc',
      })).map((line) => (random() < 0.3 ? { ...line, offerCents: Math.floor(random() * line.unitPriceCents * line.quantity) } : line));
      const gross = lines.reduce((sum, line) => sum + mainTotals([line]).totalCents, 0);
      const ticketOffer = random() < 0.2 ? Math.floor(random() * gross) : 0;
      const discount = random() < 0.3 ? { type: 'percent', value: Math.floor(random() * 100) } : random() < 0.3 ? { type: 'amount', value: Math.floor(random() * 3000) } : null;
      const main = mainTotals(lines, discount, null, ticketOffer);
      const renderer = rendererTotals(lines, discount, null, ticketOffer);
      expect(renderer).toEqual({ itemCount: main.itemCount, subtotalCents: main.subtotalCents, discountCents: main.discountCents, taxCents: main.taxCents, totalCents: main.totalCents, ...(main.offerCents ? { offerCents: main.offerCents } : {}) });
    }
  });
});
/** The receipt that prints after a designed-screen sale (src/lib/receiptPrint.js). */
describe('after a sale: receipt and drawer', () => {
  const printedFrame = () => document.querySelector('iframe');
  const payCash = async (api) => {
    await mount(api);
    await click(q('product-card-1'));
    await click(q('ticket-method-cash'));
    await click(q('ticket-charge'));
    await click(q('cash-confirm'));
    await flush();
  };

  it('"print receipts" on: the receipt prints by itself, with the recorded figures', async () => {
    const api = fakeApi({ getAllSettings: vi.fn(async () => ({ printReceipts: 'true' })), getReceiptConfig: vi.fn(async () => JSON.stringify({ header: { showBusinessName: true, businessName: 'Café <Tunis>' } })) });
    await payCash(api);
    const frame = printedFrame();
    expect(frame).not.toBeNull();
    const text = frame.contentDocument.body.textContent;
    expect(text).toContain('CAFÉ <TUNIS>'); // escaped: shown as text, not markup
    expect(text).toContain('Reçu #R000042');
    expect(text).toContain('Caissier: Caissière Une');
    expect(text).toContain('Paiement: Espèces');
    expect(frame.contentDocument.querySelector('tunis')).toBeNull();
  });

  it('"print receipts" off: nothing prints, a notice offers to print', async () => {
    const api = fakeApi({ getAllSettings: vi.fn(async () => ({ printReceipts: 'false' })), getReceiptConfig: vi.fn(async () => null) });
    await payCash(api);
    expect(printedFrame()).toBeNull();
    expect(document.body.textContent).toContain('Imprimer le reçu');
    expect(api.getReceiptConfig).not.toHaveBeenCalled();
  });

  it('a cash sale opens the drawer when it is enabled; a card sale or a disabled drawer does not', async () => {
    const enabled = fakeApi({ getAllSettings: vi.fn(async () => ({ cashDrawerEnabled: 'true' })), openCashDrawer: vi.fn(async () => ({ success: true })) });
    await payCash(enabled);
    expect(enabled.openCashDrawer).toHaveBeenCalledTimes(1);
    act(() => root.unmount()); root = null; document.body.innerHTML = '';

    const card = fakeApi({ getAllSettings: vi.fn(async () => ({ cashDrawerEnabled: 'true' })), openCashDrawer: vi.fn(async () => ({ success: true })) });
    await mount(card);
    await click(q('product-card-1'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(card.openCashDrawer).not.toHaveBeenCalled();
    act(() => root.unmount()); root = null; document.body.innerHTML = '';

    const off = fakeApi({ getAllSettings: vi.fn(async () => ({ cashDrawerEnabled: 'true', cashDrawerAutoOpen: 'false' })), openCashDrawer: vi.fn(async () => ({ success: true })) });
    await payCash(off);
    expect(off.openCashDrawer).not.toHaveBeenCalled();
  });

  it('a drawer that fails to open is a notice; the sale stands', async () => {
    const api = fakeApi({ getAllSettings: vi.fn(async () => ({ cashDrawerEnabled: 'true' })), openCashDrawer: vi.fn(async () => ({ success: false, message: 'Imprimante 10.0.0.9:9100 injoignable' })) });
    await payCash(api);
    expect(document.body.textContent).toContain("Le tiroir-caisse ne s'est pas ouvert");
    expect(q('receipt-dialog').textContent).toContain('R000042');
  });

  it('receiptLines: VAT inside the total, discount, cash received and change; 58 mm paper', () => {
    const receipt = {
      receiptNumber: 'R000007', createdAt: '2026-12-14 09:30:00', cashier: 'Kim', method: 'cash',
      lines: [{ name: 'Café', quantity: 2, lineTotalCents: 500, vatRate: 19 }, { name: 'Thé', quantity: 1, lineTotalCents: 214, vatRate: 7 }],
      grossCents: 714, discountCents: 71, taxCents: 85, totalCents: 643, receivedCents: 1000, changeCents: 357,
    };
    const text = receiptLines(receipt, {}, { currency: 'DT', currencyPosition: 'after', tableNumber: 4 }).map((line) => line.text).join('\n');
    expect(text).toContain('Reçu #R000007');
    expect(text).toContain('Table: 4');
    expect(text).toMatch(/2x {2}Café/);
    expect(text).toMatch(/Sous-total +7\.14 DT/);
    expect(text).toMatch(/Réduction +-0\.71 DT/);
    expect(text).toMatch(/dont TVA +0\.85 DT/);
    expect(text).toContain('6.43 DT');
    expect(text).toMatch(/Rendu +3\.57 DT/);
    expect(receiptHtml([{ text: 'x', align: 'left' }], 58)).toContain('width: 58mm');
    expect(escapeHtml('<b>"&\'')).toBe('&lt;b&gt;&quot;&amp;&#39;');
  });
});

describe('a ticket opened from the floor plan', () => {
  const HELD = { id: 9, tableNumber: 'T4', guests: 3, totalCents: 500, lines: [{ productId: '1', name: 'Café', quantity: 2, unitPriceCents: 250 }] };
  const tableApi = () => fakeApi({
    posHeldTickets: vi.fn(async () => [HELD]),
    posRecallTicket: vi.fn(async () => ({ ok: true, tableNumber: 'T4', guests: 3, discount: null, lines: [{ productId: '1', quantity: 2 }, { productId: '2', quantity: 1 }].slice(0, 1) })),
  });
  const leave = async () => { await act(async () => { root.unmount(); await new Promise((r) => setTimeout(r, 10)); }); root = null; };
  const openTable = { number: 'T4', guests: 3 };
  const EAT_IN = { type: 'dine_in', name: '', phone: '', address: '' };

  it('leaving the screen unchanged writes nothing; a changed order is saved on its table', async () => {
    const api = tableApi();
    await mount(api, { openTable });
    expect(api.posRecallTicket).toHaveBeenCalledWith(9);
    await leave();
    expect(api.posHoldTicket).not.toHaveBeenCalled();

    await mount(api, { openTable });
    await click(q('product-add-1') ?? q('product-card-1'));
    await leave();
    expect(api.posHoldTicket).toHaveBeenCalledWith({ lines: [{ productId: 1, quantity: 3 }], discount: null, tableNumber: 'T4', guests: 3, openedTable: 'T4', order: EAT_IN });
  });

  it('a new order taken at a free table is saved too; an empty one leaves no trace', async () => {
    const api = fakeApi();
    await mount(api, { openTable: { number: 'T6' } });
    await leave();
    expect(api.posHoldTicket).not.toHaveBeenCalled();
    await mount(api, { openTable: { number: 'T6' } });
    await click(q('product-add-1') ?? q('product-card-1'));
    await leave();
    expect(api.posHoldTicket).toHaveBeenCalledWith({ lines: [{ productId: 1, quantity: 1 }], discount: null, tableNumber: 'T6', guests: 0, order: EAT_IN });
  });

  describe('the table picker', () => {
    const TABLES = ['T4', 'T5', 'T6'].map((table_number, id) => ({ id: id + 1, table_number, capacity: 4, status: 'available', x: 50, y: 50, zone: '' }));
    const MODEL = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'walkthrough', 'fixtures', 'model-comptoir.json'), 'utf8'));
    const TILL = { theme: { language: 'fr' }, layout: { schemaVersion: 1, document: MODEL.layoutDocument } };
    const roomApi = (overrides) => Object.assign(tableApi(), { getTables: vi.fn(async () => [...TABLES, { id: 9, table_number: 'T9', status: 'out_of_service' }]), getReservations: vi.fn(async () => []) }, overrides);
    const openPicker = async (api, props) => { await mount(api, { config: TILL, enabledModules: ['tables'], ...props }); };
    const addCoffee = () => click(q('product-add-1') ?? q('product-card-1'));
    const label = () => q('comptoir-table').textContent;

    it('shows every table with its state; one touch on a free one gives it the order', async () => {
      const api = roomApi();
      await openPicker(api);
      expect(label()).toContain('Choisir une table');
      await addCoffee();
      await click(q('comptoir-table'));
      expect(['T4', 'T5', 'T6', 'T9'].map((name) => q(`floor-table-${name}`).dataset.status)).toEqual(['busy', 'free', 'free', 'out']);
      expect(q('floor-table-T9').disabled).toBe(true);
      await click(q('table-covers-more'));
      await click(q('floor-table-T5'));
      expect(q('table-picker')).toBeNull();
      expect(label()).toContain('T5');
      await leave();
      expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ lines: [{ productId: 1, quantity: 1 }], tableNumber: 'T5', guests: 1 }));
    });

    it('a busy table opens its order, and the articles on screen join it', async () => {
      const api = roomApi();
      await openPicker(api);
      await addCoffee();
      await click(q('comptoir-table'));
      await click(q('floor-table-T4'));
      await leave();
      expect(api.posHoldTicket).toHaveBeenCalledTimes(1);
      expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ lines: [{ productId: 1, quantity: 3 }], tableNumber: 'T4', openedTable: 'T4' }));
    });

    it("a table's order on screen moves to a free table; « Sans table » takes a wrong choice back", async () => {
      const api = roomApi();
      await openPicker(api, { openTable });
      await click(q('comptoir-table'));
      expect(q('table-none')).toBeNull();
      await click(q('floor-table-T6'));
      await leave();
      expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ tableNumber: 'T6', openedTable: 'T4' }));

      await openPicker(roomApi());
      await click(q('comptoir-table'));
      await click(q('floor-table-T5'));
      await click(q('comptoir-table'));
      await click(q('table-none'));
      expect(label()).toContain('Choisir une table');
    });

    it('another order on screen is saved before a busy table opens its own', async () => {
      const held = [HELD, { ...HELD, id: 10, tableNumber: 'T5' }];
      const api = roomApi({
        posHeldTickets: vi.fn(async () => held),
        posRecallTicket: vi.fn(async (id) => ({ ok: true, tableNumber: id === 10 ? 'T5' : 'T4', guests: 2, discount: null, lines: [{ productId: '1', quantity: 2 }] })),
      });
      await openPicker(api, { openTable });
      await addCoffee();
      await click(q('comptoir-table'));
      await click(q('floor-table-T5'));
      expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ lines: [{ productId: 1, quantity: 3 }], tableNumber: 'T4', openedTable: 'T4' }));
      expect(label()).toContain('T5');
      await leave();
      expect(api.posHoldTicket).toHaveBeenCalledTimes(1);
    });
  });

  it('a part of the bill never replaces the order that stays on the table', async () => {
    const api = tableApi();
    await mount(api, { openTable: { ...openTable, split: [{ productId: '1', quantity: 1 }] } });
    await click(q('product-add-1') ?? q('product-card-1'));
    await leave();
    expect(api.posHoldTicket).not.toHaveBeenCalled();
  });
});

describe('choices, set menus and takeaway on the sale screen', () => {
  const MENU = {
    id: '9', name: 'Menu midi', category: 'Menus', priceCents: 1200, stock: 0, lowStockThreshold: 0, manageStock: false, barcode: null, vatRate: 19, priceType: 'ttc',
    optionGroups: [
      { id: 1, name: 'Plat', min: 1, max: 1, options: [{ id: 11, name: 'Poulet', priceCents: 0 }, { id: 12, name: 'Poisson', priceCents: 300 }, { id: 13, name: 'Agneau', priceCents: 0, soldOut: true }, { id: 14, name: 'Retiré', priceCents: 0, hidden: true }] },
      { id: 2, name: 'Boisson', min: 1, max: 1, options: [{ id: 21, name: 'Eau', priceCents: 0 }] },
      { id: 3, name: 'Suppléments', min: 0, max: 2, options: [{ id: 31, name: 'Frites', priceCents: 200 }, { id: 32, name: 'Salade', priceCents: 150 }, { id: 33, name: 'Sauce', priceCents: 50 }] },
    ],
  };
  const menuApi = (overrides) => fakeApi({ posCatalog: vi.fn(async () => ({ products: [...PRODUCTS, MENU], categories: ['Boissons', 'Menus'], taxEnabled: true })), ...overrides });
  const addMenu = () => click(q('product-add-9') ?? q('product-card-9'));
  const type = (label, value) => act(async () => {
    const input = document.getElementById(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  it('asks each choice once, prices them, and sends the line with its choices', async () => {
    const api = menuApi();
    await mount(api);
    await addMenu();
    expect(q('option-13').disabled).toBe(true);
    expect(q('option-14')).toBeNull();
    expect(q('option-21').getAttribute('aria-pressed')).toBe('true'); // the only drink: already chosen
    expect(q('options-confirm').disabled).toBe(true);
    expect(q('options-confirm').textContent).toContain('Plat');
    await click(q('option-11'));
    await click(q('option-12')); // one answer replaces the other
    expect(q('option-11').getAttribute('aria-pressed')).toBe('false');
    for (const id of [31, 32, 33]) await click(q(`option-${id}`)); // two at most
    expect(q('option-33').getAttribute('aria-pressed')).toBe('false');
    await click(q('options-confirm'));
    expect(q('options-dialog')).toBeNull();
    expect(q('line-detail').textContent).toBe('Poisson, Eau, Frites, Salade');
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(api.posCheckout).toHaveBeenCalledWith(expect.objectContaining({ lines: [{ productId: '9~12.21.31.32', quantity: 1 }], expectedTotalCents: 1850 }));
  });

  it('a saved line comes back with its choices; one no longer offered is named, not lost in silence', async () => {
    const api = menuApi({
      posHeldTickets: vi.fn(async () => [{ id: 5, tableNumber: null, order: { type: 'takeaway', name: 'Ines', phone: '', address: '' }, lines: [] }]),
      posRecallTicket: vi.fn(async () => ({
        ok: true, heldId: 5, tableNumber: null, guests: 0, discount: null, order: { type: 'takeaway', name: 'Ines', phone: '', address: '' },
        lines: [{ productId: '9~11.21', name: 'Menu midi', quantity: 2 }, { productId: '9~99', name: 'Ancien menu', quantity: 1 }],
      })),
    });
    await mount(api, { openTable: { ticketId: 5 } });
    await flush();
    expect(api.posRecallTicket).toHaveBeenCalledWith(5);
    expect([...document.querySelectorAll('[data-testid="line-detail"]')].map((e) => e.textContent)).toEqual(['Poulet, Eau']);
    expect(q('order-contact').textContent).toContain('Ines');
    // Leaving unchanged would be silent, but a line was dropped: the saved order is updated in place.
    await addMenu();
    await click(q('option-12'));
    await click(q('options-confirm'));
    await act(async () => { root.unmount(); await new Promise((r) => setTimeout(r, 10)); });
    root = null;
    expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ openedHeld: 5, order: { type: 'takeaway', name: 'Ines', phone: '', address: '' }, lines: [{ productId: '9~11.21', quantity: 2 }, { productId: '9~12.21', quantity: 1 }] }));
  });

  it('a delivery carries its customer to the till; the shop without the module sees no such buttons', async () => {
    const api = menuApi();
    await mount(api, { config: configFor('classique') });
    await click(q('product-add-1') ?? q('product-card-1'));
    await click(q('order-type-delivery'));
    await click(q('order-contact'));
    await type('contact-name', 'Karim');
    await type('contact-address', '3 rue de Marseille');
    await click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer'));
    expect(q('order-contact').textContent).toContain('Karim');
    await click([...document.querySelectorAll('button')].find((b) => /attente/i.test(b.textContent)));
    expect(api.posHoldTicket).toHaveBeenCalledWith(expect.objectContaining({ order: { type: 'delivery', name: 'Karim', phone: '', address: '3 rue de Marseille' } }));
    act(() => root.unmount());
    root = null;
    await mount(fakeApi(), { enabledModules: ['tables'] });
    expect(q('order-type-bar')).toBeNull();
  });
});

describe('the customer and their reward on the sale screen', () => {
  const SALMA = { id: 7, name: 'Salma', phone: '22 123 456', address: '', points: 60 };
  const REWARDS = [
    { id: 1, name: 'Café offert', cost: 50, type: 'product', value: 0, productId: '1', productName: 'Café', active: true },
    { id: 2, name: 'Cinq dinars', cost: 100, type: 'amount', value: 500, productId: null, active: true },
    { id: 3, name: 'Arrêtée', cost: 1, type: 'percent', value: 50, productId: null, active: false },
  ];
  const shopApi = (overrides) => fakeApi({ posSaleCustomers: vi.fn(async () => [SALMA]), posLoyalty: vi.fn(async () => ({ ok: true, program: {}, rewards: REWARDS })), ...overrides });
  const choose = async () => { await click(q('ticket-customer')); await flush(); await click(q('customer-7')); };

  it('only in shops with the modules', async () => {
    await mount(shopApi(), { enabledModules: ['pos-core'] });
    expect(q('customer-bar')).toBeNull();
    act(() => root.unmount());
    const api = shopApi();
    await mount(api, { enabledModules: ['pos-core', 'customer-management'] });
    await click(q('product-card-1'));
    await choose();
    expect(q('ticket-customer').textContent).toBe('Salma');
    expect([q('ticket-points'), q('ticket-reward')]).toEqual([null, null]);
    expect(api.posLoyalty).not.toHaveBeenCalled();
  });

  it('a user who may only look cannot choose', async () => {
    const api = shopApi();
    await mount(api, { canWriteSales: false });
    await click(q('ticket-customer'));
    expect(q('customer-picker')).toBeNull();
  });

  it('the reward changes the total sent, and leaves with its product', async () => {
    const api = shopApi();
    await mount(api);
    await click(q('product-card-1'));
    await click(q('product-card-2'));
    await choose();
    await click(q('ticket-reward'));
    await flush();
    expect(q('reward-3')).toBeNull();
    expect(q('reward-2').disabled).toBe(true);
    expect(q('reward-2').textContent).toContain('Encore 40 points');
    await click(q('reward-1'));
    expect(q('ticket-total').textContent).toContain('2.14');
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    await flush();
    expect(api.posCheckout).toHaveBeenCalledWith(expect.objectContaining({ customerId: 7, rewardId: 1, expectedTotalCents: 214 }));

    await click(q('product-card-1'));
    await choose();
    await click(q('ticket-reward'));
    await click(q('reward-1'));
    await click(q('ticket-dec-1') ?? q('cart-dec-1') ?? [...document.querySelectorAll('button')].find((b) => /Diminuer|Retirer un|moins/i.test(b.getAttribute('aria-label') || '')));
    await flush();
    expect(q('ticket-reward')).toBeNull();
    expect(document.body.textContent).toContain('Récompense retirée');
  });

  it('the till and the main process agree on every reward', () => {
    const lines = [
      { productId: '1', parentId: null, ownPriceCents: 250, unitPriceCents: 300, quantity: 2, vatRate: 19, priceType: 'ttc' },
      { productId: '11', parentId: '10', ownPriceCents: 333, unitPriceCents: 333, quantity: 1, vatRate: 7, priceType: 'ht' },
    ];
    const rewards = [['product', 0, '1'], ['product', 0, '10'], ['product', 0, '99'], ['amount', 500, null], ['amount', 99999, null], ['percent', 33, null]];
    for (const [type, value, productId] of rewards) for (const discount of [null, { type: 'percent', value: 15 }, { type: 'amount', value: 801 }]) {
      const { lines: _lines, grossCents: _gross, ...main } = mainTotals(lines, discount, { type, value, productId });
      expect(rendererTotals(lines, discount, { type, value, productId })).toEqual(main);
    }
  });

  it('the receipt names the reward and says the points', () => {
    const lines = receiptLines({ receiptNumber: 'R1', method: 'card', lines: [], grossCents: 1000, discountCents: 350, totalCents: 650, taxCents: 0, customer: 'Salma', reward: { name: 'Café offert', cents: 250 }, loyalty: { gained: 6, used: -50, balance: 16 } }, {}, { currency: 'DT', currencyPosition: 'after' }).map((line) => line.text.replace(/\s+/g, ' ').trim());
    expect(lines).toEqual(expect.arrayContaining(['Réduction -1.00 DT', 'Café offert -2.50 DT', 'Salma', 'Points : +6', 'Récompense : -50 points', 'Solde : 16 points']));
  });
});
