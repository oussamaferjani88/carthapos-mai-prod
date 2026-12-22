import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EMPTY_VALUE, useDashboardData } from '../dashboardData';
import { KPI_METRIC_SAMPLE, kpiMetricFromData, metricLabelKey } from '../dashboardLive';
import { MOCK_KPIS } from '../mockData';
import type { KpiTileProps } from '../KpiTile';
import { withCurrency } from '../../demo/money';

/** Shown outside the preview, where there is no series to compare. */
const STATIC_TREND_PERCENT = 12;

export interface KpiFigure {
  readonly label: string;
  /** The figure with its currency, as drawn. */
  readonly value: string;
  /** Day-over-day change of the revenue series, in percent. */
  readonly percent: number;
  /** "+12% vs hier", translated. */
  readonly trend: string;
  /** False when a live provider has no comparison for this metric: draw no delta. */
  readonly showTrend: boolean;
}

/**
 * What a KPI tile variant draws, resolved exactly as the classic tile resolves it:
 * the authored label/value, then the live metric, then the sample. The trend
 * compares the last two days of the demo's revenue series (a fixed +12% with no
 * demo), so the variants show it only when `showDelta` is on.
 */
export function useKpiFigure({
  index = 0,
  label = '',
  value = '',
  metric = '',
  isCurrency = false,
  currency = 'EUR',
  currencyPosition = 'before',
}: KpiTileProps): KpiFigure {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const live = data?.source === 'live';
  const tile = MOCK_KPIS[index] ?? MOCK_KPIS[0]!;
  const resolvedLabel = label !== '' ? label : t(metric !== '' ? metricLabelKey(metric) : tile.labelKey);
  const metricValue = metric === '' ? '' : data ? kpiMetricFromData(metric, data) : KPI_METRIC_SAMPLE[metric];
  // With a live provider an unbound tile shows the empty mark, never the reference figure:
  // a typed value is a design sample ('Familles 3'), not this POS's figure, so the bound
  // metric wins and a tile with none shows the empty mark. The editor is unchanged.
  const resolvedValue = live
    ? metricValue !== '' ? metricValue : EMPTY_VALUE
    : value !== '' ? value : metricValue !== '' ? metricValue : tile.value;
  const shown = isCurrency && resolvedValue !== EMPTY_VALUE
    ? withCurrency(String(resolvedValue), currency, currencyPosition)
    : resolvedValue;

  // The demo compares the last two days of its revenue series; a live provider gives
  // the real revenue change, and only for the revenue tile; no provider, a fixed +12%.
  const change = data ? (live && metric !== 'revenue' ? null : (data.kpis?.revenueChangePercent ?? null)) : STATIC_TREND_PERCENT;
  const percent = change ?? 0;
  const trend = t('widgets.variants.vsYesterday', { delta: `${percent >= 0 ? '+' : ''}${percent}%` });
  return { label: resolvedLabel, value: shown, percent, trend, showTrend: change !== null };
}
