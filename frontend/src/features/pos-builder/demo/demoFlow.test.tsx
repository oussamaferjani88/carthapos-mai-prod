// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `salesDemo.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { DemoProvider } from './DemoProvider';
import { useDemoState } from './demoContext';
import { selectInventory, selectKpis, selectSales } from './demoState';
import { BuilderProvider } from '../store/BuilderProvider';
import { useBuilderDocument, useBuilderState } from '../store/builderContext';
import { createEmptyDocument } from '../test/fixtures';
import { Cart } from '../widgets/Cart';
import { GreetingHeader } from '../widgets/GreetingHeader';
import { KeyValueCard } from '../widgets/KeyValueCard';
import { KpiTile } from '../widgets/KpiTile';
import { ProductGrid } from '../widgets/ProductGrid';
import { RankedList } from '../widgets/RankedList';
import { RecentTransactions } from '../widgets/RecentTransactions';
import { RevenuePanel } from '../widgets/RevenuePanel';
import { StockTable } from '../widgets/StockTable';

/**
 * The preview's live wiring, end to end.
 *
 * Where `dashboardWidgets.test.tsx` / `dashboard2Widgets.test.tsx` / `salesDemo
 * .test.tsx` pin each widget in isolation, this file drives the REAL widgets
 * inside ONE `DemoProvider` — the same mounting `BuilderDeviceFrame` does when
 * the operator flips to Preview — and asserts the chain a sale or a stock edit
 * sets off across several widgets at once.
 *
 * It also pins the two halves of the preview-only law:
 *   (f) with no `DemoProvider` every wired widget draws exactly the static
 *       picture it drew before the wiring existed, and
 *   (g) a full preview flow never touches the builder document or its dirty
 *       flag — the demo is a runtime layer, never an edit.
 */

/** The demo's toast sink: `DemoToaster` funnels every refusal through `toast`. */
vi.mock('sonner', () => ({
  toast: Object.assign(
    vi.fn(() => 'pb-demo-notice'),
    { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  ),
}));

beforeAll(() => {
  registerBuilderI18n();
});

beforeEach(() => {
  vi.mocked(toast).mockClear();
});

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
});

const t = (key: string, options?: Record<string, unknown>): string =>
  i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

/** Reads the demo state so a test can assert what an interaction actually did. */
function DemoProbe() {
  const state = useDemoState();
  return (
    <>
      <span data-testid="probe-orders">{selectKpis(state).orders}</span>
      <span data-testid="probe-revenue-cents">{selectKpis(state).revenueCents}</span>
      <span data-testid="probe-sales-count">{selectSales(state).length}</span>
      <span data-testid="probe-notice">{state.notice?.code ?? ''}</span>
      <span data-testid="probe-inventory-value">{selectInventory(state).valueCents}</span>
    </>
  );
}

function renderDemo(children: ReactNode) {
  return render(
    <DemoProvider initialPageId="sales">
      <DemoProbe />
      {children}
    </DemoProvider>,
  );
}

const grid = <ProductGrid columns={4} showPrices showGlyphs showOutOfStock />;
const cart = (
  <Cart showTotals showGlyphs showEmptyState showAutoPrint currency="EUR" currencyPosition="before" />
);

/** Sells `quantity` units of `productId` and settles the ticket. */
function sell(productId: string, quantity: number): void {
  for (let i = 0; i < quantity; i += 1) {
    fireEvent.click(screen.getByTestId(`product-card-${productId}`));
  }
  fireEvent.click(screen.getByTestId('cart-pay'));
  // autoPrint pops the receipt dialog, which aria-hides the whole preview behind
  // it (that is Radix's modal contract). Escape is how the operator dismisses it.
  if (screen.queryByTestId('receipt-dialog')) {
    fireEvent.keyDown(document, { key: 'Escape' });
  }
}

function kpi(label: string): string | null {
  return screen.queryByRole('article', { name: label })?.getAttribute('aria-label') ?? null;
}

