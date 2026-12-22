/** Matériel → Imprimantes, and what a page does with a ticket that does not come out. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PrinterSettings from '../../pos-template/src/components/PrinterSettings.jsx';
import { printLines } from '../../pos-template/src/lib/receiptPrint.js';

let root;
const wait = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const byText = (text, tag = 'button') => [...document.querySelectorAll(tag)].find((node) => node.textContent.includes(text));
const click = async (node) => { await act(async () => { node.click(); }); await wait(); };

const kitchen = { id: 2, name: 'Cuisine', printer_type: 'kitchen', connection_type: 'network_ip', ip_address: '192.168.1.60', port: '9100', paper_width: 80, is_enabled: 1, status: 'unknown' };
function api(over = {}, modules = ['kitchen']) {
  const it = {
    getAppConfig: vi.fn(async () => ({ modules: modules.map((name) => ({ name, isEnabled: true })), theme: {} })),
    getPrinters: vi.fn(async () => [kitchen]),
    getDepartmentRoutes: vi.fn(async () => [{ department: 'Bar', printer_id: null, auto_print: 0, copies: 1, print_delay_ms: 0, group_orders: 0 }]),
    getAllSettings: vi.fn(async () => ({})), setSetting: vi.fn(async () => true),
    detectWindowsPrinters: vi.fn(async () => ({ printers: [{ deviceName: 'EPSON TM-T20', name: 'EPSON TM-T20' }, { deviceName: 'Microsoft Print to PDF', name: 'PDF', virtual: true }] })),
    scanNetworkPrinters: vi.fn(async () => ({ printers: [{ ip_address: '192.168.1.60', port: '9100' }] })),
    addPrinter: vi.fn(async () => ({ success: true, id: 3 })), testPrinterPrint: vi.fn(async () => ({ success: true, message: 'ok' })),
    ...over,
  };
  window.electronAPI = it;
  return it;
}
const mount = async (calls) => {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(<PrinterSettings api={calls} />); });
  await wait();
};
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; delete window.electronAPI; });

describe('the printers of the shop', () => {
  it('are found, and one is added in three touches', async () => {
    const calls = api();
    await mount(calls);
    await click(byText('Chercher les imprimantes'));
    const found = [...document.querySelectorAll('[data-testid="found-printer"]')];
    expect(found.map((node) => node.textContent)).toEqual(['192.168.1.60Déjà ajoutée', 'EPSON TM-T20', 'PDFPas une vraie imprimante']);
    await click(found[1]);
    await click(byText('Enregistrer'));
    expect(calls.addPrinter).toHaveBeenCalledWith(expect.objectContaining({ name: 'EPSON TM-T20', device_name: 'EPSON TM-T20', connection_type: 'windows', printer_type: 'receipt' }));
  });

  it('print a test page', async () => {
    const calls = api();
    await mount(calls);
    await click(byText('Imprimer une page de test'));
    expect(calls.testPrinterPrint).toHaveBeenCalledWith(2);
  });

  it('the kitchen part is there only with the kitchen module', async () => {
    await mount(api());
    expect(document.querySelector('[data-testid="kitchen-printing"]').textContent).toContain('Bar');
    act(() => root.unmount());
    const without = api({}, []);
    await mount(without);
    expect(document.querySelector('[data-testid="kitchen-printing"]')).toBeNull();
    expect(without.getDepartmentRoutes).not.toHaveBeenCalled();
  });

  it('automatic receipts are one switch', async () => {
    const calls = api();
    await mount(calls);
    await click(document.querySelector('[aria-label="Imprimer le ticket après chaque vente"]'));
    expect(calls.setSetting).toHaveBeenCalledWith('printReceipts', true);
  });
});

describe('a receipt', () => {
  const lines = [{ text: 'Bonjour', align: 'center' }];
  const frame = () => document.querySelector('iframe');

  it('on the shop\'s printer opens no window', async () => {
    expect(await printLines({ printReceiptLines: async () => ({ printed: true }) }, lines)).toBe(true);
    expect(frame()).toBeNull();
  });
  it('without a printer uses the Windows window', async () => {
    await printLines({ printReceiptLines: async () => ({ printed: false, reason: 'no-printer' }) }, lines);
    expect(frame()).not.toBeNull();
  });
  it('that did not come out says why', async () => {
    await expect(printLines({ printReceiptLines: async () => ({ printed: false, reason: 'failed', message: 'injoignable' }) }, lines)).rejects.toThrow('injoignable');
    expect(frame()).toBeNull();
  });
});
