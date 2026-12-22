import { useDashboardData } from './dashboardData';
import { MOCK_REVENUE_SERIES, type RevenuePeriod } from './mockData';

export interface RevenuePoint {
  readonly labelKey: string;
  /** A magnitude in currency units (the demo's cents divided by 100). */
  readonly value: number;
}

/**
 * The revenue panel's points for one window: the data provider's series (the
 * demo's, where a sale moves the last point, or the POS's from SQLite), the mock
 * series with no provider. A provider without that series gives no points (the
 * empty chart), never the mock. Shared by the classic bars and the `area` variant
 * so both always draw the same figures.
 */
export function useRevenuePoints(period: RevenuePeriod): readonly RevenuePoint[] {
  const data = useDashboardData();
  if (!data) return MOCK_REVENUE_SERIES[period];
  return (data.revenueSeries?.[period] ?? []).map((point) => ({ labelKey: point.labelKey, value: point.valueCents / 100 }));
}
