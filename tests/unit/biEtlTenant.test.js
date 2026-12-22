/**
 * BI ETL tenant handling and atomicity (backend/services/etl-pipeline.js).
 *
 * TENANT_ISOLATION_REPORT.md §8: the wizard load took its tenant from the preview file's
 * DimClient row (which /correct could edit), reviewer overlays could set tenantId on
 * dimension rows, the warehouse writes were not in a transaction (a failure after the
 * delete left a client with a partial snapshot), and a missing upload owner became the
 * shared tenant "unknown".
 *
 * The warehouse and main databases are in-memory fakes. The fake warehouse models Prisma's
 * interactive transaction: writes inside `$transaction` go to a staging copy committed only
 * when the callback succeeds; any write on the base client (outside a transaction) is
 * recorded as a violation.
 */

const { describe, it, expect, beforeEach } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const PRISMA_CLIENT = require.resolve('@prisma/client', { paths: [path.join(BACKEND, 'services')] });
const WAREHOUSE_CLIENT = path.join(BACKEND, 'prisma-warehouse', 'client.js');
const ETL = path.join(BACKEND, 'services', 'etl-pipeline.js');

const A = 'cmtenantaaaa0000000000001';
const B = 'cmtenantbbbb0000000000002';

const MODELS = ['dimTime', 'dimClient', 'dimCustomer', 'dimProduct', 'dimSupplier', 'factSale', 'factInventory', 'factAppointment', 'factKitchenOrder', 'factSaleItem', 'factKitchenOrderItem', 'factShift', 'factZReport', 'factStockMovement', 'factCashEvent', 'factPurchase', 'factPurchaseItem', 'factSupplierPayment', 'factSalePromotion', 'factBatch', 'factProduction'];
const KEY = {
  dimTime: (r) => String(r.id),
  dimClient: (r) => r.tenantId,
  factSale: (r) => `${r.exportId}|${r.saleId}`,
  factInventory: (r) => `${r.exportId}|${r.rowIndex}`,
  factAppointment: (r) => `${r.exportId}|${r.rowIndex}`,
  factKitchenOrder: (r) => `${r.exportId}|${r.rowIndex}`,
  factSaleItem: (r) => `${r.exportId}|${r.saleItemId}`,
  factKitchenOrderItem: (r) => `${r.exportId}|${r.kitchenOrderItemId}`,
  factShift: (r) => `${r.exportId}|${r.shiftId}`,
  factZReport: (r) => `${r.exportId}|${r.zReportId}`,
  factStockMovement: (r) => `${r.exportId}|${r.movementId}`,
  factCashEvent: (r) => `${r.exportId}|${r.eventId}`,
  factPurchase: (r) => `${r.exportId}|${r.purchaseId}`,
  factPurchaseItem: (r) => `${r.exportId}|${r.purchaseItemId}`,
  factSupplierPayment: (r) => `${r.exportId}|${r.paymentId}`,
  factSalePromotion: (r) => `${r.exportId}|${r.salePromotionId}`,
  factBatch: (r) => `${r.exportId}|${r.batchId}`,
  factProduction: (r) => `${r.exportId}|${r.productionId}`,
};
const keyOf = (m, r) => (KEY[m] ? KEY[m](r) : r.id);

