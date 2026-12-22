/**
 * The return window (pos-template/src/components/RefundDialog.jsx): finding the ticket,
 * choosing what comes back, what is sent to the main process, its refusals, the receipt and
 * the drawer. The amounts shown are the main process's own arithmetic (sales/refundSale.cjs).
 */
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RefundDialog from '../../pos-template/src/components/RefundDialog.jsx';
import { REFUND_REASONS, SALE_REFUNDED, refundCents } from '../../pos-template/src/lib/refund.js';
import { receiptLines } from '../../pos-template/src/lib/receiptPrint.js';

const require = createRequire(import.meta.url);
const main = require('../../pos-template/src/electron/sales/refundSale.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };

const SALE = {
  ok: true, saleId: 7, receiptNumber: 'R000007', time: '18/12/2026 10:00', cashier: 'Kim', method: 'card', totalCents: 3500, registerOpen: true, drawerCents: 500,
  lines: [
    { itemId: 11, name: 'Roman', quantity: 3, returned: 1, remaining: 2, paidCents: 2500, managesStock: true, restockByDefault: true },
    { itemId: 12, name: 'Sandwich', quantity: 1, returned: 0, remaining: 1, paidCents: 1000, managesStock: true, restockByDefault: false },
  ],
};
const RECEIPT = { saleId: 9, receiptNumber: 'A000009', refundOf: 'R000007', method: 'cash', totalCents: 833, grossCents: 833, discountCents: 0, taxCents: 0, lines: [{ name: 'Roman', quantity: 1, lineTotalCents: 833, vatRate: 0 }] };
const fakeApi = (overrides = {}) => ({
  posRefundSearch: vi.fn(async () => [
    { saleId: 7, receiptNumber: 'R000007', day: '', time: '10:00', content: '3 × Roman', totalCents: 3500, returned: 'part' },
    { saleId: 6, receiptNumber: 'R000006', day: '', time: '09:00', content: '1 × Cahier', totalCents: 200, returned: 'all' },
  ]),
  posRefundSale: vi.fn(async () => SALE),
  posRefund: vi.fn(async () => ({ ok: true, receipt: RECEIPT })),
  getAllSettings: vi.fn(async () => ({})),
  openCashDrawer: vi.fn(async () => ({ success: true })),
  ...overrides,
});

let root;
afterEach(() => { if (root) act(() => root.unmount()); root = null; document.body.innerHTML = ''; });
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text || b.getAttribute('aria-label') === text);
const click = async (element) => { await act(async () => { element.click(); }); await settle(); };
async function mount(api, props = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const print = vi.fn();
  const onClose = vi.fn();
  await act(async () => { root.render(<RefundDialog api={api} print={print} onClose={onClose} config={{ theme: { currency: 'TND' } }} {...props} />); });
  await settle();
  return { print, onClose };
}

