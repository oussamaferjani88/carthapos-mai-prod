/**
 * Cash desk, stock and customer privacy in the BI load (2026-12).
 *
 *  #9  shifts, Z reports, stock movements and cash-drawer events were exported by the POS
 *      but never loaded: no cashier or cash-reconciliation analysis was possible.
 *  #10 the stock had no date, so no stock over time: each stock change is now a fact
 *      (stock before / after), and the counted stock carries the export's local day.
 *  #11 customers' email, phone and address went to the warehouse (and Metabase): they now
 *      never leave the POS, and the server never loads them from an older export.
 */
const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');
const pipeline = require(path.join(BACKEND, 'services', 'etl-pipeline.js'));
const registry = require(path.join(BACKEND, 'services', 'bi-schema-registry.js'));
const { DATASET_RULES } = require(path.join(BACKEND, 'services', 'data-preparation-service.js'));
const { FACTS } = require(path.join(BACKEND, 'services', 'bi-model-registry.js'));
const mapper = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'bi', 'BiDataMapper.cjs'));
const posRegistry = require(path.join(ROOT, 'pos-template', 'src', 'electron', 'bi', 'BiDatasetRegistry.cjs'));

const NEW = ['shifts', 'z_reports', 'stock_movements', 'cash_drawer_events'];

const datasets = {
  products: { rows: [{ product_id: 1, name: 'Café' }] },
  customers: { rows: [{ customer_id: 1, name: 'Amel', email: 'amel@example.com', phone: '+216 20 000 000', address: 'Tunis' }] },
  inventory: { rows: [{ product_id: 1, product_name: 'Café', stock: 178 }] },
  appointments: { rows: [{ appointment_id: 1, appointment_date: '2026-12-09 10:00:00', customer_name: 'Amel', customer_phone: '+216 20 000 000' }] },
  shifts: { rows: [{ shift_id: 1, user_name: 'Amel', opened_at: '2026-12-09 07:00:00', closed_at: '2026-12-09 15:30:00', status: 'closed', opening_float: 100, closing_expected: 640.5, closing_actual: 630.5, difference: -10 }] },
  z_reports: { rows: [{ z_report_id: 1, shift_id: 1, period_start: '2026-12-09 07:00:00', period_end: '2026-12-09 15:30:00', total_sales: 112, total_revenue: 750.5, difference: -10 }] },
  stock_movements: {
    rows: [
      { movement_id: 1, product_id: 1, product_name: 'Café', movement_type: 'purchase', quantity: 50, stock_before: 130, stock_after: 180, created_at: '2026-12-08 08:00:00' },
      { movement_id: 2, product_id: 1, product_name: 'Café', movement_type: 'sale', quantity: 2, stock_before: 180, stock_after: 178, created_at: '2026-12-09 23:30:00' },
      { movement_id: 3, product_id: 999, product_name: 'Supprimé', movement_type: 'waste', quantity: 1, stock_before: 5, stock_after: 4, created_at: '2026-12-09 10:00:00' },
    ],
  },
  cash_drawer_events: { rows: [{ event_id: 1, timestamp: '2026-12-09 15:30:00', action: 'shift_close', amount_expected: 640.5, amount_actual: 630.5, difference: -10 }] },
};
const metadata = { clientId: 'cmtenant', timezone: 'Africa/Tunis', exportTimestamp: '2026-12-09T23:45:00.000Z' };
const { dimensions, facts } = pipeline._buildWarehouse(datasets, metadata, 'up1');

