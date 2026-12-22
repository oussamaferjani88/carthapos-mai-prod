import { createContext, useContext } from 'react';

import type {
  DemoBestSeller,
  DemoIntradayPoint,
  DemoRevenuePoint,
  DemoSale,
} from '../demo/demoData';
import {
  selectBestSellers,
  selectIntraday,
  selectInventory,
  selectKpis,
  selectRegister,
  selectRevenueSeries,
  selectSales,
  type DemoState,
} from '../demo/demoState';
import type { RevenuePeriod } from './mockData';

/**
 * The data-provider interface the Dashboard widgets read (KPI tiles, revenue panel,
 * ranked list, recent transactions, key-value cards, the greeting's till status).
 *
 * Two providers fill it:
 *  - the editor's demo: `DemoProvider` publishes `demoDashboardData(state)`, built
 *    from the demo selectors the widgets used before, so the Preview is unchanged;
 *  - the generated POS: its layout renderer publishes figures read from SQLite
 *    through read-only IPC handlers (`source: 'live'`).
 * With no provider at all (the edit canvas, the gallery) `useDashboardData()` is
 * `null` and each widget keeps its static reference picture.
 *
 * Money is integer cents throughout; widgets format it with `fromCents`. A `null`
 * field means "this POS has no source for it": the widget shows its empty state,
 * never a mock figure.
 */
export interface DashboardKpis {
  readonly revenueCents: number | null;
  readonly orders: number | null;
  readonly averageTicketCents: number | null;
  readonly profitCents: number | null;
  readonly clients: number | null;
  readonly lowStock: number | null;
  readonly covers: number | null;
  readonly tablesOpen: number | null;
  /** Revenue change vs the previous day, whole percent; `null` when not comparable. */
  readonly revenueChangePercent: number | null;
}

export interface DashboardInventory {
  readonly totalProducts: number | null;
  readonly valueCents: number | null;
  readonly lowStock: number | null;
  readonly outOfStock: number | null;
}

export interface DashboardRegister {
  readonly status: 'open' | 'closed';
  readonly openingFloatCents: number | null;
  readonly cashCents: number | null;
  readonly cardCents: number | null;
}

export interface DashboardData {
  readonly source: 'demo' | 'live';
  readonly kpis: DashboardKpis | null;
  readonly inventory: DashboardInventory | null;
  readonly register: DashboardRegister | null;
  readonly revenueSeries: Readonly<Record<RevenuePeriod, readonly DemoRevenuePoint[] | null>> | null;
  readonly intraday: readonly DemoIntradayPoint[] | null;
  readonly bestSellers: readonly DemoBestSeller[] | null;
  readonly recentTransactions: readonly DemoSale[] | null;
}

export const DashboardDataContext = createContext<DashboardData | null>(null);

/** The figures the Dashboard widgets draw, or `null` with no provider mounted. */
export function useDashboardData(): DashboardData | null {
  return useContext(DashboardDataContext);
}

/** Shown in place of a figure the provider has no source for. */
export const EMPTY_VALUE = '—';

/** The demo provider's figures: exactly what the widgets derived from the demo state. */
export function demoDashboardData(state: DemoState): DashboardData {
  const kpis = selectKpis(state);
  const inventory = selectInventory(state);
  const register = selectRegister(state);
  const week = selectRevenueSeries(state, 'week');
  const last = week[week.length - 1]?.valueCents ?? 0;
  const previous = week[week.length - 2]?.valueCents ?? 0;
  return {
    source: 'demo',
    kpis: {
      revenueCents: kpis.revenueCents,
      orders: kpis.orders,
      averageTicketCents: kpis.averageTicketCents,
      profitCents: kpis.profitCents,
      clients: kpis.clients,
      lowStock: kpis.lowStock,
      covers: kpis.covers,
      tablesOpen: kpis.tablesOpen,
      revenueChangePercent: previous > 0 ? Math.round(((last - previous) / previous) * 100) : 0,
    },
    inventory,
    register: {
      status: register.status,
      openingFloatCents: register.openingFloatCents,
      cashCents: register.cashCents,
      cardCents: register.cardCents,
    },
    revenueSeries: {
      today: selectRevenueSeries(state, 'today'),
      week,
      month: selectRevenueSeries(state, 'month'),
      year: selectRevenueSeries(state, 'year'),
    },
    intraday: selectIntraday(state),
    bestSellers: selectBestSellers(state),
    recentTransactions: selectSales(state),
  };
}
