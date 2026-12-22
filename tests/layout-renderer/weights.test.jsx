/**
 * Selling by weight on the till's screens: a touch asks how much, the line shows « 0.350 kg »
 * and is weighed again rather than counted. And the kitchen families of the products page:
 * the owner is told which products never reach the kitchen, and answers once per family.
 */
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ config: {} }));
vi.mock('../../pos-template/src/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canRead: true, canCreate: true, canUpdate: true, canDelete: true }) }));
vi.mock('../../pos-template/src/hooks/useAppConfig', () => ({ useAppConfig: () => ({ config: app.config, electronConfig: app.config }) }));
vi.mock('../../pos-template/src/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, role: 'ADMIN' } }) }));

const LayoutPage = (await import('../../pos-template/src/layout-renderer/LayoutPage.jsx')).default;
const Products = (await import('../../pos-template/src/pages/Products.jsx')).default;
const RefundDialog = (await import('../../pos-template/src/components/RefundDialog.jsx')).default;
const units = await import('../../pos-template/src/lib/units.js');
const { quantityOf, readDelivery, countSummary } = await import('../../pos-template/src/lib/stockWork.js');
const { unitsFromCell } = await import('../../pos-template/src/lib/catalogueColumns.js');
const { receiptLines } = await import('../../pos-template/src/lib/receiptPrint.js');
const { ticketTotals } = await import('../../pos-template/src/vendor/pos-ui/index.ts');
const require = createRequire(import.meta.url);
const main = require('../../pos-template/src/electron/stock/units.cjs');
const pricing = require('../../pos-template/src/electron/sales/pricing.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1254; } });
Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1366 });
Object.defineProperty(window, 'innerHeight', { configurable: true, value: 742 });

const wait = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === text || item.getAttribute('aria-label') === text);
const click = async (element) => { await act(async () => element.click()); await wait(); };
const type = async (element, value) => { await act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}); };
let root;
async function show(element) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<MemoryRouter>{element}</MemoryRouter>));
  await wait(80);
}
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; app.config = {}; });

const configFor = (design) => ({ theme: { language: 'fr' }, layout: { schemaVersion: 1, document: JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'fixtures', `publish-payload-${design}.json`), 'utf8')).layoutDocument } });
const product = (values) => ({ category: 'Légumes', stock: 4, lowStockThreshold: 0, manageStock: true, barcode: null, vatRate: 0, priceType: 'ttc', ...values });
const CATALOGUE = [
  product({ id: '1', name: 'Tomates', priceCents: 285, unit: 'kg', kitchenUnsaid: true }),
  product({ id: '2', name: 'Pain', priceCents: 100 }),
];
const tillApi = () => ({
  posCatalog: vi.fn(async () => ({ products: CATALOGUE, categories: ['Légumes'], taxEnabled: false })),
  posRegister: vi.fn(async () => ({ status: 'open', openingFloatCents: 0, cashCents: 0, cardCents: 0, otherCents: 0, nextReceiptNumber: 1, recentSales: [] })),
  posHeldTickets: vi.fn(async () => []),
  posCheckout: vi.fn(async () => ({ ok: false, code: 'register-busy', message: 'x' })),
});

