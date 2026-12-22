import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../../i18n/register';
import { DEMO_BASELINE, DEMO_INTRADAY } from '../../demo/demoData';
import { DemoProvider } from '../../demo/DemoProvider';
import { useDemoDispatch } from '../../demo/demoContext';
import {
  createInitialDemoState,
  demoReducer,
  selectIntraday,
  selectKpis,
  type DemoAction,
} from '../../demo/demoState';
import { KPI_METRICS } from '../dashboardLive';
import { chartPoints, metricSparkline, nearestIndex, smoothArea, smoothLine } from './chartMath';
import { KeyValueCompact } from './KeyValueCompact';
import { KpiTileSparkline } from './KpiTileSparkline';
import { RecentTransactionsClean } from './RecentTransactionsClean';
import { RevenuePanelArea } from './RevenuePanelArea';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(() => 'id'), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => registerBuilderI18n());
afterEach(() => cleanup());

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

describe('intraday demo series', () => {
  it('adds up exactly to the seed totals, so no seed figure changed', () => {
    const sum = (key: 'revenueCents' | 'orders' | 'clients' | 'profitCents') =>
      DEMO_INTRADAY.reduce((total, point) => total + point[key], 0);
    expect(sum('revenueCents')).toBe(DEMO_BASELINE.revenueCents);
    expect(sum('orders')).toBe(DEMO_BASELINE.orders);
    expect(sum('clients')).toBe(DEMO_BASELINE.clients);
    expect(sum('profitCents')).toBe(DEMO_BASELINE.profitCents);
    expect(DEMO_INTRADAY.map((point) => point.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  });

  it('lands each sale in the last hour, once even when the bill is split', () => {
    const run = (...actions: DemoAction[]) => actions.reduce(demoReducer, createInitialDemoState('sales'));
    const paid = run({ type: 'cart/add', productId: 'p13' }, { type: 'pay/split', time: '18:10', parts: 2 });
    const last = selectIntraday(paid)[10]!;
    expect(last.revenueCents).toBe(7500 + 650);
    expect(last.orders).toBe(2);
    expect(selectIntraday(paid).slice(0, 10)).toEqual(DEMO_INTRADAY.slice(0, 10));
  });
});

describe('chart maths', () => {
  it('ends every sparkline on its KPI figure, before and after a sale', () => {
    const check = (state: ReturnType<typeof createInitialDemoState>) => {
      const kpis = selectKpis(state);
      const last = (metric: (typeof KPI_METRICS)[number]) => metricSparkline(metric, selectIntraday(state))!.at(-1);
      expect(last('revenue')).toBe(kpis.revenueCents);
      expect(last('orders')).toBe(kpis.orders);
      expect(last('clients')).toBe(kpis.clients);
      expect(last('profit')).toBe(kpis.profitCents);
      expect(last('averageTicket')).toBe(kpis.averageTicketCents);
    };
    const start = createInitialDemoState('sales');
    check(start);
    check(
      [{ type: 'cart/add', productId: 'p17' } as const, { type: 'pay/checkout', time: '18:20' } as const].reduce<typeof start>(
        demoReducer,
        start,
      ),
    );
  });

  it('draws no line for metrics with no time dimension', () => {
    for (const metric of ['lowStock', 'stockValue', 'covers', 'tablesOpen', ''] as const) {
      expect(metricSparkline(metric, DEMO_INTRADAY)).toBeNull();
    }
  });

  it('places points in the 0..100 box and keeps the smooth curve inside it', () => {
    const points = chartPoints([0, 10, 5, 20], { fromZero: true, inset: 5 });
    expect(points.map((point) => point.x)).toEqual([0, 100 / 3, 200 / 3, 100]);
    expect(points[0]!.y).toBe(95);
    expect(points[3]!.y).toBe(5);
    const numbers = smoothLine(points).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(numbers.every((value) => value >= 0 && value <= 100)).toBe(true);
    expect(smoothArea(points)).toMatch(/ L100,100 L0,100 Z$/);
    expect(smoothLine([])).toBe('');
  });

  it('picks the nearest point for a pointer position', () => {
    expect(nearestIndex(0, 7)).toBe(0);
    expect(nearestIndex(0.49, 7)).toBe(3);
    expect(nearestIndex(1.4, 7)).toBe(6);
    expect(nearestIndex(-1, 7)).toBe(0);
    expect(nearestIndex(0.5, 1)).toBe(0);
  });
});

let dispatchRef: ((action: DemoAction) => void) | null = null;
function Dispatch() {
  dispatchRef = useDemoDispatch();
  return null;
}
const sell = (productId: string) =>
  act(() => {
    dispatchRef!({ type: 'cart/add', productId });
    dispatchRef!({ type: 'pay/checkout', time: '18:30' });
    dispatchRef!({ type: 'receipt/close' });
  });

describe('kpi-tile / sparkline', () => {
  it('draws the day so far and lifts its last point after a sale', () => {
    render(
      <DemoProvider initialPageId="dashboard">
        <Dispatch />
        <KpiTileSparkline showDelta align="left" label="Revenus" metric="revenue" isCurrency />
      </DemoProvider>,
    );
    expect(screen.getByRole('article', { name: /^Revenus: €1247\.50, / })).toBeInTheDocument();
    expect(screen.getByTestId('kpi-sparkline')).toHaveAttribute('data-pb-last', '124750');
    sell('p13');
    expect(screen.getByTestId('kpi-sparkline')).toHaveAttribute('data-pb-last', '125400');
    expect(screen.getByRole('article', { name: /^Revenus: €1254\.00, / })).toBeInTheDocument();
  });

  it('shows no line for a metric without a day series, and no delta without showDelta', () => {
    render(<KpiTileSparkline showDelta={false} align="left" label="Stock" metric="stockValue" isCurrency />);
    expect(screen.queryByTestId('kpi-sparkline')).toBeNull();
    expect(screen.getByRole('article', { name: /^Stock: €[\d.]+$/ })).toBeInTheDocument();
  });
});

describe('revenue-panel / area', () => {
  function renderArea(interactive: boolean) {
    return render(
      <DemoProvider initialPageId="dashboard">
        <Dispatch />
        <div style={{ width: 600, height: 300 }}>
          <RevenuePanelArea title="" subtitle="" defaultPeriod="today" showGrid interactive={interactive} />
        </div>
      </DemoProvider>,
    );
  }

  it('shows the nearest point on hover, follows the arrow keys, and hides on leave', () => {
    renderArea(true);
    const chart = screen.getByTestId('revenue-area-chart');
    chart.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 200, right: 500, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
    expect(screen.queryByTestId('revenue-area-tooltip')).toBeNull();
    fireEvent.pointerMove(chart, { clientX: 499, clientY: 50 });
    const tooltip = screen.getByTestId('revenue-area-tooltip');
    // "today": six buckets, the last one is 18h.
    expect(tooltip.textContent).toContain(t('mock.hour18'));
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(screen.getByTestId('revenue-area-tooltip').textContent).toContain(t('mock.hour16'));
    fireEvent.pointerLeave(chart);
    expect(screen.queryByTestId('revenue-area-tooltip')).toBeNull();
    // Keyboard alone, from nothing: ArrowRight starts at the first point.
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(screen.getByTestId('revenue-area-tooltip').textContent).toContain(t('mock.hour8'));
    expect(chart).toHaveAttribute('tabindex', '0');
  });

  it('moves after a sale, and switches the window from the tabs only when interactive', () => {
    renderArea(true);
    const before = screen.getByTestId('revenue-area-fill').getAttribute('d');
    sell('p17');
    expect(screen.getByTestId('revenue-area-fill').getAttribute('d')).not.toBe(before);
    fireEvent.click(screen.getByTestId('revenue-area-period-week'));
    expect(screen.getByTestId('revenue-area-period-week')).toHaveAttribute('aria-pressed', 'true');
    cleanup();
    renderArea(false);
    fireEvent.click(screen.getByTestId('revenue-area-period-week'));
    expect(screen.getByTestId('revenue-area-period-today')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('recent-transactions / clean and key-value-card / compact', () => {
  it('lists the live sales with a payment dot and its name, newest first', () => {
    render(
      <DemoProvider initialPageId="dashboard">
        <Dispatch />
        <RecentTransactionsClean title="" subtitle="" maxRows={5} showPaymentPills={false} currency="EUR" currencyPosition="before" />
      </DemoProvider>,
    );
    expect(screen.getAllByTestId(/^transaction-clean-/)).toHaveLength(5);
    sell('p1');
    const first = screen.getAllByTestId(/^transaction-clean-/)[0]!;
    expect(first.textContent).toContain('#6');
    expect(first.textContent).toContain(t('widgets.recentTransactions.payment.cash'));
    expect(first.textContent).toContain('€2.50');
  });

  it('draws the same live rows as the classic card, with the status for the till', () => {
    render(
      <DemoProvider initialPageId="dashboard">
        <KeyValueCompact title="" variant="status" statusLabel="" source="register" />
      </DemoProvider>,
    );
    expect(screen.getByLabelText(t('widgets.keyValueCard.name')).textContent).toContain(t('widgets.keyValueCard.tillOpen'));
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
  });
});