describe('flow (a): a sale moves the whole dashboard', () => {
  it('changes the KPI revenue / orders / clients / profit, the chart last bar, and lists the sale first with the badge count', () => {
    renderDemo(
      <>
        <KpiTile showDelta={false} align="left" label="Revenus" metric="revenue" />
        <KpiTile showDelta={false} align="left" label="Commandes" metric="orders" />
        <KpiTile showDelta={false} align="left" label="Clients" metric="clients" />
        <KpiTile showDelta={false} align="left" label="Profit" metric="profit" />
        <RevenuePanel title="" subtitle="" defaultPeriod="today" showGrid={false} interactive={false} />
        <RecentTransactions title="" subtitle="" maxRows={10} showPaymentPills currency="EUR" currencyPosition="before" />
        {grid}
        {cart}
      </>,
    );

    expect(kpi('Revenus: 1247.50')).toBeTruthy();
    expect(kpi('Commandes: 23')).toBeTruthy();
    expect(kpi('Clients: 19')).toBeTruthy();
    expect(kpi('Profit: 312.80')).toBeTruthy();
    expect(screen.getByText(t('widgets.recentTransactions.salesCount', { total: 5 }))).toBeInTheDocument();

    const barsBefore = screen.getAllByTestId('revenue-bar');
    const lastBarBefore = barsBefore[barsBefore.length - 1]!.getAttribute('height');
    expect(barsBefore).toHaveLength(6);

    // Two Café Espresso at 2.50 each: +5.00 of revenue, +1 order, +1 client,
    // +25% margin of 5.00 = +1.25 of profit.
    sell('p1', 2);
    console.log('AFTER', screen.getAllByRole('article').map(a=>a.getAttribute('aria-label')), 'cartLines', screen.queryAllByTestId(/^cart-line/).length, 'payDisabled', (screen.queryByTestId('cart-pay') as HTMLElement|null)?.hasAttribute('disabled'), 'notice', screen.queryByTestId('probe-notice')?.textContent, 'rev', screen.queryByTestId('probe-revenue-cents')?.textContent);
    expect(kpi('Revenus: 1252.50')).toBeTruthy();
    expect(kpi('Commandes: 24')).toBeTruthy();
    expect(kpi('Clients: 20')).toBeTruthy();
    expect(kpi('Profit: 314.05')).toBeTruthy();

    // The chart's LAST bar grew (290.00 -> 295.00 of a 420.00 peak).
    const barsAfter = screen.getAllByTestId('revenue-bar');
    expect(barsAfter).toHaveLength(6);
    const lastBarAfter = barsAfter[barsAfter.length - 1]!.getAttribute('height');
    expect(Number(lastBarAfter)).toBeGreaterThan(Number(lastBarBefore));

    // The sale is the FIRST transaction row and the badge counts it.
    const table = screen.getByRole('table');
    const bodyRows = within(table).getAllByRole('row');
    expect(bodyRows[1]!.textContent).toContain('#6');
    expect(screen.getByText(t('widgets.recentTransactions.salesCount', { total: 6 }))).toBeInTheDocument();
  });

  it('re-sorts the best sellers when a product overtakes the row above it', () => {
    renderDemo(
      <>
        <RankedList title="" maxItems={5} showCurrency={false} currency="EUR" currencyPosition="before" />
        {grid}
        {cart}
      </>,
    );

    const ranked = () => within(screen.getByLabelText(t('widgets.rankedList.name')));
    const names = () =>
      ranked()
        .getAllByRole('listitem')
        .map((li) => li.textContent ?? '');

    // Seed order: Café Arabica 42, Baguette 38, Jus 31, Croissant 27, Eau 24.
    expect(names()[0]).toContain('Café Arabica 250g');
    expect(names()[2]).toContain("Jus d'orange frais");
    expect(names()[3]).toContain('Croissant Beurre');

    // Five croissants: 27 + 5 = 32, which overtakes the 31 of "Jus".
    sell('p9', 5);

    expect(names()[2]).toContain('Croissant Beurre');
    expect(names()[3]).toContain("Jus d'orange frais");
  });
});

describe('flow (b): a stock edit moves the Inventaire card and the Sales grid', () => {
  it('lets a restocked out-of-stock product be sold again, dims it again on Rupture, and updates the card', () => {
    renderDemo(
      <>
        <KeyValueCard title="" variant="key-value" statusLabel="" source="inventory" />
        <StockTable title="" showSearch showRestock />
        {grid}
        {cart}
      </>,
    );

    // The seed: Muffin Myrtille (p11) is out of stock — inert, dimmed.
    expect(screen.getByTestId('product-card-p11')).toHaveAttribute('data-in-stock', 'false');
    expect(screen.getByText('18420.00')).toBeInTheDocument();
    expect(screen.getByTestId('probe-inventory-value').textContent).toBe('1842000');

    // Restock it through the stock table's numeric field.
    const row = screen.getAllByTestId('stock-row').find((r) => r.textContent?.includes('Muffin Myrtille'))!;
    const field = within(row).getByLabelText(t('widgets.stockTable.setQuantity'));
    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    // The Sales grid makes it clickable again and the card moves.
    const card = screen.getByTestId('product-card-p11');
    expect(card).toHaveAttribute('data-in-stock', 'true');
    expect(card).toHaveAttribute('role', 'button');
    expect(screen.getByText('18432.50')).toBeInTheDocument();
    expect(screen.getByTestId('probe-inventory-value').textContent).toBe('1843250');

    // It sells again.
    fireEvent.click(card);
    expect(screen.getByTestId('cart-line-p11')).toBeInTheDocument();

    // "Rupture" sets the stock back to 0: the card is inert and dimmed again.
    const backToZero = screen.getAllByTestId('stock-row').find((r) => r.textContent?.includes('Muffin Myrtille'))!;
    fireEvent.click(within(backToZero).getByRole('button', { name: t('widgets.stockTable.rupture') }));

    expect(screen.getByTestId('product-card-p11')).toHaveAttribute('data-in-stock', 'false');
    expect(screen.getByText('18420.00')).toBeInTheDocument();
    expect(screen.getByTestId('probe-inventory-value').textContent).toBe('1842000');
  });
});