function fakeWarehouse({ failOn } = {}) {
  const store = Object.fromEntries(MODELS.map((m) => [m, new Map()]));
  const outside = [];
  const api = (st, inTx) => {
    const o = {};
    for (const m of MODELS) {
      const note = () => { if (!inTx) outside.push(m); };
      o[m] = {
        createMany: async ({ data, skipDuplicates }) => {
          note();
          if (failOn === m) throw new Error(`simulated failure inserting ${m}`);
          let count = 0;
          for (const r of data) {
            const k = keyOf(m, r);
            if (st[m].has(k)) { if (!skipDuplicates) throw new Error('P2002'); continue; }
            st[m].set(k, { ...r }); count += 1;
          }
          return { count };
        },
        deleteMany: async ({ where }) => {
          note();
          let count = 0;
          for (const [k, r] of st[m]) if (r.tenantId === where.tenantId) { st[m].delete(k); count += 1; }
          return { count };
        },
        upsert: async ({ where, update, create }) => {
          note();
          const k = where.tenantId;
          const prev = st[m].get(k);
          const row = prev ? { ...prev, ...update } : { id: `dc_${k}`, ...create };
          st[m].set(k, row);
          return { id: row.id };
        },
        findFirst: async () => null,
        create: async ({ data }) => { note(); st[m].set(keyOf(m, data), { ...data }); return data; },
        update: async () => { note(); return {}; },
      };
    }
    return o;
  };
  const base = api(store, false);
  base.$transaction = async (fn) => {
    const staging = Object.fromEntries(MODELS.map((m) => [m, new Map(store[m])]));
    const result = await fn(api(staging, true));
    for (const m of MODELS) store[m] = staging[m];
    return result;
  };
  base._store = store;
  base._outside = outside;
  base.rows = (m) => [...store[m].values()];
  return base;
}

function fakeMain(upload) {
  const main = {
    biUpload: { findUnique: async () => upload, update: async () => ({}) },
    biProcessingJob: { findFirst: async () => null, create: async () => ({ id: 'job1' }), update: async () => ({}) },
    biProcessingLog: { create: async () => ({}) },
    biAnalysisRequest: { create: async () => ({}) },
    $transaction: async (fn) => fn(main),
  };
  return main;
}

function loadEtl(main, wh) {
  let etl;
  jest.isolateModules(() => {
    jest.doMock(PRISMA_CLIENT, () => ({ PrismaClient: function PrismaClient() { return main; } }));
    jest.doMock(WAREHOUSE_CLIENT, () => wh);
    etl = require(ETL);
  });
  return etl;
}

/** A wizard preview, as /prepare writes it, whose DimClient row says tenant B. */
function preview({ dupSale = false, corrections } = {}) {
  const sales = [
    { sale_id: 's1', total: 10, payment_method: 'cash', created_at: '2026-06-01 09:00:00', customer_id: null },
    { sale_id: 's2', total: 20, payment_method: 'card', created_at: '2026-06-02 10:00:00', customer_id: null },
  ];
  if (dupSale) sales.push({ sale_id: 's2', total: 99, payment_method: 'card', created_at: '2026-06-02 10:00:00', customer_id: null });
  return {
    metadata: { clientId: B, businessType: 'restaurant' },
    cleanedDatasets: {
      sales: { header: ['sale_id', 'total', 'payment_method', 'created_at', 'customer_id'], rows: sales },
      products: { header: ['product_id', 'name', 'category'], rows: [{ product_id: 'p1', name: 'Latte', category: 'Boissons' }] },
    },
    warehouse: { dimensions: { DimClient: [{ tenantId: B, businessType: 'restaurant' }] }, facts: {} },
    changes: [],
    corrections: corrections || {},
  };
}

