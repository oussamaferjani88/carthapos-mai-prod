import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import i18n from 'i18next';

import { createEmptyDocument } from '../contract/emptyDocument';
import { applyDesign } from '../designs/applyDesign';
import { designById } from '../designs/registry';
import { createInitialDemoState, selectBestSellers, selectInventory, selectKpis, selectRegister, selectRevenueSeries, selectSales } from '../demo/demoState';
import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../i18n/register';
import { DashboardDataContext, demoDashboardData, EMPTY_VALUE, type DashboardData } from './dashboardData';
import { kpiMetricFromData, keyValueRowsFromData, transactionsFromData } from './dashboardLive';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * The Dashboard widgets' data-provider interface: the demo provider publishes the
 * demo selectors' figures unchanged; a live (POS) provider's figures are drawn as
 * given and a missing one shows the empty state, never a reference figure; with no
 * provider the widgets keep their static reference picture.
 */

beforeAll(() => registerBuilderI18n());
afterEach(() => cleanup());

const doc = applyDesign(createEmptyDocument(), designById('tuiles')!);
const dashboard = doc.pages.find((page) => page.pageId === 'dashboard')!;

function renderDashboard(data: DashboardData | null) {
  const widgets = dashboard.instances.map((instance) => (
    <div key={instance.instanceId} data-testid={`box-${instance.instanceId}`} style={{ width: 600, height: 400 }}>
      <WidgetRenderer instance={instance} tokens={doc.tokens} mode="light" enabled label={instance.type} disabledLabel="off" interactive />
    </div>
  ));
  return render(data ? <DashboardDataContext.Provider value={data}>{widgets}</DashboardDataContext.Provider> : <>{widgets}</>);
}

const text = (container: HTMLElement, id: string) => container.querySelector(`[data-testid="box-${id}"]`)?.textContent ?? '';

const LIVE: DashboardData = {
  source: 'live',
  kpis: {
    revenueCents: 48250,
    orders: 7,
    averageTicketCents: 6893,
    profitCents: 19125,
    clients: 3,
    lowStock: 2,
    covers: null,
    tablesOpen: null,
    revenueChangePercent: 25,
  },
  inventory: { totalProducts: 12, valueCents: 154000, lowStock: 2, outOfStock: 1 },
  register: { status: 'closed', openingFloatCents: null, cashCents: null, cardCents: null },
  revenueSeries: {
    today: [{ labelKey: 'mock.hour8', valueCents: 1200 }, { labelKey: 'mock.hour10', valueCents: 47050 }],
    week: [{ labelKey: 'mock.dayMon', valueCents: 48250 }],
    month: [{ labelKey: 'mock.monthJan', valueCents: 48250 }],
    year: [{ labelKey: 'mock.monthJan', valueCents: 48250 }],
  },
  intraday: [],
  bestSellers: [{ id: 'p7', name: 'Pain au chocolat', sold: 9, revenueCents: 1350 }],
  recentTransactions: [{ id: '#41', time: '10:05', items: 3, payment: 'card', amountCents: 1890 }],
};

const NOTHING: DashboardData = {
  source: 'live',
  kpis: null,
  inventory: null,
  register: null,
  revenueSeries: null,
  intraday: null,
  bestSellers: [],
  recentTransactions: [],
};

// Figures that only exist in the static reference picture (mockData / KPI samples).
const MOCK_ONLY = ['1247.50', '312.80', '54.24', 'Café Arabica', '45.80', '+12%', '18420.00'];

describe('demo provider', () => {
  it('publishes exactly the demo selectors’ figures', () => {
    const state = createInitialDemoState('dashboard');
    const data = demoDashboardData(state);
    const kpis = selectKpis(state);

    expect(data.source).toBe('demo');
    expect(data.kpis).toMatchObject({
      revenueCents: kpis.revenueCents,
      orders: kpis.orders,
      averageTicketCents: kpis.averageTicketCents,
      profitCents: kpis.profitCents,
      clients: kpis.clients,
      lowStock: kpis.lowStock,
      covers: kpis.covers,
      tablesOpen: kpis.tablesOpen,
    });
    expect(data.inventory).toEqual(selectInventory(state));
    expect(data.register).toEqual(selectRegister(state));
    expect(data.revenueSeries?.week).toBe(selectRevenueSeries(state, 'week'));
    expect(data.bestSellers).toBe(selectBestSellers(state));
    expect(data.recentTransactions).toBe(selectSales(state));
  });
});

describe('no provider (edit canvas, gallery)', () => {
  it('keeps the static reference picture', () => {
    const { container } = renderDashboard(null);
    expect(text(container, 'dashboard-kpi-revenus')).toContain('1247.50');
    expect(text(container, 'dashboard-meilleures-ventes')).toContain('Café Arabica');
    expect(container.querySelector('[data-testid="ranked-list-empty"]')).toBeNull();
  });
});

describe('live provider (generated POS)', () => {
  it('draws the provider’s figures, its delta and its rows', () => {
    const { container } = renderDashboard(LIVE);

    expect(text(container, 'dashboard-kpi-revenus')).toContain('482.50 DT');
    expect(text(container, 'dashboard-kpi-revenus')).toContain('+25%');
    expect(text(container, 'dashboard-kpi-commandes')).toContain('7');
    expect(text(container, 'dashboard-kpi-ticket')).toContain('68.93 DT');
    expect(text(container, 'dashboard-kpi-profit')).toContain('191.25 DT');
    expect(text(container, 'dashboard-meilleures-ventes')).toContain('Pain au chocolat');
    expect(text(container, 'dashboard-transactions')).toContain('#41');
    expect(text(container, 'dashboard-transactions')).toContain('18.90 DT');
    expect(text(container, 'dashboard-inventaire')).toContain('1540.00');
    // The till is closed: the pill and the greeting say so.
    expect(text(container, 'dashboard-caisse')).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.keyValueCard.tillClosed`));
    expect(text(container, 'dashboard-greeting')).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.greetingHeader.tillClosed`));
    for (const figure of MOCK_ONLY) expect(container.textContent).not.toContain(figure);
  });

  it('shows the empty state for everything it has no source for, never a reference figure', () => {
    const { container } = renderDashboard(NOTHING);

    for (const id of ['dashboard-kpi-revenus', 'dashboard-kpi-commandes', 'dashboard-kpi-ticket', 'dashboard-kpi-profit']) {
      expect(text(container, id)).toContain(EMPTY_VALUE);
    }
    expect(container.querySelector('[data-testid="ranked-list-empty"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="recent-transactions-empty"]')).not.toBeNull();
    expect(text(container, 'dashboard-sante')).toContain(EMPTY_VALUE);
    for (const figure of MOCK_ONLY) expect(container.textContent).not.toContain(figure);
  });

  it('maps fields to figures in one place: cents to fixed two decimals, null to the empty mark', () => {
    expect(kpiMetricFromData('revenue', LIVE)).toBe('482.50');
    expect(kpiMetricFromData('covers', LIVE)).toBe(EMPTY_VALUE);
    expect(kpiMetricFromData('stockValue', LIVE)).toBe('1540.00');
    expect(keyValueRowsFromData('register', LIVE).map((row) => row.value)).toEqual([EMPTY_VALUE, EMPTY_VALUE, '7']);
    expect(transactionsFromData(LIVE)).toEqual([{ id: '#41', time: '10:05', items: 3, payment: 'card', amount: '18.90' }]);
    expect(transactionsFromData(NOTHING)).toEqual([]);
  });
});
