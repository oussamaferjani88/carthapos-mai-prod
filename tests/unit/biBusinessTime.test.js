/**
 * Business time and revenue in the BI load (backend/services/bi-business-time.js and its
 * use in backend/services/etl-pipeline.js).
 *
 * Found by a real export (2026-12-10): a cancelled and a pending sale were added to
 * revenue (the sales fact has no status), hours and days were UTC instead of the shop's
 * local time, and an unreadable date became dim_time id 0.
 */
const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const bt = require(path.join(BACKEND, 'services', 'bi-business-time.js'));
const pipeline = require(path.join(BACKEND, 'services', 'etl-pipeline.js'));

describe('the shop timezone', () => {
  it('uses the zone in the export', () => {
    expect(bt.businessTimezone({ timezone: 'Africa/Casablanca' })).toBe('Africa/Casablanca');
  });

  it('reads the old unchosen default Europe/Paris, a missing and an unknown zone as Tunisia', () => {
    expect(bt.businessTimezone({ timezone: 'Europe/Paris' })).toBe('Africa/Tunis');
    expect(bt.businessTimezone({})).toBe('Africa/Tunis');
    expect(bt.businessTimezone(null)).toBe('Africa/Tunis');
    expect(bt.businessTimezone({ timezone: 'Mars/Olympus' })).toBe('Africa/Tunis');
  });
});

describe('local day and hour', () => {
  const tunis = { utc: true, timeZone: 'Africa/Tunis' };

  it('shifts a UTC timestamp to the shop time (Tunis is UTC+1 all year)', () => {
    expect(bt.localParts('2026-08-01 06:05:22', tunis)).toEqual({ day: '2026-08-01', hour: 7 });
    expect(bt.localParts('2026-01-15T12:00:00', tunis)).toEqual({ day: '2026-01-15', hour: 13 });
  });

  it('moves a late UTC sale to the next local day', () => {
    expect(bt.localParts('2026-08-01 23:30:00', tunis)).toEqual({ day: '2026-08-02', hour: 0 });
  });

  it('follows daylight saving where the zone has it', () => {
    const paris = { utc: true, timeZone: 'Europe/Paris' };
    expect(bt.localParts('2026-07-01 10:00:00', paris).hour).toBe(12);
    expect(bt.localParts('2026-01-01 10:00:00', paris).hour).toBe(11);
  });

  it('keeps a time a person typed in local time, and a bare day, as written', () => {
    expect(bt.localParts('2026-08-01 23:30:00', { utc: false, timeZone: 'Africa/Tunis' })).toEqual({ day: '2026-08-01', hour: 23 });
    expect(bt.localParts('2026-08-01', tunis)).toEqual({ day: '2026-08-01', hour: null });
  });

  it('gives nothing for an empty or unreal date', () => {
    for (const v of [null, undefined, '', 'yesterday', '2026-13-01', '2026-02-30 10:00:00', '2026-08-01 25:00:00']) {
      expect(bt.localParts(v, tunis)).toBeNull();
    }
  });

  it('only an appointment date is local', () => {
    expect(bt.isUtcColumn('appointments', 'appointment_date')).toBe(false);
    expect(bt.isUtcColumn('appointments', 'created_at')).toBe(true);
    expect(bt.isUtcColumn('sales', 'created_at')).toBe(true);
  });

  it('reads a naive POS timestamp as UTC, never in the server zone', () => {
    expect(bt.utcInstant('2026-08-01 06:05:22').toISOString()).toBe('2026-08-01T06:05:22.000Z');
    expect(bt.utcInstant('2026-08-01T06:05:22.500Z').toISOString()).toBe('2026-08-01T06:05:22.500Z');
    expect(bt.utcInstant('not a date')).toBeNull();
  });
});

describe('revenue', () => {
  it('counts paid and completed sales, and sales from exports without a status', () => {
    for (const status of ['paid', 'completed', 'PAID', undefined, null, '']) {
      expect(bt.countsAsRevenue({ status })).toBe(true);
    }
  });

  it('counts a return, whose negative amounts make the revenue net', () => {
    expect(bt.countsAsRevenue({ status: 'refund', total: -10 })).toBe(true);
  });

  it('does not count pending, cancelled, refunded or voided sales', () => {
    for (const status of ['pending', 'cancelled', 'refunded', 'voided', 'something-else']) {
      expect(bt.countsAsRevenue({ status })).toBe(false);
    }
    expect([...bt.nonRevenueSaleIds([
      { sale_id: 1, status: 'paid' }, { sale_id: 2, status: 'cancelled' }, { sale_id: 3, status: 'pending' },
    ])]).toEqual(['2', '3']);
  });
});

describe('the warehouse built from an export', () => {
  const datasets = {
    products: { rows: [{ product_id: 1, name: 'Café' }] },
    sales: {
      rows: [
        { sale_id: 1, total: 10, status: 'paid', payment_method: 'cash', created_at: '2026-08-01 23:30:00' },
        { sale_id: 2, total: 5.4, status: 'cancelled', payment_method: 'cash', created_at: '2026-08-01 10:00:00' },
        { sale_id: 3, total: 38.1, status: 'pending', payment_method: 'cash', created_at: '2026-08-01 10:00:00' },
        { sale_id: 4, total: 2.5, status: 'completed', payment_method: 'card', created_at: '2026-08-01 06:05:22' },
      ],
    },
    sale_items: {
      rows: [
        { sale_item_id: 11, sale_id: 1, product_id: 1, quantity: 4, line_total: 10, sale_date: '2026-08-01 23:30:00' },
        { sale_item_id: 21, sale_id: 2, product_id: 1, quantity: 2, line_total: 5.4, sale_date: '2026-08-01 10:00:00' },
        { sale_item_id: 31, sale_id: 3, product_id: 1, quantity: 1, line_total: 38.1, sale_date: '2026-08-01 10:00:00' },
        { sale_item_id: 41, sale_id: 4, product_id: 1, quantity: 1, line_total: 2.5, sale_date: '2026-08-01 06:05:22' },
      ],
    },
    appointments: { rows: [{ appointment_id: 1, appointment_date: '2026-08-01 23:30:00', status: 'scheduled' }] },
  };
  const { dimensions, facts } = pipeline._buildWarehouse(datasets, { clientId: 'cmtenant', timezone: 'Europe/Paris' }, 'up1');

  it('keeps only paid sales and their lines in revenue', () => {
    expect(facts.FactSale.map((r) => r.saleId)).toEqual(['1', '4']);
    expect(facts.FactSale.reduce((a, r) => a + r.total, 0)).toBe(12.5);
    expect(facts.FactSaleItem.map((r) => r.saleItemId)).toEqual(['11', '41']);
  });

  it('dates and hours sales in Tunisian time', () => {
    const byId = Object.fromEntries(facts.FactSale.map((r) => [r.saleId, r]));
    expect(byId['1']).toMatchObject({ dimTimeId: 20260802, transactionHour: 0 });
    expect(byId['4']).toMatchObject({ dimTimeId: 20260801, transactionHour: 7 });
  });

  it('keeps an appointment on the day typed in', () => {
    expect(facts.FactAppointment[0].dimTimeId).toBe(20260801);
  });

  it('the calendar holds the local days, never a day 0', () => {
    const ids = dimensions.DimTime.map((d) => d.id).sort();
    expect(ids).toEqual([20260801, 20260802]);
    expect(pipeline._dateToInt(new Date('nope'))).toBeNull();
    expect(pipeline._dayIdAt('2026-02-30 10:00:00', 'Africa/Tunis')).toBeNull();
  });
});
