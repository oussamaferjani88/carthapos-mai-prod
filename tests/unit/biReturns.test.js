/** Returns through the BI preparation and the master cards: net revenue, honest counts, no false alert. */
const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const { prepare } = require(path.join(BACKEND, 'services', 'data-preparation-service.js'));
const cards = require('fs').readFileSync(path.join(BACKEND, 'bi-masters', 'cards.js'), 'utf8');

const DATA = {
  sales: [
    { sale_id: 1, total: 20, subtotal: 18, tax: 2, discount: 0, status: 'paid', payment_method: 'cash', created_at: '2026-12-18 09:00:00' },
    { sale_id: 2, total: -10, subtotal: -9, tax: -1, discount: 0, status: 'refund', payment_method: 'cash', created_at: '2026-12-18 10:00:00' },
    { sale_id: 3, total: -5, subtotal: -5, tax: 0, discount: 0, status: 'paid', payment_method: 'cash', created_at: '2026-12-18 11:00:00' },
  ],
};

describe('returns in the BI', () => {
  it('a negative total is normal for a return, still questioned for a sale', () => {
    const { changes } = prepare({ datasets: DATA });
    expect(changes.filter((change) => change.code === 'NEGATIVE_TOTAL').map((change) => change.rowIndex)).toEqual([2]);
  });

  it('no card counts or averages fact_sales rows without leaving the returns out', () => {
    const blocks = cards.split(/\n {2}(?=\w+: )/).filter((block) => /FROM fact_sales\b/.test(block));
    expect(blocks.length).toBeGreaterThan(8);
    for (const block of blocks) {
      expect(block).not.toMatch(/AVG\((s\.)?total\)/);
      expect(block.replace(/SELECT COUNT\(\*\) AS "Clients revenus"/, '')).not.toMatch(/COUNT\(\*\)(?! FILTER \(WHERE s\.total >= 0)/);
    }
  });
});
