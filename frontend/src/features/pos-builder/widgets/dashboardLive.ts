import { fromCents } from '../demo/money';
import type { DemoState } from '../demo/demoState';
import { demoDashboardData, EMPTY_VALUE, type DashboardData } from './dashboardData';
import { MOCK_KEY_VALUE_CARDS, MOCK_RECENT_TRANSACTIONS, type MockKeyValueRow, type MockTransaction } from './mockData';
import type { KeyValueVariant } from './KeyValueCard';

/**
 * The bridge between the Dashboard widgets and the live preview demo.
 *
 * WHY IT EXISTS. The statically authored dashboard carries fixed reference
 * figures (`1247.50`, `23`, …). With a demo mounted those figures become LIVE —
 * a sale moves revenue, a stock edit moves the inventory card — without any
 * widget knowing more than "if there is a demo, ask it". This module holds the
 * one place where a metric name is mapped onto demo selectors, so the widgets
 * stay presentational and the sample values (used with no demo) can never drift
 * from the seed: `KPI_METRIC_SAMPLE` is exactly `fromCents(seed)`.
 *
 * It imports only demo selectors and mock data, never the store or the document.
 */

/** The KPI metrics the dashboard tiles can bind to, in the reference row's order. */
export const KPI_METRICS = [
  'revenue',
  'orders',
  'averageTicket',
  'profit',
  'clients',
  'lowStock',
  'totalProducts',
  'outOfStock',
  'stockValue',
  'covers',
  'tablesOpen',
] as const;

export type KpiMetric = (typeof KPI_METRICS)[number];

/** The figure's own name: what a tile with no label of its own is called. */
export const metricLabelKey = (metric: KpiMetric): string => `mock.metric${metric[0]!.toUpperCase()}${metric.slice(1)}`;

/**
 * The no-demo figure for each metric — the reference day's values, raw (no
 * currency symbol): the tile's own `isCurrency` decides the symbol and position.
 */
export const KPI_METRIC_SAMPLE: Readonly<Record<KpiMetric, string>> = {
  revenue: '1247.50',
  orders: '23',
  averageTicket: '54.24',
  profit: '312.80',
  clients: '19',
  lowStock: '8',
  // Same reference figures as the Dashboard's "Inventaire" key-value card
  // (`MOCK_KEY_VALUE_CARDS['key-value']`), so an Inventory-page KPI tile and
  // that card never disagree with no demo mounted.
  totalProducts: '156',
  outOfStock: '3',
  stockValue: '18420.00',
  // Restaurant service: guests served and tables seated (the demo seed's figures).
  covers: '41',
  tablesOpen: '6',
};

/** A cents figure, or the empty mark when the provider has no source for it. */
function money(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? EMPTY_VALUE : fromCents(cents);
}

/** A count, or the empty mark when the provider has no source for it. */
function count(value: number | null | undefined): string {
  return value === null || value === undefined ? EMPTY_VALUE : String(value);
}

/** A metric's raw figure from a data provider (no currency symbol; the tile formats it). */
export function kpiMetricFromData(metric: KpiMetric, data: DashboardData): string {
  const kpis = data.kpis;
  const inventory = data.inventory;
  switch (metric) {
    case 'revenue':
      return money(kpis?.revenueCents);
    case 'orders':
      return count(kpis?.orders);
    case 'averageTicket':
      return money(kpis?.averageTicketCents);
    case 'profit':
      return money(kpis?.profitCents);
    case 'clients':
      return count(kpis?.clients);
    case 'lowStock':
      return count(kpis?.lowStock);
    case 'totalProducts':
      return count(inventory?.totalProducts);
    case 'outOfStock':
      return count(inventory?.outOfStock);
    case 'stockValue':
      return money(inventory?.valueCents);
    case 'covers':
      return count(kpis?.covers);
    case 'tablesOpen':
      return count(kpis?.tablesOpen);
  }
}

/** The live raw figure for a metric from the demo state (no currency symbol; the tile formats it). */
export function kpiMetricLive(metric: KpiMetric, state: DemoState): string {
  return kpiMetricFromData(metric, demoDashboardData(state));
}

export function kpiMetricValue(metric: KpiMetric, demo: DemoState | null): string {
  return demo ? kpiMetricLive(metric, demo) : KPI_METRIC_SAMPLE[metric];
}