describe('flow (c): the stock table sorts and filters', () => {
  it('sorts by name / stock / status through the asc -> desc -> none cycle', () => {
    renderDemo(<StockTable title="" showSearch showRestock />);

    const firstRowName = () => screen.getAllByTestId('stock-row')[0]!.textContent ?? '';

    // None (insertion order): the catalogue starts with Café Espresso.
    expect(firstRowName()).toContain('Café Espresso');
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('data-sort-dir', '');

    // Ascending: the alphabetically first name of the catalogue.
    fireEvent.click(screen.getByTestId('stock-sort-name'));
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('data-sort-dir', 'asc');
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('aria-sort', 'ascending');
    const ascending = screen.getAllByTestId('stock-row').map((r) => r.querySelector('span')?.textContent ?? '');
    expect(ascending[0]).toBe('Café Espresso');

    // Descending: the SAME names, reversed by the same comparator.
    fireEvent.click(screen.getByTestId('stock-sort-name'));
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('data-sort-dir', 'desc');
    const descending = screen.getAllByTestId('stock-row').map((r) => r.querySelector('span')?.textContent ?? '');
    const alphabeticallyLast = [...ascending].sort((a, b) => b.localeCompare(a))[0]!;
    expect(descending[0]).toBe(alphabeticallyLast);
    expect(descending[0]).not.toBe(ascending[0]);

    // None again: back to the insertion order.
    fireEvent.click(screen.getByTestId('stock-sort-name'));
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('data-sort-dir', '');
    expect(screen.getByTestId('stock-sort-name')).toHaveAttribute('aria-sort', 'none');
    expect(firstRowName()).toContain('Café Espresso');

    // Stock ascending puts the two zero/low rows first (Thé Noir is 3, Muffin 0).
    fireEvent.click(screen.getByTestId('stock-sort-stock'));
    const quantities = screen
      .getAllByTestId('stock-row-quantity')
      .map((el) => Number(el.textContent));
    expect(quantities[0]).toBeLessThanOrEqual(quantities[quantities.length - 1]!);

    // Status ascending: out-of-stock rows rank first.
    fireEvent.click(screen.getByTestId('stock-sort-status'));
    expect(screen.getAllByTestId('stock-row')[0]).toHaveAttribute('data-stock-status', 'out');
  });

  it('filters by category and by search, folding accents', () => {
    renderDemo(<StockTable title="" showSearch showRestock />);

    expect(screen.getAllByTestId('stock-row')).toHaveLength(20);

    fireEvent.change(screen.getByTestId('stock-category-filter'), { target: { value: 'Pâtisseries' } });
    expect(screen.getAllByTestId('stock-row')).toHaveLength(4);

    fireEvent.change(screen.getByTestId('stock-category-filter'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(t('widgets.stockTable.searchPlaceholder')), {
      target: { value: 'the' },
    });
    expect(screen.getAllByTestId('stock-row')).toHaveLength(2);
  });
});

describe('flow (d): invalid quantities are refused', () => {
  it('refuses 10000 and -1 with a translated toast and changes nothing', () => {
    renderDemo(<StockTable title="" showSearch showRestock />);

    const row = screen.getAllByTestId('stock-row').find((r) => r.textContent?.includes('Café Espresso'))!;
    const quantityOf = () => within(row).getByTestId('stock-row-quantity').textContent;
    const field = within(row).getByLabelText(t('widgets.stockTable.setQuantity'));

    expect(quantityOf()).toBe('120');

    fireEvent.change(field, { target: { value: '10000' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(quantityOf()).toBe('120');
    expect(screen.getByTestId('probe-notice').textContent).toBe('invalid-quantity');
    expect(toast).toHaveBeenCalledWith(t('demo.noticeInvalidQuantity'), { id: 'pb-demo-notice' });

    vi.mocked(toast).mockClear();
    fireEvent.change(field, { target: { value: '-1' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(quantityOf()).toBe('120');
    expect(toast).toHaveBeenCalledWith(t('demo.noticeInvalidQuantity'), { id: 'pb-demo-notice' });

    // A valid value still works afterwards — the refusal is not a lock-up.
    fireEvent.change(field, { target: { value: '5000' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(quantityOf()).toBe('5000');
  });
});

describe('flow (e): leaving and re-entering Preview restores the seed', () => {
  it('starts from the reference figures again on the next mount', () => {
    const first = renderDemo(
      <>
        <KpiTile showDelta={false} align="left" label="Revenus" metric="revenue" />
        {grid}
        {cart}
      </>,
    );

    sell('p1', 2);
    expect(screen.getByTestId('probe-revenue-cents').textContent).toBe('125250');

    // Leaving Preview unmounts the provider, exactly as the frame does.
    first.unmount();

    renderDemo(
      <KpiTile showDelta={false} align="left" label="Revenus" metric="revenue" />,
    );

    expect(kpi('Revenus: 1247.50')).toBeTruthy();
    expect(screen.getByTestId('probe-revenue-cents').textContent).toBe('124750');
    expect(screen.getByTestId('probe-sales-count').textContent).toBe('5');
  });
});

describe('flow (f): with no DemoProvider every wired widget draws exactly the static picture', () => {
  it('pins the no-provider render of each wired widget to the seed figures', () => {
    render(
      <>
        <KpiTile showDelta={false} align="left" label="Revenus" metric="revenue" isCurrency />
        <KeyValueCard title="" variant="key-value" statusLabel="" source="inventory" />
        <RevenuePanel title="" subtitle="" defaultPeriod="today" showGrid={false} interactive={false} />
        <RankedList title="" maxItems={5} showCurrency={false} currency="EUR" currencyPosition="before" />
        <RecentTransactions title="" subtitle="" maxRows={10} showPaymentPills currency="EUR" currencyPosition="before" />
        <GreetingHeader greeting="" showClock={false} showStatus statusLabel="" />
      </>,
    );

    // KPI: the metric's reference sample, formatted by the tile itself.
    expect(kpi('Revenus: €1247.50')).toBeTruthy();

    // Inventaire: the reference card, figures untouched.
    expect(screen.getByText('156')).toBeInTheDocument();
    expect(screen.getByText('18420.00')).toBeInTheDocument();

    // Revenue: the six reference bars of the "today" window.
    expect(screen.getAllByTestId('revenue-bar')).toHaveLength(6);

    // Ranking: the reference five, in the reference order.
    const items = within(screen.getByLabelText(t('widgets.rankedList.name'))).getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('Café Arabica 250g');
    expect(items[4]!.textContent).toContain('Eau minérale 1.5L');

    // Transactions: the five seed sales, first one #1, badge at 5.
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]!.textContent).toContain('#1');
    expect(screen.getByText(t('widgets.recentTransactions.salesCount', { total: 5 }))).toBeInTheDocument();

    // Greeting: the open till, not a live one.
    expect(screen.getByText(t('demo.tillOpen'))).toBeInTheDocument();
  });
});

describe('flow (g): the builder document and dirty flag survive a full preview flow', () => {
  it('keeps the very same document reference and never marks the builder dirty', () => {
    const document = createEmptyDocument();
    let seenDocument: unknown = null;

    function DocumentProbe() {
      seenDocument = useBuilderDocument();
      return <span data-testid="probe-dirty">{String(useBuilderState().ui.dirty)}</span>;
    }

    render(
      <BuilderProvider document={document} enabledModules={['products']}>
        <DemoProvider initialPageId="sales">
          <DocumentProbe />
          <DemoProbe />
          <KpiTile showDelta={false} align="left" label="Revenus" metric="revenue" />
          <StockTable title="" showSearch showRestock />
          {grid}
          {cart}
        </DemoProvider>
      </BuilderProvider>,
    );

    // A full flow: a sale, a stock edit, a refusal and a valid restock.
    sell('p1', 2);
    expect(screen.getByTestId('probe-revenue-cents').textContent).toBe('125250');

    const row = screen.getAllByTestId('stock-row').find((r) => r.textContent?.includes('Muffin Myrtille'))!;
    fireEvent.click(within(row).getByRole('button', { name: t('widgets.stockTable.rupture') }));

    const field = within(row).getByLabelText(t('widgets.stockTable.setQuantity'));
    fireEvent.change(field, { target: { value: '-1' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByTestId('probe-notice').textContent).toBe('invalid-quantity');

    // The document is the SAME object the test handed to the provider…
    expect(seenDocument).toBe(document);
    // …and the builder still considers itself clean.
    expect(screen.getByTestId('probe-dirty').textContent).toBe('false');
  });
});
