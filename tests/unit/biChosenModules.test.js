/**
 * Order types, sizes and supplier deliveries on the dashboards (2026-12): from the till's own
 * export to the warehouse rows, and a client's copy showing only the cards of the modules
 * their till has.
 */
const { describe, it, beforeAll, afterAll, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');
const etl = require(path.join(BACKEND, 'services', 'etl-pipeline.js'));
const registry = require(path.join(BACKEND, 'services', 'bi-schema-registry.js'));
const contract = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'bi', 'BiSchemaContract.cjs'));
const { DASHBOARDS } = require(path.join(BACKEND, 'bi-masters', 'dashboards.js'));
const { dashcardsForModules, modulesOfSql } = require(path.join(BACKEND, 'bi-masters', 'cardModules.js'));
const { layout } = require(path.join(BACKEND, 'services', 'bi-masters-sync.js'));
const { exportShop } = require('./helpers/shopExport');

const TENANT = 'cmtenantaaaa0000000000001';
let dir;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-shop-')); });
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

/** The export read, checked, cleaned and turned into warehouse rows, as the server does. */
async function load(options) {
  const { zip, metadata, warnings } = await exportShop(dir, { clientId: TENANT, ...options });
  const temp = await etl._extractZip(zip);
  try {
    const meta = etl._readMetadata(temp);
    const { datasets } = await etl._validateDatasets(temp, meta, true);
    const prepared = etl._prepareDatasets(datasets);
    const cleaned = etl._rowsToDatasets(prepared.preparedDatasets, datasets);
    return { metadata, warnings, datasets, errors: prepared.changes.filter((c) => c.severity === 'ERROR'), ...etl._buildWarehouse(cleaned, meta, 'up1', prepared.changes) };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
const sum = (rows, column) => Math.round(rows.reduce((total, row) => total + row[column], 0) * 100) / 100;

describe('from the till to the warehouse', () => {
  let shop;
  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    shop = await load();
  });

  it('both sides speak the same export version, and nothing is refused', () => {
    expect(contract.BI_SCHEMA_VERSION).toBe(registry.BI_SCHEMA_VERSION);
    expect(shop.errors).toEqual([]);
    expect(shop.warnings.filter((w) => /manquantes|inattendues|type/.test(w))).toEqual([]);
  });

  it('a sale knows whether it was eaten in, taken away or delivered; its return too', () => {
    const net = {};
    for (const sale of shop.facts.FactSale) net[sale.orderType] = (net[sale.orderType] || 0) + sale.total;
    expect(net).toEqual({ null: 35, takeaway: 39, delivery: 35 });
  });

  it('a line knows its item, size and colour; returned lines make the products net', () => {
    const lines = shop.facts.FactSaleItem;
    const units = {};
    for (const line of lines) {
      expect(line).toMatchObject({ itemName: 'T-shirt', color: 'Noir' });
      units[line.size] = (units[line.size] || 0) + line.quantity;
    }
    expect(units).toEqual({ M: 1, L: 1, S: 1 });
    expect(sum(lines, 'lineTotal')).toBe(sum(shop.facts.FactSale, 'total'));
  });

  it('a size taken off sale leaves the stock figures, not the past sales', () => {
    expect(shop.facts.FactInventory.map((row) => row.productName).sort()).toEqual(['Ceinture', 'T-shirt - L / Noir', 'T-shirt - M / Noir']);
  });

  it('deliveries come with their lines and payments; a cancelled one never happened', () => {
    expect(shop.facts.FactPurchase).toEqual([expect.objectContaining({ tenantId: TENANT, supplierName: 'Bondin', reference: 'F-88', total: 136 })]);
    expect(shop.facts.FactPurchase[0].dimTimeId).toBeGreaterThan(20260000);
    expect(shop.facts.FactPurchaseItem).toHaveLength(2);
    expect(shop.facts.FactPurchaseItem.find((row) => row.productName === 'Ceinture')).toMatchObject({ unitCost: 10, previousCost: 8, lineTotal: 100, supplierName: 'Bondin', dimProductId: `prod_${TENANT}_2` });
    expect(shop.facts.FactSupplierPayment).toEqual([expect.objectContaining({ supplierName: 'Bondin', amount: 50, method: 'transfer' })]);
  });

  it('no contact detail of a takeaway or delivery customer leaves the till', () => {
    const text = JSON.stringify(shop.datasets.sales);
    for (const secret of ['20000000', '21000000', 'Rue de Sfax', 'Sana']) expect(text).not.toContain(secret);
  });

  it('a till without the suppliers module exports nothing about suppliers', async () => {
    const { metadata, facts } = await load({ modules: ['pos-core', 'inventory'] });
    expect(JSON.stringify(metadata.datasets || metadata)).not.toMatch(/purchases|purchase_items|supplier_payments/);
    expect([facts.FactPurchase, facts.FactPurchaseItem, facts.FactSupplierPayment]).toEqual([[], [], []]);
  });

  it('promotions, batches and production arrive, each with its module', async () => {
    const more = async (admin, main) => {
      await main.db.runQuery("INSERT INTO products (id, name, price, cost_price, stock, unit, manage_stock) VALUES (50, 'Pain', 2, 0, 0, 'pièce', 1)");
      const flour = await admin('production:ingredient-save', { name: 'Farine', unit: 'kg', costCents: 200, stock: 10 });
      await admin('production:recipe-save', { productId: 50, mode: 'batch', made: 10, items: [{ productId: flour.id, quantity: 2.5 }] });
      await admin('production:make', { productId: 50, quantity: 10, number: 'P1', expiresOn: '2099-01-02' });
      const mistake = await admin('production:make', { productId: 50, quantity: 10 });
      await admin('production:cancel', mistake.id);
      await admin('pos:promotion-save', { name: 'Pain à moitié prix', kind: 'percent', value: 50, scope: 'product', targets: [50], active: true });
      await admin('pos:checkout', { lines: [{ productId: '50', quantity: 4 }], discount: null, method: 'card', expectedTotalCents: 400 });
    };
    const { errors, warnings, facts } = await load({ more });
    expect([errors, warnings.filter((w) => /manquantes|inattendues|type/.test(w))]).toEqual([[], []]);
    expect(facts.FactSalePromotion).toEqual([expect.objectContaining({ tenantId: TENANT, promotionName: 'Pain à moitié prix', amount: 4 })]);
    expect(facts.FactSaleItem.find((row) => row.productName === 'Pain')).toMatchObject({ quantity: 4, unitPrice: 2, lineTotal: 4 });
    expect(sum(facts.FactSaleItem, 'lineTotal')).toBe(sum(facts.FactSale, 'total'));
    expect(facts.FactBatch).toEqual([expect.objectContaining({ productName: 'Pain', batchNumber: 'P1', quantity: 6, unitCost: 0.5, expiresOn: new Date('2099-01-02T00:00:00.000Z'), dimProductId: `prod_${TENANT}_50` })]);
    expect(facts.FactProduction).toEqual([expect.objectContaining({ productName: 'Pain', quantity: 10, cost: 5 })]);
    expect(facts.FactProduction[0].dimTimeId).toBeGreaterThan(20260000);

    const without = await load({ more, modules: ['pos-core', 'inventory'] });
    expect([without.facts.FactSalePromotion, without.facts.FactBatch, without.facts.FactProduction]).toEqual([[], [], []]);
  });

  it('an export made before 2.3 still loads', () => {
    const old = { sales: { rows: [{ sale_id: 1, total: 5, created_at: '2026-12-09 09:00:00' }] }, products: { rows: [{ product_id: 1, name: 'Café' }] },
      sale_items: { rows: [{ sale_item_id: 1, sale_id: 1, product_id: 1, quantity: 1, line_total: 5, product_name: 'Café', sale_date: '2026-12-09 09:00:00' }] } };
    const { facts } = etl._buildWarehouse(old, { clientId: TENANT }, 'up0');
    expect(facts.FactSale[0].orderType).toBeNull();
    expect(facts.FactSaleItem[0]).toMatchObject({ itemName: 'Café', size: null, color: null });
    expect(facts.FactPurchase).toEqual([]);
  });
});

