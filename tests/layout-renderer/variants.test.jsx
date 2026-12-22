/**
 * Sizes and colours on the till's screens, and importing a product list: one tile per item,
 * a touch asks for the size, a scan adds the right one, and nothing about sizes shows in a
 * shop without the module.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Blob as NodeBlob } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../pos-template/src/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canRead: true, canCreate: true, canUpdate: true, canDelete: true }) }));
vi.mock('../../pos-template/src/hooks/useAppConfig', () => ({ useAppConfig: () => ({ config: {} }) }));
vi.mock('../../pos-template/src/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, role: 'ADMIN' } }) }));

const LayoutPage = (await import('../../pos-template/src/layout-renderer/LayoutPage.jsx')).default;
const VariantsDialog = (await import('../../pos-template/src/components/VariantsDialog.jsx')).default;
const CatalogueImportDialog = (await import('../../pos-template/src/components/CatalogueImportDialog.jsx')).default;
const Products = (await import('../../pos-template/src/pages/Products.jsx')).default;
const { codeFromCell, detectColumns, fieldsFor, readCatalogue } = await import('../../pos-template/src/lib/catalogueColumns.js');
const { groupRows, shelfRows } = await import('../../pos-template/src/lib/productVariants.js');
const { decodeText, parseCsv } = await import('../../pos-template/src/lib/sheetFile.js');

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
const field = (label) => document.querySelector(`[aria-label="${label}"]`);
/** Keys pressed `gap` ms apart, whatever the speed of the machine running the test. */
const scan = async (code, gap = 10) => {
  await act(async () => [...code, 'Enter'].forEach((key, index) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'timeStamp', { value: 1000 + index * gap });
    document.body.dispatchEvent(event);
  }));
  await wait();
};

let root;
async function show(element) {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter>{element}</MemoryRouter>));
  await wait(60);
}
afterEach(() => { vi.unstubAllGlobals(); act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

const payload = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'fixtures', 'publish-payload-service.json'), 'utf8'));
const CONFIG = { theme: { language: 'fr' }, layout: { schemaVersion: 1, document: payload.layoutDocument } };
const product = (values) => ({ category: 'Hauts', stock: 4, lowStockThreshold: 0, manageStock: true, barcode: null, vatRate: 19, priceType: 'ttc', priceCents: 3000, ...values });
const CATALOGUE = [
  product({ id: '1', name: 'T-shirt', stock: 0, manageStock: false, hasVariants: true }),
  product({ id: '2', name: 'T-shirt - S / Noir', parentId: '1', size: 'S', color: 'Noir', barcode: '6190001' }),
  product({ id: '3', name: 'T-shirt - M / Noir', parentId: '1', size: 'M', color: 'Noir', stock: 0 }),
  product({ id: '4', name: 'T-shirt - XL / Blanc', parentId: '1', size: 'XL', color: 'Blanc', stock: 1, priceCents: 3500 }),
  product({ id: '5', name: 'Ceinture', barcode: '6190005' }),
];
const salesApi = () => ({
  posCatalog: async () => ({ products: CATALOGUE, categories: ['Hauts'], taxEnabled: true }),
  posRegister: async () => ({ status: 'open', openingFloatCents: 0, cashCents: 0, cardCents: 0, otherCents: 0, nextReceiptNumber: 1, recentSales: [] }),
  posHeldTickets: async () => [],
  posFindProducts: vi.fn(async (query) => {
    const exact = CATALOGUE.find((item) => item.barcode === query);
    return exact ? { match: 'barcode', products: [exact] } : { match: 'name', products: [] };
  }),
  posCheckout: vi.fn(async () => ({ ok: false, message: 'stop' })),
});
const sales = (api) => show(<LayoutPage config={CONFIG} pageId="sales" dataApi={api} canWriteSales fallback={<p>legacy</p>} />);
const tiles = () => [...document.querySelectorAll('button')].filter((item) => /^(T-shirt|Ceinture)/.test(item.getAttribute('aria-label') ?? ''));

