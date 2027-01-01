/** Paramètres → Tickets: every option changes the printed lines, and changes are saved by themselves. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReceiptDesigner from '../../pos-template/src/pages/ReceiptDesigner.jsx';
import { QR_KINDS, STYLE_CHOICES, TICKET_MODELS, normalizeReceiptConfig, qrContent } from '../../pos-template/src/lib/receiptConfig.js';
import { printSaleReceipt, receiptLines } from '../../pos-template/src/lib/receiptPrint.js';
import { barcodePicture, qrGrid, qrPicture } from '../../pos-template/src/lib/ticketCodes.js';

vi.mock('../../pos-template/src/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canUpdate: true, readOnly: false }) }));

const RECEIPT = {
  receiptNumber: 'R000007', createdAt: '2026-12-14 09:30:00', cashier: 'Kim', method: 'cash', customer: 'Salma', itemCount: 3,
  lines: [{ name: 'Café', quantity: 2, unitPriceCents: 250, lineTotalCents: 500, vatRate: 19, detail: 'Sans sucre' }, { name: 'Thé', quantity: 1, unitPriceCents: 214, lineTotalCents: 214, vatRate: 7 }],
  grossCents: 714, discountCents: 71, taxCents: 85, totalCents: 643, receivedCents: 1000, changeCents: 357,
};
const shop = { businessName: 'Café du Lac', address: '12 rue du Lac', phone: '71 000 000', email: 'a@b.example', website: 'https://lac.example/', taxId: '123', logoUrl: '' };
const logo = { width: 8, height: 1, bits: 'gA==' };
const print = (config, receipt = RECEIPT) => receiptLines(receipt, config, { currency: 'DT', currencyPosition: 'after', tableNumber: 4, shop, logo });
const textOf = (lines) => lines.map((line) => line.text.replace(/\s+/g, ' ').trim()).join('\n');

describe('the ticket\'s settings', () => {
  it('each switch and each text changes what is printed', () => {
    const base = normalizeReceiptConfig({});
    const before = JSON.stringify(print(base));
    const filled = { ...base, footer: { ...base.footer, instagram: '@lac', facebook: 'lac', tiktok: 'lac', whatsapp: '+216 20 000 000', wifiName: 'Lac', wifiPassword: 'x', returnPolicyText: 'Sous 7 jours', qrText: 'https://avis.example' } };
    expect(JSON.stringify(print(filled))).toBe(before); // texts alone show nothing
    for (const section of ['header', 'content', 'footer']) for (const [key, value] of Object.entries(filled[section])) {
      if (typeof value !== 'boolean') continue;
      if (section === 'content' && key === 'showUnitPrice') continue; // below, with every way of listing
      expect(JSON.stringify(print({ ...filled, [section]: { ...filled[section], [key]: !value } })), key).not.toBe(before);
    }
    for (const items of STYLE_CHOICES.items) {
      const config = { ...base, style: { ...base.style, items } };
      expect(JSON.stringify(print({ ...config, content: { ...config.content, showUnitPrice: true } })), items).not.toBe(JSON.stringify(print(config)));
    }
    for (const key of ['rule', 'align', 'title', 'infos', 'items', 'total']) for (const value of STYLE_CHOICES[key].slice(1)) {
      expect(JSON.stringify(print({ ...base, style: { ...base.style, [key]: value } })), `${key} ${value}`).not.toBe(before);
    }
    const reversed = print({ ...base, layout: { sections: [...base.layout.sections].reverse() } });
    expect([reversed[0].part, reversed.at(-1).part]).toEqual(['footer', 'header']);
  });

  it('every model says the same things, each with its own look', () => {
    expect(new Set(TICKET_MODELS.map(({ style }) => JSON.stringify(style))).size).toBe(TICKET_MODELS.length);
    for (const { id, style } of TICKET_MODELS) {
      const text = textOf(print({ version: 2, style })).toUpperCase();
      for (const word of ['CAFÉ DU LAC', '71 000 000', 'R000007', 'KIM', 'SALMA', 'CAFÉ', 'SANS SUCRE', '5.00', 'TOTAL', '6.43 DT', '3.57 DT', 'MERCI']) expect(text, `${id} ${word}`).toContain(word);
    }
  });

  it('empty fields take the shop\'s details; what is written on the ticket wins', () => {
    expect(textOf(print({}))).toMatch(/CAFÉ DU LAC\n12 rue du Lac\nTél: 71 000 000\nMF : 123/);
    const text = textOf(print({ version: 2, header: { businessName: 'Le Lac', address: 'Port\nLa Goulette' } }));
    expect(text).toMatch(/LE LAC\nPort\nLa Goulette\nTél/);
  });

  it('reads what the older designer saved, and anything broken', () => {
    const old = { paperWidth: 58, header: { showBusinessName: true, businessName: 'Ancien', showPhone: false, logoWidth: 120 }, content: { showCashier: false, fontSize: 'small', lineSpacing: 'compact', columns: { showUnitPrice: true } },
      footer: { customMessages: [{ enabled: false, text: 'Non' }, { enabled: true, text: 'À bientôt !', align: 'left' }], showBarcode: true, barcodeType: 'qr' }, layout: { sections: ['header'], separatorStyle: 'solid' }, advanced: { printCopies: 2 } };
    const config = normalizeReceiptConfig(old);
    expect(config).toMatchObject({ version: 2, paperWidth: 58, model: '', print: { copies: 2 }, style: { size: 'small', spacing: 'compact', rule: 'line' }, header: { businessName: 'Ancien', logoSize: 'small' }, content: { showUnitPrice: true }, footer: { showQr: true, qrKind: 'ticket', showBarcode: false } });
    const text = textOf(print(old));
    expect(text).toContain('À bientôt !');
    expect(text).not.toMatch(/Non|Kim|Tél/);
    for (const broken of [null, [], 'x', { header: 3 }, { version: 2, style: { font: 'constructor' }, footer: { customMessages: [null, 4] }, layout: { sections: ['footer', 'footer'] }, print: { copies: 'a' } }]) {
      expect(() => print(broken)).not.toThrow();
      expect(normalizeReceiptConfig(broken).style.font).toBe('printer');
    }
    expect(normalizeReceiptConfig(config)).toEqual(config);
  });
});

describe('the codes', () => {
  it('a QR code has its corners, and refuses what does not fit', () => {
    for (const length of [1, 14, 15, 60, 107, 122, 152, 180, 213]) {
      const grid = qrGrid('a'.repeat(length));
      expect((grid.length - 17) % 4).toBe(0);
      expect(grid[0].slice(0, 8)).toEqual([true, true, true, true, true, true, true, false]);
    }
    expect(qrGrid('a'.repeat(214))).toBeNull();
    expect(qrPicture('a'.repeat(213), 270).width).toBeLessThanOrEqual(384);
  });

  it('the barcode is a Code 39 of the ticket\'s number', () => {
    const { width, bits } = barcodePicture('R000007', 1);
    const dots = [...atob(bits)].flatMap((char) => [...char.charCodeAt(0).toString(2).padStart(8, '0')]).slice(0, width).join('');
    const runs = dots.match(/1+|0+/g).map((run) => (run.length > 3 ? '1' : '0')).join('');
    const signs = { '010010100': '*', '100000110': 'R', '000110100': '0', '000100101': '7' };
    expect(Array.from({ length: 9 }, (_, i) => signs[runs.slice(i * 10, i * 10 + 9)]).join('')).toBe('*R000007*');
    expect(barcodePicture('#12')).toBeNull();
  });

  it('opens what the owner chose, and nothing when it is not written', () => {
    const say = (qrKind, footer = {}) => qrContent(normalizeReceiptConfig({ version: 2, footer: { qrKind, ...footer } }), { shop, receiptNumber: 'R1' });
    expect(QR_KINDS.map((kind) => say(kind))).toEqual(['https://lac.example/', '', '', '', '', '', 'R1', '']);
    expect(say('instagram', { instagram: '@lac' })).toBe('https://instagram.com/lac');
    expect(say('whatsapp', { whatsapp: '+216 20 111 222' })).toBe('https://wa.me/21620111222');
    expect(say('wifi', { wifiName: 'Lac;1', wifiPassword: 'a:b' })).toBe('WIFI:T:WPA;S:Lac\\;1;P:a\\:b;;');
  });
});

describe('the page', () => {
  let root;
  const wait = async (ms = 0) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); };
  const paper = () => document.querySelector('aside [data-testid="ticket-paper"]').shadowRoot.querySelector('.ticket').textContent;
  const click = async (node) => { await act(async () => { node.click(); }); await wait(); };
  const button = (text) => [...document.querySelectorAll('button')].find((node) => node.textContent.includes(text));
  const open = async (over = {}) => {
    window.electronAPI = {
      getAppConfig: async () => ({ modules: [], theme: { businessName: 'Café du Lac' } }), getAllSettings: async () => ({ businessPhone: '71 000 000' }),
      getReceiptConfig: async () => null, saveReceiptConfig: vi.fn(async () => ({ success: true })), getPrinters: async () => [{ id: 3, name: 'Comptoir', printer_type: 'receipt', is_enabled: 1, paper_width: 80 }],
      updatePrinter: vi.fn(async () => ({ success: true })), printReceiptLines: vi.fn(async () => ({ printed: true })), ...over,
    };
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root'));
    await act(async () => { root.render(<MemoryRouter><ReceiptDesigner /></MemoryRouter>); });
    await wait(30);
    return window.electronAPI;
  };
  beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; delete window.electronAPI; });

  it('shows the paper, saves a change, takes it back, prints what is shown', async () => {
    const api = await open();
    expect(paper()).toContain('CAFÉ DU LAC');
    expect(paper()).toContain('71 000 000');
    await click(button('Élégant'));
    expect(paper()).toContain('Café du Lac');
    await wait(600);
    expect(JSON.parse(api.saveReceiptConfig.mock.lastCall[0])).toMatchObject({ version: 2, model: 'elegant', style: { font: 'elegant' } });
    await click(button('Imprimer un essai'));
    const [lines, options] = api.printReceiptLines.mock.lastCall;
    expect(textOf(lines)).toContain('Café du Lac');
    expect(options).toEqual({ style: TICKET_MODELS.find(({ id }) => id === 'elegant').style, copies: 1 });
    await click(button('Annuler'));
    expect(paper()).toContain('CAFÉ DU LAC');
  });

  it('leaving at once keeps the change; the paper is the printer\'s', async () => {
    const api = await open();
    await click(button('Ordre et impression'));
    await click(button('58 mm'));
    expect(api.updatePrinter).toHaveBeenCalledWith(3, { paper_width: 58 });
    act(() => root.unmount()); root = null;
    expect(JSON.parse(api.saveReceiptConfig.mock.lastCall[0]).paperWidth).toBe(58);
  });

  it('a sale prints with the saved look and number of tickets', async () => {
    const api = await open({ getReceiptConfig: async () => JSON.stringify({ version: 2, style: { font: 'modern' }, print: { copies: 2 } }) });
    await printSaleReceipt(api, RECEIPT, { currency: 'DT' });
    expect(api.printReceiptLines.mock.lastCall[1]).toMatchObject({ copies: 2, style: { font: 'modern' } });
    expect(textOf(api.printReceiptLines.mock.lastCall[0])).toContain('Tél: 71 000 000');
  });
});
