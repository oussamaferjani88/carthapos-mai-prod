import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closeRowGaps } from '../../components/canvas/closeRowGaps';
import { contrastRatio } from '../../utils/contrast';
import { SalesContext, type SalesView } from '../salesData';
import { familySpans, productSpans } from './mosaicLayout';
import { VIVID_PALETTE } from './palette';
import type { PaymentPadProps } from '../PaymentPad';
import { PaymentPadCash } from './PaymentPadCash';

afterEach(cleanup);

describe('the mosaic', () => {
  it('gives the families whole rows: never a hole before the products', () => {
    for (let columns = 2; columns <= 6; columns += 1) {
      for (let count = 1; count <= 24; count += 1) {
        const spans = familySpans(count, columns);
        expect(spans).toHaveLength(count);
        const cells = spans.reduce((sum, span) => sum + span.cols * span.rows, 0);
        expect(cells % columns, `${count} families on ${columns} columns`).toBe(0);
        expect(Math.max(...spans.map((span) => span.cols))).toBeLessThanOrEqual(columns);
        expect(productSpans(count, columns)).toHaveLength(count);
      }
    }
  });

  it('keeps white words readable on every bright colour', () => {
    for (const color of VIVID_PALETTE) expect(contrastRatio('#FFFFFF', color), color).toBeGreaterThanOrEqual(4.5);
  });
});

const PAD = { columns: 3, showTotal: true, title: '', quickActions: false, showOperators: false, currency: 'DT' } as unknown as PaymentPadProps;

describe('the cash pad', () => {
  const till = (totalCents: number) => {
    const dispatch = vi.fn();
    const sales = { cart: [{ productId: 'p1', quantity: 1 }], busy: false, totals: { totalCents }, dispatch } as unknown as SalesView;
    render(<SalesContext.Provider value={sales}><PaymentPadCash {...PAD} /></SalesContext.Provider>);
    return dispatch;
  };
  const type = (keys: string) => [...keys].forEach((key) => fireEvent.click(screen.getByTestId(`cash-pad-${key}`)));

  it('works out the change and pays with the amount given', () => {
    const dispatch = till(860);
    type('10');
    expect(screen.getByTestId('cash-pad-change').textContent).toMatch(/1\.40/);
    fireEvent.click(screen.getByTestId('cash-pad-pay'));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'pay/checkout', method: 'cash', receivedCents: 1000 }));
  });

  it('leaves the till to ask when nothing, or too little, was typed', () => {
    const dispatch = till(860);
    type('5');
    expect(screen.getByTestId('cash-pad-change').textContent).toMatch(/3\.60/);
    fireEvent.click(screen.getByTestId('cash-pad-pay'));
    expect(dispatch.mock.calls[0]![0]).not.toHaveProperty('receivedCents');
  });

  it('takes two decimals at most', () => {
    till(860);
    type('12.345');
    expect(screen.getByTestId('cash-pad-received').textContent).toMatch(/12\.34/);
  });
});

it('a search left out alone on its row gives it to the block under it', () => {
  const search = { x: 0, y: 0, w: 8, h: 3 };
  const grid = { x: 0, y: 3, w: 8, h: 19 };
  const ticket = { x: 8, y: 0, w: 4, h: 22 };
  expect(closeRowGaps([search, grid, ticket], (box) => box !== search)).toEqual([{ x: 0, y: 0, w: 8, h: 22 }, ticket]);
});
