/**
 * Data the per-business-type dashboards need (BI_DASHBOARDS_PLAN.md §4, 2026-12).
 *
 *  - who rang each sale up, on which shift and at which table (revenue per cashier / per table);
 *  - price and cost of each product, minimum stock (margin, stock value at cost, low stock);
 *  - the service of each appointment, and a beauty salon's appointments at all (the export
 *    and the server only knew the old name "salon");
 *  - the dashboard catalogue: one entry per business type the platform sells.
 */
const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');
const pipeline = require(path.join(BACKEND, 'services', 'etl-pipeline.js'));
const registry = require(path.join(BACKEND, 'services', 'bi-schema-registry.js'));
const { DATASET_RULES } = require(path.join(BACKEND, 'services', 'data-preparation-service.js'));
const { TEMPLATES, RETIRED_BUSINESS_TYPES, syncBiTemplates } = require(path.join(BACKEND, 'utils', 'biTemplateCatalog.js'));
const moduleCatalog = require(path.join(BACKEND, 'utils', 'moduleCatalog.js'));
const posRegistry = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'bi', 'BiDatasetRegistry.cjs'));

const datasets = {
  products: { rows: [{ product_id: 1, name: 'Café', price: 2.5, cost_price: 0.8, manage_stock: 1 }] },
  customers: { rows: [] },
  sales: { rows: [{ sale_id: 7, total: 5, status: 'completed', payment_method: 'cash', created_at: '2026-12-09 09:00:00', user_id: 3, cashier_name: 'amel', cashier_full_name: 'Amel B.', shift_id: 12, table_id: 4 }] },
  inventory: { rows: [{ product_id: 1, product_name: 'Café', stock: 3, min_stock: 10, price: 2.5, cost_price: 0.8 }] },
  appointments: { rows: [{ appointment_id: 1, appointment_date: '2026-12-09 10:00:00', customer_name: 'Amel', service_id: 2, service_name: 'Coupe', service_price: 25, status: 'completed' }] },
};
const metadata = { clientId: 'cmtenant', timezone: 'Africa/Tunis', exportTimestamp: '2026-12-09T18:00:00.000Z' };
const { dimensions, facts } = pipeline._buildWarehouse(datasets, metadata, 'up1');

describe('the data behind the dashboards', () => {
  it('a sale knows its cashier, shift and table', () => {
    expect(facts.FactSale[0]).toMatchObject({ userId: '3', cashierName: 'Amel B.', shiftId: '12', tableId: '4' });
  });

  it('a sale without them stays valid, with empty values', () => {
    const { facts: f } = pipeline._buildWarehouse(
      { ...datasets, sales: { rows: [{ sale_id: 8, total: 1, created_at: '2026-12-09 09:00:00', cashier_name: 'amel' }] } },
      metadata, 'up2');
    expect(f.FactSale[0]).toMatchObject({ userId: null, cashierName: 'amel', shiftId: null, tableId: null });
  });

  it('a product carries its price and cost; the stock count its minimum and cost', () => {
    expect(dimensions.DimProduct[0]).toMatchObject({ price: 2.5, costPrice: 0.8 });
    expect(facts.FactInventory[0]).toMatchObject({ stock: 3, minStock: 10, costPrice: 0.8 });
  });

  it('an appointment carries its service name and price', () => {
    expect(facts.FactAppointment[0]).toMatchObject({ serviceId: '2', serviceName: 'Coupe', servicePrice: 25 });
  });

  it('the cleaning rules type the new columns', () => {
    expect(DATASET_RULES.sales.text).toEqual(expect.arrayContaining(['cashier_name', 'cashier_full_name']));
    expect(DATASET_RULES.products.numeric).toContain('min_stock');
    expect(DATASET_RULES.appointments.numeric).toContain('service_price');
    expect(DATASET_RULES.appointments.text).toContain('service_name');
  });
});

describe('a beauty salon', () => {
  it('its POS exports appointments and services', () => {
    const exported = posRegistry.resolveExportDatasets('beauty', moduleCatalog.sectorPreset('beauty'));
    expect(exported).toEqual(expect.arrayContaining(['appointments', 'services']));
  });

  it('the server loads them', () => {
    expect(registry.isDatasetApplicable('appointments', 'beauty', [])).toBe(true);
    expect(registry.isDatasetApplicable('services', 'beauty', [])).toBe(true);
    expect(registry.isDatasetApplicable('appointments', 'restaurant', [])).toBe(false);
  });

  it('an old licence saying "salon" asks for the beauty dashboard', () => {
    expect(moduleCatalog.normalizeSectorId('salon')).toBe('beauty');
  });
});

describe('the dashboard catalogue', () => {
  it('has exactly one active entry per business type the platform sells', () => {
    expect(TEMPLATES.map((t) => t.businessType).sort()).toEqual(moduleCatalog.SECTORS.map((s) => s.id).sort());
    for (const t of RETIRED_BUSINESS_TYPES) expect(TEMPLATES.find((x) => x.businessType === t)).toBeUndefined();
  });

  it('promises nothing the POS does not record', () => {
    const text = JSON.stringify(TEMPLATES).toLowerCase();
    for (const word of ['ordonnance', 'laboratoire', 'lot de production', 'magasin', 'occupation', 'remplissage']) {
      expect(text).not.toContain(word);
    }
  });

  function fakePrisma(rows) {
    const table = new Map(rows.map((r) => [r.businessType, { ...r }]));
    return {
      table,
      biDashboardTemplate: {
        findUnique: async ({ where }) => table.get(where.businessType) || null,
        update: async ({ where, data }) => Object.assign(table.get(where.businessType), data),
        create: async ({ data }) => table.set(data.businessType, { ...data }),
        updateMany: async ({ where, data }) => {
          let count = 0;
          for (const r of table.values()) {
            if (where.businessType.in.includes(r.businessType) && r.active === where.active) { Object.assign(r, data); count += 1; }
          }
          return { count };
        },
      },
    };
  }

  it('the boot sync keeps a real dashboard id, adds missing types and hides retired ones', async () => {
    const prisma = fakePrisma([
      { businessType: 'restaurant', metabaseDashboardId: 42, name: 'old', active: true },
      { businessType: 'salon', metabaseDashboardId: 1006, name: 'Salon', active: true },
      { businessType: 'hotel', metabaseDashboardId: 1007, name: 'Hôtel', active: true },
    ]);
    const r = await syncBiTemplates(prisma);
    expect(r).toEqual({ created: TEMPLATES.length - 1, updated: 1, retired: 2 });
    expect(prisma.table.get('restaurant')).toMatchObject({ metabaseDashboardId: 42, name: 'Restaurant' });
    expect(prisma.table.get('beauty')).toMatchObject({ active: true });
    expect(prisma.table.get('salon').active).toBe(false);
    expect(prisma.table.get('hotel').active).toBe(false);
    expect(await syncBiTemplates(prisma)).toEqual({ created: 0, updated: TEMPLATES.length, retired: 0 });
  });
});
