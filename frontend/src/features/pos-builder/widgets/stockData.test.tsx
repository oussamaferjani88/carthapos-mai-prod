// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `salesWidgets.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { DemoProvider } from '../demo/DemoProvider';
import { createInitialDemoState, selectProducts } from '../demo/demoState';
import { MOCK_STOCK_ROWS } from './mockData';
import { ProductCards } from './ProductCards';
import { StockContext, demoStockView, useLiveStock, useStock, type StockView } from './stockData';

/**
 * The Stock data-provider interface (`stockData.ts`): `stock-table` follows the demo in
 * the editor exactly as before; `product-cards` stays the static sample in the editor
 * (even in Preview) and draws the live list only under a mounted provider (the POS).
 */

beforeAll(() => {
  registerBuilderI18n();
});

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
});

const demoWrapper = ({ children }: { children: ReactNode }) => <DemoProvider initialPageId="stock">{children}</DemoProvider>;

describe('stock views', () => {
  it('the demo view is the demo products (what stock-table read before)', () => {
    const state = createInitialDemoState('stock');
    const view = demoStockView(state, vi.fn());
    expect(view.rows.map((row) => [row.id, row.stock, row.threshold])).toEqual(
      selectProducts(state).map((product) => [product.id, product.stock, product.lowStockThreshold]),
    );
    expect(view.canWrite).toBe(true);
  });

  it('useStock follows the demo; useLiveStock ignores it', () => {
    const { result } = renderHook(() => ({ stock: useStock(), live: useLiveStock() }), { wrapper: demoWrapper });
    expect(result.current.stock?.source).toBe('demo');
    expect(result.current.live).toBeNull();
  });
});

describe('product-cards', () => {
  it('in the Preview (demo, no provider) it is still the static sample', () => {
    render(<ProductCards title="" maxCards={5} />, { wrapper: demoWrapper });
    expect(screen.getByTestId('product-cards').dataset.live).toBeUndefined();
    expect(screen.getByTestId(`product-card-${MOCK_STOCK_ROWS[0]!.id}`)).toBeTruthy();
    expect(screen.queryByTestId('product-cards-search')).toBeNull();
  });

  it('under a live provider it draws the live rows and dispatches the stock actions', () => {
    const dispatch = vi.fn();
    const view: StockView = {
      source: 'live',
      rows: [{ id: '7', name: 'Pain maison', category: 'Boulangerie', stock: 4, threshold: 2, priceCents: 180 }],
      busy: false,
      canWrite: true,
      dispatch,
    };
    render(
      <StockContext.Provider value={view}>
        <ProductCards title="" maxCards={5} />
      </StockContext.Provider>,
    );
    expect(screen.getByTestId('product-cards').dataset.live).toBe('true');
    expect(screen.getByTestId('product-card-stock-7').textContent).toBe('4');
    fireEvent.click(screen.getByTestId('product-card-inc-7'));
    fireEvent.click(screen.getByTestId('product-card-restock-7'));
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      { type: 'stock/adjust', productId: '7', delta: 1 },
      { type: 'stock/restock', productId: '7' },
    ]);
  });
});