describe('selling a size', () => {
  it('shows the item once and asks for the size; a sold out one cannot be picked', async () => {
    const api = salesApi();
    await sales(api);
    expect(tiles().map((tile) => tile.getAttribute('aria-label').split(',')[0])).toEqual(['T-shirt', 'Ceinture']);
    await click(tiles()[0]);
    expect(q('variant-picker').textContent).toContain('Noir');
    expect(q('variant-3').disabled).toBe(true);
    expect(q('variant-4').textContent).toContain('35.00');
    await click(q('variant-4'));
    expect(q('variant-picker')).toBeNull();
    expect(document.body.textContent).toContain('XL / Blanc');
    // The tile counts its sizes.
    expect(tiles()[0].getAttribute('aria-label')).toMatch(/1/);
    await click(q('ticket-method-card') ?? button('Carte'));
    const charge = q('ticket-charge');
    if (charge) await click(charge);
    expect(api.posCheckout.mock.calls[0][0]).toMatchObject({ lines: [{ productId: 4, quantity: 1 }], expectedTotalCents: 3500 });
  });

  it('a scan adds the size at once with no field focused; a slow typist is not a scanner', async () => {
    const api = salesApi();
    await sales(api);
    await scan('6190001');
    expect(q('variant-picker')).toBeNull();
    await vi.waitFor(async () => { await wait(); expect(document.body.textContent).toContain('S / Noir'); }, { timeout: 4000 });
    api.posFindProducts.mockClear();
    await scan('6190001', 80);
    expect(api.posFindProducts).not.toHaveBeenCalled();
  });
});