describe('the return window', () => {
  it('speaks the same reasons and the same cents as the main process', () => {
    expect(REFUND_REASONS.map(({ id, label }) => [id, label])).toEqual(main.REASONS.map((id) => [id, main.REASON_LABELS[id]]));
    for (let sold = 1; sold <= 7; sold += 1) for (let returned = 0; returned < sold; returned += 1) for (let quantity = 1; quantity <= sold - returned; quantity += 1) {
      expect(refundCents({ paidCents: 1001, quantity: sold, returned }, quantity)).toBe(main.partOf(1001, sold, returned, quantity));
    }
  });

  it('lists the tickets; one already given back entirely cannot be chosen', async () => {
    await mount(fakeApi());
    const tickets = [...document.querySelectorAll('[data-testid="refund-ticket"]')];
    expect(tickets.map((t) => t.disabled)).toEqual([false, true]);
    expect(tickets[0].textContent).toContain('Rendu en partie');
  });

  it('asks for a quantity, then a reason, and sends exactly what was chosen', async () => {
    const api = fakeApi();
    const told = vi.fn();
    window.addEventListener(SALE_REFUNDED, told);
    await mount(api);
    await click(q('refund-ticket'));
    expect(q('refund-confirm').disabled).toBe(true);
    expect(q('refund-missing').textContent).toBe('Choisissez ce que le client rend.');
    await click(button('Un Roman de plus'));
    expect(q('refund-missing').textContent).toBe('Choisissez la raison du retour.');
    await click(button('Produit abîmé'));
    await click(button('Espèces'));
    expect(q('refund-missing')).toBeNull();
    expect(q('refund-short').textContent).toContain('5.00 DT');
    await click(q('refund-confirm'));
    expect(api.posRefund).toHaveBeenCalledWith({ saleId: 7, lines: [{ itemId: 11, quantity: 1, restock: true }], method: 'cash', reason: 'defective', note: '', expectedTotalCents: main.partOf(2500, 3, 1, 1) });
    expect(q('refund-given').textContent).toBe('8.33 DT');
    expect(told).toHaveBeenCalledTimes(1);
    window.removeEventListener(SALE_REFUNDED, told);
  });

  it('« Tout rendre » takes what is left and no more; a dish is not put back in stock', async () => {
    const api = fakeApi();
    await mount(api);
    await click(q('refund-ticket'));
    await click(q('refund-all'));
    expect([...document.querySelectorAll('[data-testid="refund-quantity"]')].map((e) => e.textContent)).toEqual(['2', '1']);
    expect(button('Un Roman de plus').disabled).toBe(true);
    await click(button('Erreur de caisse'));
    await click(q('refund-confirm'));
    expect(api.posRefund.mock.calls[0][0]).toEqual(expect.objectContaining({ method: 'card', lines: [{ itemId: 11, quantity: 2, restock: true }, { itemId: 12, quantity: 1, restock: false }] }));
  });

  it('opened from a ticket, goes straight to it', async () => {
    const api = fakeApi();
    await mount(api, { query: 'R000007' });
    expect(api.posRefundSale).toHaveBeenCalledWith(7);
    expect(q('refund-dialog').textContent).toContain('Ticket R000007');
  });

  it('a closed till and a refusal are said, and nothing is announced', async () => {
    const closed = fakeApi({ posRefundSale: vi.fn(async () => ({ ...SALE, registerOpen: false })) });
    await mount(closed);
    await click(q('refund-ticket'));
    await click(q('refund-all'));
    expect(q('refund-confirm').disabled).toBe(true);
    expect(q('refund-missing').textContent).toContain('Ouvrez la caisse');
    act(() => root.unmount());

    const refused = fakeApi({ posRefund: vi.fn(async () => ({ ok: false, code: 'already-returned', message: 'Retour refusé: il reste 0 à rendre' })) });
    await mount(refused);
    await click(q('refund-ticket'));
    await click(q('refund-all'));
    await click(button('Mauvais article'));
    await click(q('refund-confirm'));
    expect(q('refund-error').textContent).toContain('il reste 0');
    expect(q('refund-given')).toBeNull();
  });

  it('prints and opens the drawer only as the shop set it', async () => {
    const run = async (settings) => {
      const api = fakeApi({ getAllSettings: vi.fn(async () => settings) });
      const { print } = await mount(api, { query: 'R000007' });
      await click(q('refund-all'));
      await click(button('Erreur de caisse'));
      await click(button('Espèces'));
      await click(q('refund-confirm'));
      const result = [print.mock.calls.length, api.openCashDrawer.mock.calls.length];
      act(() => root.unmount());
      document.body.innerHTML = '';
      return result;
    };
    expect(await run({})).toEqual([0, 0]);
    expect(await run({ printReceipts: 'true', cashDrawerEnabled: 'true' })).toEqual([1, 1]);
  });

  it('the receipt says it is a return, and of which ticket', () => {
    const text = receiptLines(RECEIPT, {}, { currency: 'DT' }).map((line) => line.text);
    expect(text).toEqual(expect.arrayContaining(['RETOUR', 'du ticket R000007', 'TOTAL REMBOURSÉ', '8.33 DT', 'Remboursé en: Espèces']));
    expect(receiptLines({ ...RECEIPT, refundOf: undefined }, {}, {}).map((line) => line.text)).not.toContain('RETOUR');
  });
});
