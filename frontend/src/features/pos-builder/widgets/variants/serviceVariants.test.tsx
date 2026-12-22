import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../../i18n/register';
import { DemoProvider } from '../../demo/DemoProvider';
import { useDemoDispatch, useDemoState } from '../../demo/demoContext';
import { selectCart, selectCartTotals, selectKpis, selectSales, selectTable, type DemoAction } from '../../demo/demoState';
import { contrastRatio } from '../../utils/contrast';
import { CartOrder } from './CartOrder';
import { CategoryBarTabs } from './CategoryBarTabs';
import { PaymentPadServiceActions } from './PaymentPadServiceActions';
import { ProductGridButtons } from './ProductGridButtons';
import { RankedListBars } from './RankedListBars';
import { SERVICE_COLORS, courseOf } from './service';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(() => 'id'), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => registerBuilderI18n());
afterEach(() => {
  cleanup();
  vi.mocked(toast).mockClear();
});

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

let dispatchRef: ((action: DemoAction) => void) | null = null;
function Probe() {
  const state = useDemoState();
  dispatchRef = useDemoDispatch();
  return (
    <>
      <span data-testid="probe-cart">{selectCart(state).reduce((sum, line) => sum + line.quantity, 0)}</span>
      <span data-testid="probe-sales">{selectSales(state).length}</span>
      <span data-testid="probe-total">{selectCartTotals(state).totalCents}</span>
      <span data-testid="probe-discount">{selectCartTotals(state).discountCents}</span>
      <span data-testid="probe-table">{`${selectTable(state).number}/${selectTable(state).covers}`}</span>
      <span data-testid="probe-covers">{selectKpis(state).covers}</span>
    </>
  );
}

function renderService() {
  return render(
    <DemoProvider initialPageId="sales">
      <Probe />
      <CategoryBarTabs showGlyphs={false} maxItems={6} />
      <ProductGridButtons columns={3} showPrices showGlyphs={false} showOutOfStock />
      <CartOrder showTotals showGlyphs={false} showEmptyState={false} showAutoPrint={false} currency="EUR" currencyPosition="before" />
      <PaymentPadServiceActions columns={2} showTotal={false} title="" quickActions showOperators />
    </DemoProvider>,
  );
}

const tap = (testId: string) => fireEvent.click(screen.getByTestId(testId));

describe('Service: menu buttons and tabs', () => {
  it('sells from the solid buttons; out of stock is struck through, dimmed and refuses the tap', () => {
    renderService();
    tap('product-card-p1');
    expect(screen.getByTestId('probe-cart').textContent).toBe('1');
    const muffin = screen.getByTestId('product-card-p11');
    expect(muffin).toHaveAttribute('aria-disabled', 'true');
    expect(muffin.getAttribute('aria-label')).toContain(t('widgets.productGrid.outOfStock'));
    expect(within(muffin).getByText('Muffin Myrtille')).toHaveStyle({ textDecoration: 'line-through' });
    fireEvent.click(muffin);
    expect(screen.getByTestId('probe-cart').textContent).toBe('1');
    // The price sits in its corner badge, and the name is the first thing to read.
    expect(screen.getByTestId('product-card-p1').textContent).toContain('€2.50');
  });

  it('filters by category from the tabs', () => {
    renderService();
    const all = screen.getAllByTestId(/^product-card-/).length;
    tap('category-pill-Salades');
    expect(screen.getByTestId('category-pill-Salades')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId(/^product-card-/)).toHaveLength(4);
    expect(all).toBeGreaterThan(4);
  });
});