describe('ETL wizard load: tenant and transaction', () => {
  beforeEach(() => { jest.resetModules(); jest.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => jest.restoreAllMocks());

  it('takes the tenant from the upload record, not from the preview\'s (editable) DimClient row', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A, businessType: 'restaurant' }), wh);
    await etl.loadIntoWarehouse('u1', preview());
    const tenants = new Set(['factSale', 'dimProduct', 'dimClient'].flatMap((m) => wh.rows(m).map((r) => r.tenantId)));
    expect([...tenants]).toEqual([A]);
    expect(wh.rows('factSale')).toHaveLength(2);
  });

  it('writes the warehouse only inside one transaction', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    await etl.loadIntoWarehouse('u1', preview());
    expect(wh._outside).toEqual([]);
  });

  it('a failure part-way keeps the previous snapshot intact (all or nothing)', async () => {
    const wh = fakeWarehouse({ failOn: 'factSale' });
    wh._store.factSale.set('old|x', { tenantId: A, exportId: 'old', saleId: 'x', total: 5 });
    wh._store.dimProduct.set(`prod_${A}_old`, { id: `prod_${A}_old`, tenantId: A, name: 'Old' });
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    await expect(etl.loadIntoWarehouse('u1', preview())).rejects.toThrow(/simulated failure/);
    expect(wh.rows('factSale').map((r) => r.saleId)).toEqual(['x']);
    expect(wh.rows('dimProduct').map((r) => r.name)).toEqual(['Old']);
  });

  it('re-running the same upload replaces its rows, never duplicates them (facts and dimensions)', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    await etl.loadIntoWarehouse('u1', preview());
    const first = MODELS.map((m) => wh.rows(m).length);
    await etl.loadIntoWarehouse('u1', preview());
    expect(MODELS.map((m) => wh.rows(m).length)).toEqual(first);
  });

  it('a newer export replaces the tenant\'s older dimension rows (no stale customers/products)', async () => {
    const wh = fakeWarehouse();
    wh._store.dimProduct.set(`prod_${A}_gone`, { id: `prod_${A}_gone`, tenantId: A, name: 'Gone' });
    wh._store.dimProduct.set(`prod_${B}_keep`, { id: `prod_${B}_keep`, tenantId: B, name: 'B keeps' });
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    await etl.loadIntoWarehouse('u1', preview());
    expect(wh.rows('dimProduct').map((r) => r.name).sort()).toEqual(['B keeps', 'Latte']);
  });

  it('a reviewer overlay cannot change the tenant of a dimension row', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    await etl.loadIntoWarehouse('u1', preview({ corrections: { dimensions: { DimProduct: { 0: { tenantId: B, exportId: 'x', name: 'Renamed' } } } } }));
    expect(wh.rows('dimProduct')).toEqual([expect.objectContaining({ tenantId: A, exportId: 'u1', name: 'Renamed' })]);
  });

  it('an upload with no owning client is refused, nothing written (no "unknown" tenant)', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: null }), wh);
    await expect(etl.loadIntoWarehouse('u1', preview())).rejects.toThrow(/no owning client/);
    expect(MODELS.every((m) => wh.rows(m).length === 0)).toBe(true);
  });

  it('reports rows dropped as duplicates instead of losing them silently', async () => {
    const wh = fakeWarehouse();
    const etl = loadEtl(fakeMain({ id: 'u1', clientId: A }), wh);
    const result = await etl.loadIntoWarehouse('u1', preview({ dupSale: true }));
    expect(result.duplicateRows).toEqual({ factSale: 1 });
  });
});

describe('ETL ZIP limits', () => {
  const AdmZip = require(require.resolve('adm-zip', { paths: [BACKEND] }));
  let dir;
  beforeEach(() => { jest.resetModules(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpos-etl-zip-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.BI_MAX_UNZIPPED_BYTES; });

  it('refuses an export that expands beyond BI_MAX_UNZIPPED_BYTES', () => {
    process.env.BI_MAX_UNZIPPED_BYTES = String(1024 * 1024);
    const zip = new AdmZip();
    zip.addFile('sales.csv', Buffer.alloc(2 * 1024 * 1024, 'a'));
    const p = path.join(dir, 'big.zip');
    zip.writeZip(p);
    const etl = loadEtl(fakeMain({}), fakeWarehouse());
    expect(() => etl._checkZipLimits(p)).toThrow(/expands to more than/);
  });

  it('refuses an entry with a path that leaves the folder', () => {
    const zip = new AdmZip();
    zip.addFile('x.csv', Buffer.from('a'));
    zip.getEntries()[0].entryName = '../evil.csv';
    const p = path.join(dir, 'evil.zip');
    zip.writeZip(p);
    const etl = loadEtl(fakeMain({}), fakeWarehouse());
    expect(() => etl._checkZipLimits(p)).toThrow(/unsafe path/);
  });
});
