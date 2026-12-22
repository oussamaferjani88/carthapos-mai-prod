/**
 * The jobs behind the Stock page (pos-template/src/pages/stock): supplier deliveries, only
 * with the suppliers module, and counting, in every shop.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../pos-template/src/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canRead: true, canCreate: true, canUpdate: true, canDelete: true }) }));
vi.mock('../../pos-template/src/hooks/useAppConfig', () => ({ useAppConfig: () => ({ config: {} }) }));

const { useStockWork } = await import('../../pos-template/src/pages/stock/StockWork.jsx');
const { countSummary, readDelivery } = await import('../../pos-template/src/lib/stockWork.js');
const { centsFromText } = await import('../../pos-template/src/hooks/useMoney.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

const PRODUCTS = [
  { id: '1', name: 'Café', category: 'Épicerie', stock: 10, costCents: 400, manageStock: true, barcode: '611' },
  { id: '2', name: 'Lait', category: 'Frais', stock: 5, costCents: 100, manageStock: true, barcode: null },
  { id: '3', name: 'Menu midi', category: 'Menus', stock: 0, costCents: 0, manageStock: false, barcode: null },
];
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const q = (selector) => document.querySelector(selector);
const button = (text) => [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === text);
const click = async (element) => { await act(async () => element.click()); await wait(); };
const type = (element, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
});
const enter = async (element) => { await act(async () => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))); await wait(); };

function Stock({ modules }) {
  const { page, actions } = useStockWork(modules);
  return page ?? <>{actions.receive ? <button type="button" onClick={actions.receive}>Réceptions</button> : null}<button type="button" onClick={actions.count}>Compter</button></>;
}
async function open(modules, { api = {}, entry = '/inventory' } = {}) {
  window.electronAPI = { posStockList: async () => PRODUCTS, getSuppliers: async () => [{ id: 7, name: 'Bondin', is_active: 1 }], posPurchases: async () => [], posCountCurrent: async () => null, posCountHistory: async () => [], ...api };
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[entry]}><Stock modules={modules} /></MemoryRouter>));
  await wait();
}

describe('what a shop has', () => {
  it('deliveries only with the suppliers module, counting always', async () => {
    await open(['pos-core']);
    expect([button('Réceptions'), Boolean(button('Compter'))]).toEqual([undefined, true]);
  });
  it('the address cannot open deliveries without the module', async () => {
    await open(['pos-core'], { entry: { pathname: '/inventory', state: { view: 'deliveries' } } });
    expect(q('[data-testid="deliveries"]')).toBeNull();
  });
});

describe('a delivery', () => {
  it('scans products, and sends quantities, costs and what is paid', async () => {
    const posPurchaseReceive = vi.fn(async () => ({ ok: true, id: 1 }));
    await open(['suppliers'], { api: { posPurchaseReceive }, entry: { pathname: '/inventory', state: { view: 'deliveries', startNew: true, supplierId: 7 } } });
    const search = q('[aria-label="Ajouter un produit"]');
    expect(button('Enregistrer la réception').disabled).toBe(true);
    for (let n = 0; n < 2; n += 1) { await type(search, '611'); await enter(search); }
    await type(search, 'menu midi');
    expect(q('[data-testid="delivery-results"]').textContent).toContain('Aucun produit suivi');
    await type(search, '');
    await type(q(`[aria-label="Prix d'achat de Café"]`), '4,50');
    expect(q('[data-testid="delivery-total"]').textContent).toContain('9.00');
    await click(button('Tout payé'));
    await click(button('Enregistrer la réception'));
    expect(posPurchaseReceive.mock.calls[0][0]).toMatchObject({ supplierId: 7, paidCents: 900, method: 'cash', lines: [{ productId: 1, quantity: 2, costCents: 450 }] });
    expect(q('[data-testid="deliveries"]')).not.toBeNull();
  });
  it('a wrong quantity or price is never sent as something else', () => {
    const line = (quantity, cost) => readDelivery([{ quantity, cost }], centsFromText);
    expect([line('2', '1,5').totalCents, line('2', '1,5').valid]).toEqual([300, true]);
    expect([line('0', '1'), line('1.5', '1'), line('', '1'), line('2', 'abc')].map((read) => read.valid)).toEqual([false, false, false, false]);
  });
});

describe('a count', () => {
  const COUNT = { id: 3, family: '', startedAt: '2026-12-19 08:00:00', by: 'Sarra', products: PRODUCTS.slice(0, 2).map((p) => ({ id: p.id, name: p.name, family: p.category, barcode: p.barcode || '', costCents: p.costCents, counted: null, expected: p.stock })) };
  it('a scan adds one, a name leads to its field, and closing asks what to do with the rest', async () => {
    const found = { 1: 0 };
    const posCountSet = vi.fn(async ({ productId, add, quantity }) => ({ ok: true, productId: String(productId), counted: add ? (found[productId] += add) : quantity, expected: productId === 1 ? 10 : 5 }));
    const posCountClose = vi.fn(async () => ({ ok: true, counted: 1, missing: 8, surplus: 0, valueCents: -3200 }));
    await open([], { api: { posCountCurrent: async () => COUNT, posCountSet, posCountClose }, entry: { pathname: '/inventory', state: { view: 'count' } } });
    const search = q('[aria-label="Scanner ou chercher"]');
    for (let n = 0; n < 2; n += 1) { await type(search, '611'); await enter(search); }
    expect(posCountSet.mock.calls.map(([line]) => line)).toEqual([{ productId: 1, add: 1 }, { productId: 1, add: 1 }]);
    expect(q('[data-testid="count-last"]').textContent).toBe('Café2');
    expect(q('[data-testid="count-row"]').textContent).toContain('−8');
    await type(search, 'lait');
    await enter(search);
    expect(document.activeElement.getAttribute('aria-label')).toBe('En rayon : Lait');
    await enter(document.activeElement);
    expect([document.activeElement, search.value]).toEqual([search, '']);
    await click(button('Terminer'));
    expect(q('[data-testid="count-end"]').textContent).toContain("1 produit n'a pas été compté");
    await click(button('Corriger seulement ce qui est compté'));
    expect(posCountClose).toHaveBeenCalledWith({ zeroMissing: false });
  });
  it('adds up missing, surplus and value', () => {
    expect(countSummary([{ counted: 8, expected: 10, costCents: 400 }, { counted: 6, expected: 5, costCents: 100 }, { counted: null, expected: 3, costCents: 50 }]))
      .toEqual({ counted: 2, left: 1, gaps: 2, missing: 2, surplus: 1, valueCents: -700 });
  });
});