describe('a client sees the cards of the modules they chose', () => {
  let id = 0;
  /** A master as Metabase returns it once synced. */
  const master = (type) => layout(DASHBOARDS[type]).map((item) => ({
    id: ++id, row: item.row, col: item.col, size_x: item.width, size_y: item.height, title: item.heading || item.card.key,
    ...(item.heading
      ? { card: null, visualization_settings: { virtual_card: { display: 'heading' } } }
      : { card: { id, dataset_query: { type: 'native', native: { query: item.card.sql } } } }),
  }));
  const titles = (dashcards) => dashcards.map((dc) => dc.title);

  const everything = ['suppliers', 'variants', 'takeaway', 'kitchen', 'tables', 'loyalty', 'customer-management', 'appointments', 'promotions', 'serial-batch', 'production'];

  it('with every module, nothing moves', () => {
    const cards = master('restaurant');
    expect(dashcardsForModules(cards, everything)).toEqual({ dashcards: cards, dropped: [] });
  });

  it('a shop without suppliers sees nothing about them, its own sections stay', () => {
    const { dashcards } = dashcardsForModules(master('retail'), ['variants', 'customer-management', 'loyalty']);
    const shown = titles(dashcards);
    expect(shown).toEqual(expect.arrayContaining(['Tailles et couleurs', 'best_sizes', 'Stock', 'Clients']));
    for (const gone of ['Fournisseurs et achats', 'purchases_total', 'supplier_accounts', 'revenue_by_supplier', 'Sur place, à emporter, livraison', 'revenue_by_order_type']) expect(shown).not.toContain(gone);
  });

  it('a module added to a shop type that does not usually have it is shown', () => {
    expect(titles(dashcardsForModules(master('cafe'), ['suppliers']).dashcards)).toContain('Fournisseurs et achats');
  });

  it('what is left has no hole and no overlap, under its heading', () => {
    for (const type of Object.keys(DASHBOARDS)) {
      for (const modules of [[], ['suppliers'], ['kitchen'], ['tables', 'takeaway'], ['customer-management']]) {
        const { dashcards } = dashcardsForModules(master(type), modules);
        const filled = new Set();
        let bottom = 0;
        for (const dc of dashcards) {
          expect(dc.col + dc.size_x).toBeLessThanOrEqual(24);
          bottom = Math.max(bottom, dc.row + dc.size_y);
          for (let r = dc.row; r < dc.row + dc.size_y; r++) for (let c = dc.col; c < dc.col + dc.size_x; c++) {
            expect(filled.has(`${r}:${c}`)).toBe(false);
            filled.add(`${r}:${c}`);
          }
        }
        const rows = new Set([...filled].map((cell) => Number(cell.split(':')[0])));
        expect(rows.size).toBe(bottom); // no empty line across the page
        dashcards.forEach((dc, i) => { if (!dc.card) expect(dashcards[i + 1].card).toBeTruthy(); });
      }
    }
  });

  it('the sales, products and cash cards need no module', () => {
    for (const key of ['revenue', 'top_products_quantity', 'payment_methods', 'shifts', 'low_stock', 'gross_margin']) {
      const card = Object.values(DASHBOARDS).flatMap((d) => d.sections).flatMap((s) => s.cards).find((c) => c.key === key);
      expect(modulesOfSql(card.sql)).toEqual([]);
    }
  });
});
