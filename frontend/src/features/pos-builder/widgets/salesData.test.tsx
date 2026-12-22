// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `salesWidgets.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { DemoProvider } from '../demo/DemoProvider';
import { useDemoState } from '../demo/demoContext';
import {
  createInitialDemoState,
  selectCartTotals,
  selectFilteredProducts,
  selectKeypadDisplay,
  selectRegister,
  selectSales,
  type DemoAction,
} from '../demo/demoState';
import { SalesContext, demoSalesView, ticketTotals, useSales, type SalesView } from './salesData';
import { ProductGrid } from './ProductGrid';
import { CartOrder } from './variants/CartOrder';
import { HistoryDialog } from './PaymentPad';
import { PaymentPadServiceActions } from './variants/PaymentPadServiceActions';

/**
 * The Sales data-provider interface (`salesData.ts`): in the editor the widgets see
 * exactly the demo selectors' values (so the Preview is unchanged); a mounted
 * `SalesContext` (the generated POS's live provider) replaces the demo; a capability
 * the provider cannot honour is drawn unavailable, never faked.
 */

beforeAll(() => {
  registerBuilderI18n();
});

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
});

describe('demoSalesView', () => {
  it('is the demo selectors, nothing else', () => {
    const state = createInitialDemoState('sales');
    const dispatch = vi.fn();
    const view = demoSalesView(state, dispatch);
    expect(view.source).toBe('demo');
    expect(view.filteredProducts).toBe(selectFilteredProducts(state));
    expect(view.totals).toEqual(selectCartTotals(state));
    expect(view.register).toBe(selectRegister(state));
    expect(view.sales).toBe(selectSales(state));
    expect(view.keypadDisplay).toEqual(selectKeypadDisplay(state));
    expect(view.nextTicketNumber).toBe(selectSales(state).length + 1);
    expect(view.capabilities).toEqual({ splitBill: true, sendToKitchen: true });
    expect(view.dispatch).toBe(dispatch);
  });
});

describe('useSales', () => {
  it('is null with no provider (the edit canvas keeps its static sample)', () => {
    const { result } = renderHook(() => useSales());
    expect(result.current).toBeNull();
  });

  it('inside the demo, follows the demo state', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <DemoProvider initialPageId="sales">{children}</DemoProvider>;
    const { result } = renderHook(() => ({ sales: useSales(), state: useDemoState() }), { wrapper });
    expect(result.current.sales?.source).toBe('demo');
    expect(result.current.sales?.products).toBe(result.current.state.products);
  });

  it('a mounted Sales provider wins over the demo', () => {
    const live = { ...demoSalesView(createInitialDemoState('sales'), vi.fn()), source: 'live' } as SalesView;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <DemoProvider initialPageId="sales">
        <SalesContext.Provider value={live}>{children}</SalesContext.Provider>
      </DemoProvider>
    );
    const { result } = renderHook(() => useSales(), { wrapper });
    expect(result.current).toBe(live);
  });
});

describe('a live provider drives the widgets', () => {
  function liveView(overrides: Partial<SalesView> = {}): { view: SalesView; dispatch: ReturnType<typeof vi.fn<(action: DemoAction) => void>> } {
    const dispatch = vi.fn<(action: DemoAction) => void>();
    const base = demoSalesView(createInitialDemoState('sales'), dispatch);
    const products = [{ id: '7', name: 'Pain maison', category: 'Boulangerie', priceCents: 180, emoji: '', stock: 4, lowStockThreshold: 1 }];
    return { view: { ...base, source: 'live', products, filteredProducts: products, ...overrides }, dispatch };
  }

  it('the grid shows the provider\'s products and sends cart/add to it', () => {
    const { view, dispatch } = liveView();
    render(
      <SalesContext.Provider value={view}>
        <ProductGrid columns={4} showPrices showGlyphs showOutOfStock />
      </SalesContext.Provider>,
    );
    fireEvent.click(screen.getByTestId('product-card-7'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'cart/add', productId: '7' });
  });

  it('without split or kitchen capability, the Service buttons are not shown: paying still works', () => {
    const line = { productId: '7', name: 'Pain maison', emoji: '', unitPriceCents: 180, quantity: 1 };
    const { view, dispatch } = liveView({ cart: [line], capabilities: { splitBill: false, sendToKitchen: false } });
    render(
      <SalesContext.Provider value={view}>
        <CartOrder showTotals showGlyphs showEmptyState={false} showAutoPrint={false} currency="EUR" currencyPosition="before" />
        <PaymentPadServiceActions columns={3} showTotal title="" quickActions showOperators />
      </SalesContext.Provider>,
    );
    for (const id of ['order-send', 'order-split', 'service-action-split']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId('service-action-keypad')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('order-pay'));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'pay/checkout' }));
  });

  it('the history gives a ticket back where the till allows it, and shows no button otherwise', () => {
    const sales = [{ id: 'R000012', time: '10:00', items: 1, payment: 'cash' as const, amountCents: 180 }];
    const onRefund = vi.fn();
    const onOpenChange = vi.fn();
    const { rerender } = render(<HistoryDialog open onOpenChange={onOpenChange} sales={sales} onRefund={onRefund} />);
    fireEvent.click(screen.getByTestId('history-refund'));
    expect(onRefund).toHaveBeenCalledWith('R000012');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    rerender(<HistoryDialog open onOpenChange={onOpenChange} sales={sales} />);
    expect(screen.queryByTestId('history-refund')).toBeNull();
  });

  it('with the capabilities (the demo), the same buttons stay live', () => {
    const line = { productId: '7', name: 'Pain maison', emoji: '', unitPriceCents: 180, quantity: 1 };
    const { view } = liveView({ cart: [line] });
    render(
      <SalesContext.Provider value={view}>
        <CartOrder showTotals showGlyphs showEmptyState={false} showAutoPrint={false} currency="EUR" currencyPosition="before" />
      </SalesContext.Provider>,
    );
    expect((screen.getByTestId('order-split') as HTMLButtonElement).dataset.unavailable).toBeUndefined();
  });
});

describe('ticketTotals', () => {
  it('extracts VAT from a TTC price, adds it to an HT one, and takes the discount off the gross', () => {
    const lines = [
      { unitPriceCents: 250, quantity: 2, vatRate: 19, priceType: 'ttc' as const },
      { unitPriceCents: 200, quantity: 1, vatRate: 7, priceType: 'ht' as const },
      { unitPriceCents: 120, quantity: 1, vatRate: 0, priceType: 'ttc' as const },
    ];
    expect(ticketTotals(lines, null)).toEqual({ itemCount: 4, subtotalCents: 740, discountCents: 0, taxCents: 94, totalCents: 834 });
    expect(ticketTotals([lines[0]!], { type: 'percent', value: 10 })).toEqual({ itemCount: 2, subtotalCents: 378, discountCents: 50, taxCents: 72, totalCents: 450 });
    expect(ticketTotals([lines[0]!], { type: 'amount', value: 9999 })).toEqual(expect.objectContaining({ discountCents: 500, totalCents: 0, taxCents: 0 }));
  });
});
