import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../../i18n/register';
import { DemoProvider } from '../../demo/DemoProvider';
import { useDemoState } from '../../demo/demoContext';
import { selectCart, selectCartTotals, selectKpis, selectRegister, selectSales } from '../../demo/demoState';
import { CartMinimal } from './CartMinimal';
import { CategoryBarUnderline } from './CategoryBarUnderline';
import { KpiTileMinimal } from './KpiTileMinimal';
import { PaymentPadMinimal } from './PaymentPadMinimal';
import { ProductGridList } from './ProductGridList';
import { RankedListClean } from './RankedListClean';
import { SearchMinimal } from './SearchMinimal';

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

function Probe() {
  const state = useDemoState();
  const sales = selectSales(state);
  return (
    <>
      <span data-testid="probe-cart">{selectCart(state).reduce((sum, line) => sum + line.quantity, 0)}</span>
      <span data-testid="probe-discount">{selectCartTotals(state).discountCents}</span>
      <span data-testid="probe-last-payment">{sales[0]?.payment}</span>
      <span data-testid="probe-drawers">{`${selectRegister(state).cashCents}/${selectRegister(state).cardCents}`}</span>
      <span data-testid="probe-revenue">{selectKpis(state).revenueCents}</span>
    </>
  );
}

function renderEpure() {
  return render(
    <DemoProvider initialPageId="sales">
      <Probe />
      <SearchMinimal placeholder="" showScanButton statusChip={false} statusLabel="" />
      <CategoryBarUnderline showGlyphs={false} maxItems={6} />
      <ProductGridList columns={1} showPrices showGlyphs showOutOfStock />
      <CartMinimal showTotals showGlyphs={false} showEmptyState={false} showAutoPrint={false} currency="EUR" currencyPosition="before" />
      <PaymentPadMinimal columns={2} showTotal title="" quickActions showOperators />
    </DemoProvider>,
  );
}

const tap = (testId: string) => fireEvent.click(screen.getByTestId(testId));

describe('Epure: search, tabs and the product list', () => {
  it('adds from the round "+" with an accessible name; out of stock is disabled', () => {
    renderEpure();
    const add = screen.getByTestId('product-add-p1');
    expect(add).toHaveAccessibleName(`${t('widgets.variants.add')} — Café Espresso`);
    fireEvent.click(add);
    expect(screen.getByTestId('probe-cart').textContent).toBe('1');
    expect(screen.getByTestId('product-add-p11')).toBeDisabled();
    expect(screen.getByTestId('product-card-p11').textContent).toContain(t('widgets.productGrid.outOfStock'));
  });

  it('filters the rows by typing in the search field and by the underlined tabs', () => {
    renderEpure();
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'salade' } });
    expect(screen.getAllByTestId(/^product-card-/)).toHaveLength(4);
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: '' } });
    tap('category-pill-Sandwichs');
    expect(screen.getByTestId('category-pill-Sandwichs')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId(/^product-card-/)).toHaveLength(4);
  });
});

describe('Epure: the minimal ticket', () => {
  it('changes quantities, shows the discount row, and pays by "other" outside both drawers', () => {
    renderEpure();
    expect(screen.getByTestId('minimal-pay')).toBeDisabled();
    tap('product-add-p13');
    tap('minimal-inc-p13');
    expect(screen.getByTestId('minimal-total').textContent).toBe('€13.00');
    expect(screen.getByTestId('minimal-discount').textContent).toBe('—');
    tap('minimal-action-discount');
    expect(screen.getByTestId('minimal-discount').textContent).toBe('−€1.30');

    tap('minimal-method-other');
    expect(screen.getByTestId('minimal-method-other')).toHaveAttribute('aria-pressed', 'true');
    const drawers = screen.getByTestId('probe-drawers').textContent;
    tap('minimal-pay');
    expect(screen.getByTestId('receipt-dialog').textContent).toContain(t('widgets.cart.receipt.other'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByTestId('probe-last-payment').textContent).toBe('other');
    expect(screen.getByTestId('probe-drawers').textContent).toBe(drawers);
    expect(screen.getByTestId('probe-revenue').textContent).toBe(String(124750 + 1170));
    expect(screen.getByTestId('probe-cart').textContent).toBe('0');
  });
});

describe('Epure: the quiet action row', () => {
  it('says there is no client, refuses note/discount on an empty ticket, opens the keypad on demand', () => {
    renderEpure();
    tap('minimal-action-client');
    expect(toast).toHaveBeenCalledWith(t('demo.clientNone'));
    tap('minimal-action-note');
    expect(toast).toHaveBeenCalledWith(t('demo.noticeEmptyCart'), { id: 'pb-demo-notice' });
    expect(screen.getByTestId('minimal-summary').textContent).toContain(t('widgets.variants.itemCount', { count: 0 }));

    tap('minimal-action-more');
    expect(screen.getByTestId('minimal-action-more')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('payment-pad-key-7')).toBeInTheDocument();
    tap('minimal-action-more');
    expect(screen.queryByTestId('payment-pad-key-7')).toBeNull();
  });

  it('writes a note on the last item', () => {
    renderEpure();
    tap('product-add-p1');
    tap('minimal-action-note');
    fireEvent.change(screen.getByTestId('service-note-input'), { target: { value: 'à emporter' } });
    tap('service-note-save');
    expect(screen.queryByTestId('service-note-dialog')).toBeNull();
  });
});

describe('Epure: dashboard pieces', () => {
  it('kpi-tile / minimal: label, number, and the delta only with showDelta', () => {
    render(<KpiTileMinimal showDelta align="left" label="Revenus" metric="revenue" isCurrency />);
    expect(screen.getByRole('article', { name: /^Revenus: €1247\.50, / })).toBeInTheDocument();
    cleanup();
    render(<KpiTileMinimal showDelta={false} align="left" label="Clients" metric="clients" />);
    expect(screen.getByRole('article', { name: 'Clients: 19' })).toBeInTheDocument();
  });

  it('ranked-list / clean: numbered rows with their amounts', () => {
    render(<RankedListClean title="" maxItems={5} showCurrency currency="EUR" currencyPosition="before" />);
    const rows = screen.getAllByTestId(/^ranked-clean-/);
    expect(rows).toHaveLength(5);
    expect(rows[0]!.textContent).toMatch(/^1/);
    expect(rows[0]!.textContent).toContain('€');
  });
});
