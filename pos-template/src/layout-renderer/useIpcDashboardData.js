/**
 */
import { useEffect, useState } from 'react';

const PERIODS = ['today', 'week', 'month', 'year'];
const LIST_LIMIT = 10;
/** Refresh interval: the Dashboard follows new sales without a reload. */
export const DASHBOARD_REFRESH_MS = 30000;

export const EMPTY_LIVE_DASHBOARD = Object.freeze({
  source: 'live',
  kpis: null,
  inventory: null,
  register: null,
  revenueSeries: null,
  intraday: null,
  bestSellers: null,
  recentTransactions: null,
});

async function call(api, name, ...args) {
  if (!api || typeof api[name] !== 'function') return null;
  try {
    const value = await api[name](...args);
    return value === undefined ? null : value;
  } catch (error) {
    console.warn(`[layout-renderer] ${name} unavailable:`, error?.message || error);
    return null;
  }
}

/** One snapshot from the IPC API (exported for tests). */
export async function loadDashboardData(api) {
  const [kpis, inventory, register, intraday, bestSellers, recentTransactions, ...series] = await Promise.all([
    call(api, 'dashboardKpis'),
    call(api, 'dashboardInventory'),
    call(api, 'dashboardRegister'),
    call(api, 'dashboardIntraday'),
    call(api, 'dashboardBestSellers', LIST_LIMIT),
    call(api, 'dashboardRecentTransactions', LIST_LIMIT),
    ...PERIODS.map((period) => call(api, 'dashboardRevenueSeries', period)),
  ]);
  const revenueSeries = series.every((points) => points === null)
    ? null
    : Object.fromEntries(PERIODS.map((period, index) => [period, series[index]]));
  return { source: 'live', kpis, inventory, register, revenueSeries, intraday, bestSellers, recentTransactions };
}

/** The live snapshot, refreshed every DASHBOARD_REFRESH_MS while mounted. */
export function useIpcDashboardData(api = typeof window === 'undefined' ? undefined : window.electronAPI) {
  const [data, setData] = useState(EMPTY_LIVE_DASHBOARD);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => loadDashboardData(api).then((next) => { if (!cancelled) setData(next); });
    refresh();
    const timer = setInterval(refresh, DASHBOARD_REFRESH_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [api]);
  return data;
}