describe('#9 cash desk and stock are loaded', () => {
  it('the server reads, checks and cleans the four datasets', () => {
    for (const ds of NEW) {
      expect(registry.OPTIONAL_DATASETS).toContain(ds);
      expect(registry.SCHEMAS[ds]).toBeTruthy();
      expect(DATASET_RULES[ds]).toBeTruthy();
    }
    expect(registry.isDatasetApplicable('shifts', 'restaurant', ['sales'])).toBe(true);
    expect(registry.isDatasetApplicable('stock_movements', 'restaurant', ['inventory'])).toBe(true);
    expect(registry.isDatasetApplicable('stock_movements', 'restaurant', ['sales'])).toBe(false);
  });

  it('a shift: cashier, local day and hour, length, counted minus expected cash', () => {
    expect(facts.FactShift).toEqual([expect.objectContaining({
      tenantId: 'cmtenant', exportId: 'up1', shiftId: '1', userName: 'Amel', status: 'closed',
      dimTimeId: 20261209, openHour: 8, durationMinutes: 510, openingFloat: 100,
      closingExpected: 640.5, closingActual: 630.5, difference: -10,
    })]);
    expect(facts.FactShift[0].openedAt.toISOString()).toBe('2026-12-09T07:00:00.000Z');
  });

  it('a Z report keeps the number of sales apart from the money', () => {
    expect(facts.FactZReport[0]).toMatchObject({ zReportId: '1', shiftId: '1', dimTimeId: 20261209, salesCount: 112, revenue: 750.5, difference: -10 });
  });

  it('a cash-drawer event', () => {
    expect(facts.FactCashEvent[0]).toMatchObject({ eventId: '1', action: 'shift_close', dimTimeId: 20261209, occurredHour: 16, difference: -10 });
  });

  it('the admin model view describes all four', () => {
    for (const t of ['FactShift', 'FactZReport', 'FactStockMovement', 'FactCashEvent']) expect(FACTS[t]).toBeTruthy();
  });
});

describe('#10 stock over time', () => {
  it('each stock change is a fact, on the local day, with its signed change', () => {
    const byId = Object.fromEntries(facts.FactStockMovement.map((m) => [m.movementId, m]));
    expect(byId['1']).toMatchObject({ dimTimeId: 20261208, stockBefore: 130, stockAfter: 180, stockChange: 50, dimProductId: 'prod_cmtenant_1' });
    expect(byId['2']).toMatchObject({ dimTimeId: 20261210, occurredHour: 0, stockChange: -2 });
  });

  it('a movement of a product no longer in the catalogue is kept, without its product link', () => {
    const gone = facts.FactStockMovement.find((m) => m.movementId === '3');
    expect(gone).toMatchObject({ productId: '999', productName: 'Supprimé', dimProductId: null, stockChange: -1 });
  });

  it('the counted stock carries the export\'s local day, which the calendar holds', () => {
    // 23:45 UTC on the 9th is 00:45 on the 10th in Tunis.
    expect(facts.FactInventory[0]).toMatchObject({ dimTimeId: 20261210, stock: 178 });
    expect(facts.FactInventory[0].snapshotDate.toISOString()).toBe('2026-12-10T00:00:00.000Z');
    expect(dimensions.DimTime.map((d) => d.id)).toContain(20261210);
  });

  it('an export without a timestamp gives no date rather than a wrong one', () => {
    expect(pipeline._inventorySnapshot({}, 'Africa/Tunis')).toEqual({ snapshotDate: null, dimTimeId: null });
  });

  it('the POS exports stock movements for every business that manages stock', () => {
    expect(posRegistry.resolveExportDatasets('restaurant', ['inventory'])).toContain('stock_movements');
    expect(posRegistry.resolveExportDatasets('restaurant', ['sales'])).not.toContain('stock_movements');
  });
});

describe('#11 customer contact details stay out', () => {
  it('the warehouse keeps a customer\'s name, never their email, phone or address', () => {
    expect(dimensions.DimCustomer[0]).toMatchObject({ name: 'Amel', email: null, phone: null, address: null });
    expect(facts.FactAppointment[0]).toMatchObject({ customerName: 'Amel', customerPhone: null });
  });

  it('the POS no longer exports them', () => {
    const [customer] = mapper.mapCustomerRows([{ id: 1, name: 'Amel', email: 'a@b.tn', phone: '1', address: 'Tunis' }]);
    expect(customer).toMatchObject({ name: 'Amel', email: null, phone: null, address: null });
    const [sale] = mapper.getMapper('mapSalesRows')([{ id: 1, total: 5, customer_name: 'Amel', customer_email: 'a@b.tn' }]);
    expect(sale).toMatchObject({ customer_name: 'Amel', customer_email: null });
    const [appointment] = mapper.getMapper('mapAppointmentRows')([{ id: 1, customer_name: 'Amel', customer_phone: '1' }]);
    expect(appointment).toMatchObject({ customer_name: 'Amel', customer_phone: null });
  });
});
