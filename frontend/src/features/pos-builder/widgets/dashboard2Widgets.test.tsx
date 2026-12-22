// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `renderMatrix.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import i18n from 'i18next';
import { RevenuePanel } from './RevenuePanel';
import { RecentTransactions } from './RecentTransactions';
import { MOCK_RECENT_TRANSACTIONS, MOCK_REVENUE_SERIES } from './mockData';
import { rowsThatFit, TRANSACTION_HEADER_HEIGHT_PX, TRANSACTION_ROW_HEIGHT_PX } from './recentTransactionsLayout';

beforeAll(() => {
  registerBuilderI18n();
});

const OriginalResizeObserver = global.ResizeObserver;

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
  vi.restoreAllMocks();
  global.ResizeObserver = OriginalResizeObserver;
});

function labelOf(element: Element | null): string | null {
  return element?.getAttribute('aria-label') ?? null;
}

describe('dashboard revenue + transactions accessible names', () => {
  it('names the revenue panel', () => {
    const { container } = render(
      <RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive={false} />,
    );
    expect(labelOf(container.firstElementChild)).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.revenuePanel.name`),
    );
  });

  it('names the recent transactions table', () => {
    const { container } = render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );
    expect(labelOf(container.firstElementChild)).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.recentTransactions.name`),
    );
  });
});

describe('revenue panel: tabs, chart and mode behaviour', () => {
  it('shows exactly one bar per data point for the month period (interactive)', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive />);
    expect(screen.getByTestId('revenue-chart')).toHaveAttribute('data-pb-points', String(MOCK_REVENUE_SERIES.month.length));
    expect(screen.getAllByTestId('revenue-bar')).toHaveLength(MOCK_REVENUE_SERIES.month.length);
  });

  it('switches to week when clicked and marks it aria-pressed (preview/interactive)', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive />);
    const weekBtn = screen.getByRole('button', { name: i18n.t(`${POS_BUILDER_NAMESPACE}:mock.periodWeek`) });
    fireEvent.click(weekBtn);
    expect(screen.getByTestId('revenue-chart')).toHaveAttribute('data-pb-period', 'week');
    expect(weekBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('does NOT change period when clicked in Edit mode (interactive=false)', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive={false} />);
    const weekBtn = screen.getByRole('button', { name: i18n.t(`${POS_BUILDER_NAMESPACE}:mock.periodWeek`) });
    fireEvent.click(weekBtn);
    expect(screen.getByTestId('revenue-chart')).toHaveAttribute('data-pb-period', 'month');
  });

  it('shows bars per selected period', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="today" showGrid interactive={false} />);
    expect(screen.getAllByTestId('revenue-bar')).toHaveLength(MOCK_REVENUE_SERIES.today.length);
  });

  it('year period has 12 bars', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="year" showGrid interactive />);
    expect(screen.getAllByTestId('revenue-bar')).toHaveLength(12);
  });

  it('marks the defaultPeriod tab aria-pressed and gives the chart a data summary', () => {
    render(<RevenuePanel title="" subtitle="" defaultPeriod="week" showGrid interactive={false} />);
    const weekBtn = screen.getByRole('button', { name: i18n.t(`${POS_BUILDER_NAMESPACE}:mock.periodWeek`) });
    expect(weekBtn).toHaveAttribute('aria-pressed', 'true');
    const chart = screen.getByRole('img');
    const summary = chart.getAttribute('aria-label') ?? '';
    expect(summary).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.revenuePanel.chartLabel`));
    // The summary names every bar's label and value, so the series is readable
    // without sight of the SVG.
    for (const point of MOCK_REVENUE_SERIES.week) {
      expect(summary).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:${point.labelKey}`));
      expect(summary).toContain(String(point.value));
    }
  });

  it('drops the grid lines when showGrid is off', () => {
    const { container: withGrid } = render(
      <RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive={false} />,
    );
    const gridOn = withGrid.querySelectorAll('line').length;
    expect(gridOn).toBe(3); // 3 y-ticks -> 3 lines
    cleanup();

    const { container: withoutGrid } = render(
      <RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid={false} interactive={false} />,
    );
    expect(withoutGrid.querySelectorAll('line')).toHaveLength(0);
  });

  it('renders title and subtitle, falling back to the locale copy', () => {
    const { container: fallback } = render(
      <RevenuePanel title="" subtitle="" defaultPeriod="month" showGrid interactive={false} />,
    );
    expect(fallback.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.revenuePanel.title`));
    expect(fallback.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.revenuePanel.subtitle`));
    cleanup();

    const { container: custom } = render(
      <RevenuePanel
        title="CA par mois"
        subtitle="Exercice en cours"
        defaultPeriod="month"
        showGrid
        interactive={false}
      />,
    );
    expect(custom.textContent).toContain('CA par mois');
    expect(custom.textContent).toContain('Exercice en cours');
  });
});