describe('Service: the table order', () => {
  it('groups the lines by course, with the table and covers in the header', () => {
    renderService();
    tap('product-card-p17'); // Salade César -> starters
    tap('product-card-p13'); // Tartine -> mains
    tap('product-card-p12'); // Tarte -> desserts
    tap('product-card-p1'); // Espresso -> drinks
    expect(screen.getByTestId('order-table').textContent).toBe(t('widgets.variants.tableCovers', { table: 12, count: 4 }));
    const courses = screen.getAllByTestId(/^order-course-/).map((section) => section.getAttribute('data-testid'));
    expect(courses).toEqual(['order-course-starters', 'order-course-mains', 'order-course-desserts', 'order-course-drinks']);
    expect(within(screen.getByTestId('order-course-mains')).getByTestId('order-line-p13')).toBeInTheDocument();
    expect(courseOf('Inconnue')).toBe('mains');
  });

  it('"Envoyer en cuisine" ticks the lines and toasts; a dish added later is still to send', () => {
    renderService();
    tap('product-card-p13');
    expect(screen.queryByTestId('order-sent-p13')).toBeNull();
    tap('order-send');
    expect(screen.getByTestId('order-sent-p13')).toHaveAccessibleName(t('widgets.variants.sent'));
    expect(toast).toHaveBeenCalledWith(t('demo.noticeSentToKitchen'), { id: 'pb-demo-notice' });
    tap('order-inc-p13');
    expect(screen.getByTestId('order-line-p13').textContent).toContain(t('widgets.variants.toSend', { count: 1 }));
  });

  it('writes a kitchen note from the line, with the keyboard', () => {
    renderService();
    tap('product-card-p13');
    tap('order-note-p13');
    const input = screen.getByTestId('service-note-input');
    fireEvent.change(input, { target: { value: 'sans moutarde' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.queryByTestId('service-note-dialog')).toBeNull();
    expect(screen.getByTestId('order-note-p13').textContent).toBe('sans moutarde');
  });

  it('changes the table and covers from the header', () => {
    renderService();
    tap('order-table');
    fireEvent.change(screen.getByTestId('service-table-number'), { target: { value: '7' } });
    fireEvent.change(screen.getByTestId('service-table-covers'), { target: { value: '1' } });
    tap('service-table-save');
    expect(screen.getByTestId('probe-table').textContent).toBe('7/1');
    expect(screen.getByTestId('order-table').textContent).toBe(t('widgets.variants.tableCovers', { table: 7, count: 1 }));
  });

  it('"Diviser" pays in two equal parts; "Payer" pays at once; both empty the order', () => {
    renderService();
    expect(screen.getByTestId('order-pay')).toBeDisabled();
    tap('product-card-p13');
    tap('product-card-p1');
    expect(screen.getByTestId('order-total').textContent).toBe('€9.00');
    expect(screen.getByTestId('order-pay').textContent).toBe(t('widgets.variants.comptoirCash'));
    expect(screen.getByTestId('order-pay-card').textContent).toBe(t('widgets.variants.comptoirCard'));
    tap('order-split');
    expect(screen.getByTestId('probe-sales').textContent).toBe('7');
    expect(screen.getByTestId('probe-cart').textContent).toBe('0');
    // The receipt says how the bill was split.
    expect(screen.getByTestId('receipt-parts').textContent).toBe(
      t('widgets.cart.receipt.splitInto', { times: 2, parts: '€4.50 + €4.50' }),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toast).toHaveBeenCalledWith(t('demo.noticeSplitPaid'), { id: 'pb-demo-notice' });
    expect(screen.getByTestId('probe-covers').textContent).toBe('45');

    tap('product-card-p1');
    tap('order-pay');
    expect(screen.getByTestId('probe-sales').textContent).toBe('8');
  });
});

describe('Service: the action tiles', () => {
  it('toggles the 10% discount, offers the last dish and cancels the order', () => {
    renderService();
    tap('service-action-discount');
    expect(toast).toHaveBeenCalledWith(t('demo.noticeEmptyCart'), { id: 'pb-demo-notice' });

    tap('product-card-p13'); // 6.50
    tap('service-action-discount');
    expect(screen.getByTestId('probe-discount').textContent).toBe('65');
    tap('service-action-discount');
    expect(screen.getByTestId('probe-discount').textContent).toBe('0');

    tap('service-action-offer');
    expect(screen.getByTestId('probe-total').textContent).toBe('0');
    expect(toast).toHaveBeenCalledWith(t('widgets.variants.offered', { name: 'Tartine jambon' }));

    tap('service-action-cancel');
    expect(screen.getByTestId('probe-cart').textContent).toBe('0');
  });

  it('splits from the tile, edits the table, notes the last dish, and opens the keypad on demand', () => {
    renderService();
    tap('product-card-p1');
    tap('service-action-note');
    fireEvent.change(screen.getByTestId('service-note-input'), { target: { value: 'bien chaud' } });
    tap('service-note-save');
    expect(screen.getByTestId('order-note-p1').textContent).toBe('bien chaud');

    tap('service-action-table');
    expect(screen.getByTestId('service-table-dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });

    tap('service-action-split');
    expect(screen.getByTestId('probe-sales').textContent).toBe('7');

    expect(screen.queryByTestId('payment-pad-key-7')).toBeNull();
    tap('service-action-keypad');
    expect(screen.getByTestId('payment-pad-key-7')).toBeInTheDocument();
    tap('payment-pad-back');
    expect(screen.getByTestId('service-action-split')).toBeInTheDocument();
  });

  it('refuses an impossible table from the dialog with a notice', () => {
    renderService();
    tap('service-action-table');
    fireEvent.change(screen.getByTestId('service-table-number'), { target: { value: '' } });
    tap('service-table-save');
    expect(screen.getByTestId('probe-table').textContent).toBe('12/4');
    expect(toast).toHaveBeenCalledWith(t('demo.noticeInvalidQuantity'), { id: 'pb-demo-notice' });
  });
});

describe('Service: best sellers as bars', () => {
  it('draws each bar as its share of the leader, and lengthens after a sale', () => {
    render(
      <DemoProvider initialPageId="dashboard">
        <Probe />
        <RankedListBars title="" maxItems={5} showCurrency currency="EUR" currencyPosition="before" />
      </DemoProvider>,
    );
    const shares = () =>
      [...document.querySelectorAll<HTMLElement>('[data-pb-share]')].map((bar) => Number(bar.dataset.pbShare));
    const first = shares();
    expect(first).toHaveLength(5);
    expect(Math.max(...first)).toBe(1);
    expect(first.every((share) => share > 0 && share <= 1)).toBe(true);
    act(() => {
      dispatchRef!({ type: 'cart/add', productId: 'p8' });
      dispatchRef!({ type: 'pay/checkout', time: '12:00' });
    });
    expect(shares()).not.toEqual(first);
  });
});

describe('Service colours', () => {
  it.each(Object.entries(SERVICE_COLORS))('%s carries white text at AA', (_name, color) => {
    expect(contrastRatio('#FFFFFF', color)).toBeGreaterThanOrEqual(4.5);
  });
});