describe('selling by weight', () => {
  it.each(['tuiles', 'comptoir', 'service', 'epure', 'analytique', 'classique', 'bistrot', 'express', 'galerie', 'nuit'])('asks the weight, and weighs again instead of adding a kilo (%s)', async (design) => {
    const api = tillApi();
    await show(<LayoutPage config={configFor(design)} pageId="sales" dataApi={api} fallback={<p>legacy</p>} />);
    const tile = () => q('product-add-1') ?? q('product-card-1') ?? [...document.querySelectorAll('button')].find((item) => item.textContent.includes('Tomates') && !item.closest('[role=dialog]'));
    await click(tile());
    expect(q('weight-dialog').textContent).toContain('2.85');
    expect(q('weight-confirm').disabled).toBe(true);
    for (const key of ['0', 'Virgule', '3', '5']) await click([...q('weight-dialog').querySelectorAll('button')].find((item) => item.getAttribute('aria-label') === key));
    expect(q('weight-confirm').textContent).toContain('1.00');
    await click(q('weight-confirm'));
    expect(q('weight-dialog')).toBeNull();
    expect(document.querySelector('[data-testid="line-measure"]').textContent).toBe('0.350 kg');

    // The same product again adds to its line; the stock left is said.
    await click(tile());
    await type(q('weight-input'), '3,651');
    expect(q('weight-dialog').textContent).toContain('Il en reste 3.650 kg');
    expect(q('weight-confirm').disabled).toBe(true);
    await type(q('weight-input'), '0,15');
    await click(q('weight-confirm'));
    expect(q('line-measure').textContent).toBe('0.500 kg');

    // Weighed again: exactly that much, up to all the stock.
    await click(q('line-measure'));
    await type(q('weight-input'), '4');
    await click(q('weight-confirm'));
    expect(q('line-measure').textContent).toBe('4.000 kg');
    await click(q('line-measure'));
    await click(button('Retirer'));
    expect(q('line-measure')).toBeNull();
  });

  it('sends the weight and the price shown', async () => {
    const api = tillApi();
    await show(<LayoutPage config={configFor('tuiles')} pageId="sales" dataApi={api} fallback={<p>legacy</p>} />);
    await click(q('product-card-1'));
    await type(q('weight-input'), '1.275');
    await click(q('weight-confirm'));
    await click(q('product-card-2'));
    await click(q('ticket-method-card'));
    await click(q('ticket-charge'));
    expect(api.posCheckout.mock.calls[0][0]).toMatchObject({ expectedTotalCents: 463, lines: [{ productId: 1, quantity: 1.275 }, { productId: 2, quantity: 1 }] });
  });

  it('the screens and the main process follow the same rules', () => {
    for (const unit of ['kg', 'Kilo', 'g', 'L', 'litre', 'cl', 'ml', 'm', 'mètre', 'pièce', 'pack', 'unit', '', null, undefined]) {
      expect(units.measureOf(unit) ?? null).toEqual(main.measureOf(unit) ?? null);
      for (const quantity of [0.35, 0.3505, 1, 2.5, 250]) {
        expect(units.fitsUnit(quantity, unit)).toBe(main.fitsUnit(quantity, unit));
        expect(units.quantityText(quantity, unit)).toBe(main.quantityText(quantity, unit));
      }
    }
    for (let i = 1; i < 500; i += 1) {
      const lines = [{ quantity: i / 1000 * 7 % 5 + 0.001, unitPriceCents: 37 * i % 6000, vatRate: 19, priceType: i % 2 ? 'ht' : 'ttc', unit: 'kg' }].map((line) => ({ ...line, quantity: units.roundQuantity(line.quantity) }));
      expect(ticketTotals(lines, { kind: 'percent', value: 10 }).totalCents).toBe(pricing.ticketTotals(lines, { kind: 'percent', value: 10 }).totalCents);
    }
  });

  it('reads weights typed or imported, and only for what is weighed', () => {
    expect([quantityOf('0,35', 'kg'), quantityOf('.5', 'L'), quantityOf('0.3505', 'kg'), quantityOf('0,35'), quantityOf('12'), quantityOf('-1', 'kg'), quantityOf('')]).toEqual([0.35, 0.5, null, null, 12, null, null]);
    expect([unitsFromCell('12,5 kg'), unitsFromCell('12'), unitsFromCell('-3'), unitsFromCell('beaucoup')]).toEqual([12.5, 12, 0, undefined]);
    expect(readDelivery([{ quantity: '12,5', cost: '1.55', unit: 'kg' }], (text) => Math.round(Number(text) * 100))).toMatchObject({ valid: true, totalCents: 1938 });
    expect(countSummary([{ counted: 22.2, expected: 22.5, costCents: 155 }])).toMatchObject({ missing: 0.3, valueCents: -46 });
    const text = JSON.stringify(receiptLines({ receiptNumber: 'R1', lines: [{ name: 'Tomates', quantity: 0.35, unit: 'kg', unitPriceCents: 285, lineTotalCents: 100 }], totalCents: 100 }, {}));
    expect(text).toContain('0.350 kg  Tomates');
  });

  it('gives a weight back in one touch, all of it', async () => {
    window.electronAPI = new Proxy({
      posRefundSearch: async () => [{ saleId: 9, receiptNumber: 'R9', createdAt: '2026-12-20 10:00:00', totalCents: 363, returned: 'none', content: '1.275 kg × Tomates' }],
      posRefundSale: async () => ({ ok: true, registerOpen: true, drawerCents: 5000, saleId: 9, receiptNumber: 'R9', createdAt: '2026-12-20 10:00:00', totalCents: 363, method: 'cash', lines: [{ itemId: 1, name: 'Tomates', quantity: 1.275, unit: 'kg', returned: 0, remaining: 1.275, paidCents: 363, managesStock: true }] }),
    }, { get: (target, name) => target[name] ?? (async () => null) });
    await show(<RefundDialog api={window.electronAPI} onClose={() => {}} />);
    await wait(400);
    await click(q('refund-ticket'));
    await click(button('Un Tomates de plus'));
    expect(q('refund-quantity').textContent).toBe('1.275 kg');
  });
});

describe('what goes to the kitchen, in Produits', () => {
  it('names the families nobody answered for, and saves one answer per family', async () => {
    app.config = { modules: ['pos-core', 'products', 'kitchen'] };
    let families = [{ name: 'Burgers', products: 3, inKitchen: 0, department: '', cooked: null }, { name: 'Boissons', products: 2, inKitchen: 0, department: '', cooked: false }];
    const posKitchenFamiliesSave = vi.fn(async () => { families = families.map((family) => ({ ...family, cooked: family.cooked ?? true })); });
    window.electronAPI = new Proxy({
      getProducts: async () => [{ id: 1, name: 'Cheese', family: 'Burgers', price: 12, stock: 0, manage_stock: 0, requires_kitchen: 0 }],
      getFamilies: async () => [{ id: 1, name: 'Burgers' }], posKitchenFamilies: async () => families, posKitchenFamiliesSave,
    }, { get: (target, name) => target[name] ?? (async () => null) });
    await show(<Products enabledModules={['pos-core', 'products', 'kitchen']} />);
    expect(q('kitchen-unsaid').textContent).toContain('Burgers');
    expect(q('kitchen-unsaid').textContent).not.toContain('Boissons');
    await click(button('Choisir'));
    await click(q('kitchen-family-Burgers').querySelector('[aria-pressed]'));
    await click(button('Enregistrer'));
    expect(posKitchenFamiliesSave).toHaveBeenCalledWith([expect.objectContaining({ name: 'Burgers', cooked: true })]);
    await wait(60);
    expect(q('kitchen-unsaid')).toBeNull();
  });
});