describe('rowsThatFit unit tests', () => {
  // The widget's own constants: the arithmetic is only meaningful against the
  // heights it actually declares.
  const ROW = TRANSACTION_ROW_HEIGHT_PX;
  const HEADER = TRANSACTION_HEADER_HEIGHT_PX;

  it('returns maxRows when not measured (height <= 0 or NaN)', () => {
    expect(rowsThatFit(0, ROW, HEADER, 5)).toBe(5);
    expect(rowsThatFit(-1, ROW, HEADER, 3)).toBe(3);
    expect(rowsThatFit(Number.NaN, ROW, HEADER, 7)).toBe(7);
  });

  it('returns 0 when usable < rowHeight', () => {
    expect(rowsThatFit(HEADER, ROW, HEADER, 5)).toBe(0); // no usable space
    expect(rowsThatFit(HEADER + ROW - 1, ROW, HEADER, 5)).toBe(0); // one pixel short
  });

  it('fits integer rows', () => {
    expect(rowsThatFit(HEADER + 2 * ROW, ROW, HEADER, 5)).toBe(2);
    expect(rowsThatFit(HEADER + 5 * ROW + (ROW - 1), ROW, HEADER, 10)).toBe(5); // partial row ignored
    expect(rowsThatFit(HEADER + 5 * ROW, ROW, HEADER, 10)).toBe(5); // exact fit
  });

  it('caps at maxRows', () => {
    expect(rowsThatFit(HEADER + 100 * ROW, ROW, HEADER, 3)).toBe(3);
  });

  it('tolerates a bogus rowHeight by falling back to the cap', () => {
    expect(rowsThatFit(500, 0, HEADER, 4)).toBe(4);
    expect(rowsThatFit(500, Number.NaN, HEADER, 4)).toBe(4);
  });
});

describe('recent transactions: row fitting and column hiding', () => {
  it('shows up to 5 rows at default (unmeasured)', () => {
    render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBe(1 + Math.min(5, MOCK_RECENT_TRANSACTIONS.length)); // header + rows
  });

  it('fewer rows when measured height is small (ResizeObserver stub)', () => {
    const observers: Array<{ cb: ResizeObserverCallback; target: Element | null }> = [];
    class MockRO {
      private readonly entry: { cb: ResizeObserverCallback; target: Element | null };
      constructor(cb: ResizeObserverCallback) {
        this.entry = { cb, target: null };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.target = target;
      }
      unobserve() {}
      disconnect() {}
    }
    global.ResizeObserver = MockRO;

    render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );

    const scroll = screen.getByTestId('transactions-scroll');
    // jsdom has no layout engine: offsetHeight is 0, so the widget renders its
    // declared 5 rows until a measurement arrives.
    expect(screen.getAllByRole('row')).toHaveLength(1 + 5);

    act(() => {
      observers.forEach((entry) =>
        entry.cb(
          [
            {
              contentRect: { width: 800, height: 100 },
              contentBoxSize: [{ inlineSize: 800, blockSize: 100 }],
              target: entry.target ?? scroll,
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        ),
      );
    });

    // height 100 - header 22 = 78; 78 / 26 = 3 complete rows.
    expect(screen.getAllByRole('row')).toHaveLength(1 + 3);
  });

  it('hides Articles column when width < breakpoint', () => {
    const observers: Array<{ cb: ResizeObserverCallback; target: Element | null }> = [];
    class MockRO {
      private readonly entry: { cb: ResizeObserverCallback; target: Element | null };
      constructor(cb: ResizeObserverCallback) {
        this.entry = { cb, target: null };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.target = target;
      }
      unobserve() {}
      disconnect() {}
    }
    global.ResizeObserver = MockRO;

    render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );
    const scroll = screen.getByTestId('transactions-scroll');
    act(() => {
      observers.forEach((entry) =>
        entry.cb(
          [
            {
              contentRect: { width: 400, height: 200 },
              contentBoxSize: [{ inlineSize: 400, blockSize: 200 }],
              target: entry.target ?? scroll,
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        ),
      );
    });
    expect(screen.queryByText(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.recentTransactions.columns.items`))).toBeNull();
  });

  it('formats amounts with currency and shows badge count', () => {
    render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );
    expect(screen.getByText('€45.80')).toBeInTheDocument();
    expect(screen.getByText(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.recentTransactions.salesCount`, { total: 5 }))).toBeInTheDocument();
  });
});

describe('revenue + transactions resist hostile text props', () => {
  const HOSTILE = '<img src=x onerror="alert(1)">';
  const LONG = 'A'.repeat(500);
  const RTL = 'مرحبا بالعالم';
  const EMOJI = '🍕🥖☕';

  it('renders an HTML-shaped title as inert text', () => {
    const { container: revenue } = render(
      <RevenuePanel title={HOSTILE} subtitle={HOSTILE} defaultPeriod="month" showGrid interactive={false} />,
    );
    expect(revenue.textContent).toContain(HOSTILE);
    expect(revenue.querySelector('img')).toBeNull();
    cleanup();

    const { container: table } = render(
      <RecentTransactions
        title={HOSTILE}
        subtitle={HOSTILE}
        maxRows={5}
        showPaymentPills
        currency="EUR"
        currencyPosition="before"
      />,
    );
    expect(table.textContent).toContain(HOSTILE);
    expect(table.querySelector('img')).toBeNull();
  });

  it('survives very long, RTL and emoji strings in title and subtitle', () => {
    for (const value of [LONG, RTL, EMOJI]) {
      const revenue = render(
        <RevenuePanel title={value} subtitle={value} defaultPeriod="month" showGrid interactive={false} />,
      );
      expect(revenue.container.textContent).toContain(value);
      revenue.unmount();

      const table = render(
        <RecentTransactions
          title={value}
          subtitle={value}
          maxRows={5}
          showPaymentPills
          currency="EUR"
          currencyPosition="before"
        />,
      );
      expect(table.container.textContent).toContain(value);
      table.unmount();
    }
  });

  it('places the currency after the amount when the brand says so', () => {
    render(
      <RecentTransactions
        title=""
        subtitle=""
        maxRows={1}
        showPaymentPills
        currency="€"
        currencyPosition="after"
      />,
    );
    expect(screen.getByText('45.80 €')).toBeInTheDocument();
  });
});