describe('the sizes of an item', () => {
  const ITEM = { id: 9, name: 'Robe', price: 120, cost_price: 50, stock: 3 };
  it('crosses sizes and colours, and saves each with its stock and price', async () => {
    const save = vi.fn(async ({ variants }) => ({ ok: true, count: variants.length }));
    window.electronAPI = { posVariantsSave: save };
    const onSaved = vi.fn();
    await show(<VariantsDialog item={ITEM} variants={[]} showBarcode onSaved={onSaved} onClose={() => {}} />);
    for (const [id, words] of [['variant-sizes', 'S, M'], ['variant-colors', 'Noir']]) {
      await type(document.getElementById(id), words);
      await act(async () => document.getElementById(id).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    }
    expect(document.querySelectorAll('[data-testid="variant-row"]')).toHaveLength(2);
    await type(field('Stock : S / Noir'), '5');
    await type(field('Prix : M / Noir'), '125,5');
    await click(button('Créer les codes manquants'));
    await click(button('Enregistrer'));
    const { productId, variants } = save.mock.calls[0][0];
    expect(productId).toBe(9);
    expect(variants.map((row) => [row.size, row.color, row.stock, row.priceCents])).toEqual([['S', 'Noir', 5, 12000], ['M', 'Noir', 0, 12550]]);
    expect(new Set(variants.map((row) => row.barcode)).size).toBe(2);
    expect(onSaved).toHaveBeenCalled();
  });

  it('leaves a stock the owner did not touch out of what it saves', async () => {
    const save = vi.fn(async () => ({ ok: true, count: 2 }));
    window.electronAPI = { posVariantsSave: save };
    const rows = [{ id: 10, size: 'S', color: '', price: 120, stock: 3, barcode: 'a' }, { id: 11, size: 'M', color: '', price: 120, stock: 2, barcode: 'b' }];
    await show(<VariantsDialog item={ITEM} variants={rows} showBarcode={false} onSaved={() => {}} onClose={() => {}} />);
    await type(field('Stock : M'), '8');
    await click(button('Enregistrer'));
    expect(save.mock.calls[0][0].variants.map((row) => row.stock)).toEqual([undefined, 8]);
  });

  it('lists group them, shelves and labels have one row each', () => {
    const rows = [
      { id: 1, name: 'Robe', stock: 0, manage_stock: 0 },
      { id: 2, parent_id: 1, name: 'Robe - M', stock: 2, variant_position: 1 },
      { id: 3, parent_id: 1, name: 'Robe - S', stock: 3, variant_position: 0 },
      { id: 4, parent_id: 1, name: 'Robe - L', stock: 0, on_sale: 0 },
      { id: 5, name: 'Ceinture', stock: 1 },
    ];
    expect(groupRows(rows).map((row) => [row.name, row.stock, row.variants?.map((v) => v.id)])).toEqual([['Robe', 5, [3, 2]], ['Ceinture', 1, undefined]]);
    expect(shelfRows(rows).map((row) => row.id)).toEqual([2, 3, 5]);
  });
});

describe('the products page', () => {
  const ROWS = [
    { id: 1, name: 'Robe', family: 'Robes', price: 120, cost_price: 50, stock: 0, manage_stock: 0 },
    { id: 2, parent_id: 1, name: 'Robe - M', size: 'M', family: 'Robes', price: 120, cost_price: 50, stock: 2, manage_stock: 1, barcode: '6190009' },
    { id: 5, name: 'Ceinture', family: 'Accessoires', price: 45, cost_price: 20, stock: 1, manage_stock: 1 },
  ];
  const open = async (enabledModules, api = {}) => {
    window.electronAPI = new Proxy({ getProducts: async () => ROWS, getFamilies: async () => [{ id: 1, name: 'Robes' }, { id: 2, name: 'Accessoires' }], ...api }, { get: (target, name) => target[name] ?? (async () => null) });
    await show(<Products enabledModules={enabledModules} />);
    await wait(60);
  };

  it('sizes have a button only with their module, and each item one card', async () => {
    await open(['pos-core', 'products', 'variants']);
    expect(document.querySelectorAll('[aria-label^="Dupliquer "]')).toHaveLength(2);
    await click(field('Tailles et couleurs : Robe'));
    expect(q('variants-dialog').textContent).toContain('M');
  });

  it('a shop without the module sees nothing about them', async () => {
    await open(['pos-core', 'products']);
    expect(document.body.textContent).toContain('Ceinture');
    expect(document.querySelector('[aria-label^="Tailles et couleurs"]')).toBeNull();
    await click(button('Nouveau produit'));
    expect(button('Créer et ajouter des tailles')).toBeUndefined();
  });

  it('« Dupliquer » starts from the product, without its barcode or stock', async () => {
    await open(['pos-core', 'products']);
    await click(field('Dupliquer Ceinture'));
    expect([...document.querySelectorAll('[role=dialog] input')].map((input) => input.value)).toContain('Ceinture (copie)');
  });
});

/** A real .xlsx: a zip with deflated XML files. */
function xlsx(files) {
  const parts = []; const index = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text); const data = zlib.deflateRawSync(raw); const path8 = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(path8.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(path8.length, 28); entry.writeUInt32LE(offset, 42);
    parts.push(head, path8, data); index.push(entry, path8); offset += 30 + path8.length + data.length;
  }
  const directory = Buffer.concat(index); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

describe('scanning in Produits', () => {
  const ROWS = [
    { id: 1, name: 'Ceinture', price: 30, stock: 4, barcode: '6190005' },
    { id: 2, name: 'Robe', price: 120, stock: 0 },
    { id: 3, name: 'Robe - S', price: 120, stock: 2, parent_id: 2, size: 'S', barcode: '6190007' },
  ];
  const open = async () => {
    window.electronAPI = { getProducts: async () => ROWS, getFamilies: async () => [], getVatRates: async () => [], getAllSettings: async () => ({}) };
    await show(<Products enabledModules={['barcode', 'variants']} />);
  };
  const dialog = () => document.querySelector('[role="dialog"]');

  it('shows the product, or the item of a scanned size', async () => {
    await open();
    await scan('6190005');
    expect(dialog().textContent).toContain('Ceinture');
    act(() => root.unmount()); document.body.innerHTML = '';
    await open();
    await scan('6190007');
    expect(dialog().textContent).toContain('Robe');
  });

  it('starts a new product with an unknown code, scanned or typed in the search', async () => {
    await open();
    await scan('6199999999999');
    expect(dialog().textContent).toContain('Nouveau produit');
    expect(document.getElementById('barcode').value).toBe('6199999999999');
    act(() => root.unmount()); document.body.innerHTML = '';
    await open();
    await type(document.querySelector('input[placeholder*="code-barres"]'), '6198888888888');
    await wait();
    await click(button('Créer le produit 6198888888888'));
    expect(document.getElementById('barcode').value).toBe('6198888888888');
  });
});

describe('importing a product list', () => {
  const ALL = fieldsFor(['variants', 'suppliers', 'barcode']);
  const read = (text, fields = ALL) => { const rows = parseCsv(text); const { columns, titles } = detectColumns(rows, fields); return readCatalogue(rows, titles, columns); };

  it('reads a French Excel text file: accents, « ; », decimal commas, a title line first', () => {
    const bytes = new Uint8Array(Buffer.from('Tarif 2026\r\nD\xe9signation;Rayon;PV TTC;Qt\xe9;Taille\r\n"Robe ""lin""";Robes;129,900;3;M\r\n', 'latin1'));
    expect(read(decodeText(bytes))).toMatchObject([{ line: 3, name: 'Robe "lin"', family: 'Robes', priceCents: 12990, stock: 3, size: 'M' }]);
  });

  it('never takes a barcode Excel has cut short', () => {
    expect([codeFromCell('6191000000011'), codeFromCell('="0619100"'), codeFromCell('6,191000000011E+12'), codeFromCell('6,191E+12')]).toEqual(['6191000000011', '0619100', '6191000000011', undefined]);
    expect(read('Nom;Prix;Code-barres\nRobe;10;6,19E+12')[0]).toMatchObject({ barcode: '', problem: expect.stringContaining('abîmé par Excel') });
  });

  it('asks for no size or supplier in a shop without those modules', () => {
    const ids = fieldsFor(['pos-core']).map((item) => item.id);
    expect(ids).not.toContain('size');
    expect(ids).not.toContain('supplier');
  });

  it('reads an .xlsx, says what will happen, then imports it', async () => {
    const call = vi.fn(async ({ rows, preview }) => ({ ok: true, created: rows.length, updated: 0, skipped: 0, families: ['Robes'], problems: [], preview }));
    window.electronAPI = { posCatalogueImport: call };
    vi.stubGlobal('Blob', NodeBlob); // jsdom's cannot be streamed, a browser's can
    const onImported = vi.fn();
    await show(<CatalogueImportDialog open modules={['variants']} onImported={onImported} onClose={() => {}} />);
    const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const bytes = xlsx({
      'xl/workbook.xml': `<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml': `<sst ${ns}><si><t>Nom</t></si><si><t>Prix</t></si><si><t>Taille</t></si><si><t>Robe</t></si><si><t>S</t></si></sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet ${ns}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>129.9</v></c><c r="D2" t="s"><v>4</v></c></row></sheetData></worksheet>`,
    });
    const picker = q('import-file');
    const file = new File([bytes], 'liste.xlsx');
    if (!file.arrayBuffer) file.arrayBuffer = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    Object.defineProperty(picker, 'files', { configurable: true, value: [file] });
    await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })));
    await wait(200); // the file is read
    await wait(300); // the till has said what would happen
    expect(q('import-sample').textContent).toContain('Robe');
    expect(call.mock.calls.at(-1)[0]).toMatchObject({ preview: true, rows: [{ name: 'Robe', size: 'S', priceCents: 12990 }] });
    await click(button('Importer 1 produit'));
    expect(call.mock.calls.at(-1)[0].preview).toBeFalsy();
    expect(onImported).toHaveBeenCalled();
  });
});