/** The key-value cards that bind to a live source. */
export const KEY_VALUE_SOURCES = ['health', 'inventory', 'register'] as const;

export type KeyValueSource = (typeof KEY_VALUE_SOURCES)[number];

/**
 * The static preset a source paints with no demo: the source reuses a variant's
 * payload shape (labels, tones, icons), only the figures become live.
 */
export const KEY_VALUE_SOURCE_VARIANT: Readonly<Record<KeyValueSource, KeyValueVariant>> = {
  health: 'status-icon',
  inventory: 'key-value',
  register: 'status',
};

/**
 * The rows for a source from a data provider. The labels, tones and icons come from
 * the matching static preset so the preview and the canvas agree on everything but
 * the figure; a figure the provider has no source for shows the empty mark.
 */
export function keyValueRowsFromData(source: KeyValueSource, data: DashboardData): readonly MockKeyValueRow[] {
  const kpis = data.kpis;
  const inventory = data.inventory;
  const register = data.register;
  const takings =
    register && register.cashCents !== null && register.cardCents !== null
      ? register.cashCents + register.cardCents
      : null;

  const values: Readonly<Record<KeyValueSource, readonly string[]>> = {
    health: [money(kpis?.revenueCents), count(kpis?.lowStock), count(inventory?.outOfStock), money(kpis?.averageTicketCents)],
    inventory: [
      count(inventory?.totalProducts),
      money(inventory?.valueCents),
      count(inventory?.lowStock),
      count(inventory?.outOfStock),
    ],
    register: [money(register?.openingFloatCents), money(takings), count(kpis?.orders)],
  };

  const rows = MOCK_KEY_VALUE_CARDS[KEY_VALUE_SOURCE_VARIANT[source]].rows;
  return rows.map((row, index) => ({ ...row, value: values[source][index] ?? row.value }));
}

/**
 * The live rows for a source from the demo state. The labels, tones and icons come
 * from the matching static preset so the preview and the canvas agree on everything
 * but the figure.
 */
export function keyValueSourceRows(source: KeyValueSource, state: DemoState): readonly MockKeyValueRow[] {
  return keyValueRowsFromData(source, demoDashboardData(state));
}

/**
 * A KPI tile's delta from a LIVE provider: the revenue change vs the previous day.
 * Other metrics have no comparison source in the POS, so no delta is drawn (`null`);
 * the demo and the static canvas keep their reference delta.
 */
export function liveRevenueDelta(
  metric: KpiMetric | '',
  data: DashboardData,
): { readonly delta: string; readonly trend: 'up' | 'down' | 'flat' } | null {
  if (metric !== 'revenue') return null;
  const change = data.kpis?.revenueChangePercent;
  if (change === null || change === undefined) return null;
  return { delta: `${change > 0 ? '+' : ''}${change}%`, trend: change > 0 ? 'up' : change < 0 ? 'down' : 'flat' };
}

/**
 * A key-value card's rows: a bound source reads the data provider; with no provider
 * the preset's reference rows. A LIVE provider never shows reference figures, so an
 * unbound card keeps its labels with the empty mark.
 */
export function keyValueRowsFor(
  source: KeyValueSource | '',
  presetRows: readonly MockKeyValueRow[],
  data: DashboardData | null,
): readonly MockKeyValueRow[] {
  if (source !== '' && data) return keyValueRowsFromData(source, data);
  if (data?.source === 'live') return presetRows.map((row) => ({ ...row, value: EMPTY_VALUE }));
  return presetRows;
}

/** The till pill's i18n key for a LIVE provider (the real till state); `null` keeps the authored default. */
export function liveTillLabelKey(data: DashboardData | null): string | null {
  if (data?.source !== 'live') return null;
  return data.register?.status === 'open' ? 'widgets.keyValueCard.tillOpen' : 'widgets.keyValueCard.tillClosed';
}

/**
 * The recent-transactions rows: the data provider's sales, most recent first (the
 * provider orders them); with no provider the reference rows. A provider with no
 * sales gives no rows: the widget shows its empty line, never the reference rows.
 */
export function transactionsFromData(data: DashboardData | null): readonly MockTransaction[] {
  if (!data) return MOCK_RECENT_TRANSACTIONS;
  return (data.recentTransactions ?? []).map((sale) => ({
    id: sale.id,
    time: sale.time,
    items: sale.items,
    payment: sale.payment,
    amount: fromCents(sale.amountCents),
  }));
}
