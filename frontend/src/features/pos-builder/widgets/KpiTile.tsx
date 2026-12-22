import { TrendingDown, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { EMPTY_VALUE, useDashboardData } from './dashboardData';
import { KPI_METRIC_SAMPLE, kpiMetricFromData, liveRevenueDelta, type KpiMetric, metricLabelKey } from './dashboardLive';
import { iconFor, isKnownIcon } from './icons';
import { MOCK_KPIS } from './mockData';
import { cardStyle, figureSize, kpiTint, mutedTextStyle, type KpiTint } from './styles';
import { withCurrency } from '../demo/money';

/**
 * `kpi-tile` — one number, its label, its direction.
 *
 * Singleton-per-page in practice (the grid places them side by side), so this is
 * NOT flagged singleton: a dashboard wants three of these.
 *
 * The delta is a labelled word plus an icon, never a bare colour or a bare `+`:
 * an icon with `aria-hidden` next to an `sr-only` "up/down" is what makes the
 * direction legible at a glance and to a screen reader.
 *
 * At `minSize` (2 columns) the delta is dropped and the label truncates; the
 * value itself is the reason the widget exists and is never dropped.
 *
 * The dashboard reference tile (FIDELITY_SPEC.md §C.2) adds a 36px tinted icon
 * chip to the left and a fixed label/figure (optionally currency-formatted).
 * Those are all OPTIONAL: a document with none of them set keeps the original
 * single-column layout and mock metric, so `kpi-tile` evolves without forking
 * its content.
 */
export type KpiTileTone = 'primary' | 'secondary' | 'accent';

export interface KpiTileProps {
  readonly showDelta: boolean;
  readonly align: 'left' | 'center' | 'right';
  /** Colour role of the number itself. */
  readonly tone?: KpiTileTone;
  /** Which sample metric to preview; defaults to the first. */
  readonly index?: number;
  /** Lucide icon name for the leading chip; unknown/empty draws no glyph. */
  readonly icon?: string;
  /** Tint of the leading chip (FIDELITY_SPEC.md §A.1). */
  readonly tint?: KpiTint;
  /** Overrides the mock label when non-empty. */
  readonly label?: string;
  /** Overrides the mock figure when non-empty. */
  readonly value?: string;
  /**
   * Binds the tile to a live dashboard metric. With a demo mounted the figure
   * tracks the reducer; with none it shows the metric's reference sample. Takes
   * effect only when `value` is empty, so an authored figure still wins.
   */
  readonly metric?: KpiMetric | '';
  /** Format the figure with the brand currency. */
  readonly isCurrency?: boolean;
  /** Brand currency code, e.g. `EUR`. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

/** Role name -> the `--pb-*` variable that paints it. */
// The value is TEXT on the card: primary and secondary go through their text variants
// (`widgets/tokens.ts`), which differ from the raw colours on the dark palette only.
const TONE_VARS: Record<KpiTileTone, string> = {
  primary: 'var(--pb-primary-text, var(--pb-primary))',
  secondary: 'var(--pb-secondary-text, var(--pb-secondary))',
  accent: 'var(--pb-accent)',
};

function formatAmount(value: string, currency: string, position: 'before' | 'after'): string {
  return withCurrency(String(value), currency, position);
}

export function KpiTile({
  showDelta,
  align,
  tone = 'primary',
  index = 0,
  icon = '',
  tint = 'primary',
  label = '',
  value = '',
  metric = '',
  isCurrency = false,
  currency = 'EUR',
  currencyPosition = 'before',
}: KpiTileProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const live = data?.source === 'live';
  // The gallery places one tile per KPI, so the metric is chosen by index; the
  // canvas leaves it at the first. `noUncheckedIndexedAccess` means the fallback
  // is a real branch, not dead code.
  const tile = MOCK_KPIS[index] ?? MOCK_KPIS[0]!;
  const justify = align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end';
  // A live provider never shows the reference delta: the real revenue change, or none.
  const delta = data && live ? liveRevenueDelta(metric, data) : { delta: tile.delta, trend: tile.trend };
  const deltaColor =
    delta?.trend === 'up' ? 'var(--pb-success)' : delta?.trend === 'down' ? 'var(--pb-danger)' : 'var(--pb-muted)';
  const resolvedLabel = label !== '' ? label : t(metric !== '' ? metricLabelKey(metric) : tile.labelKey);
  const metricValue =
    metric === '' ? '' : data ? kpiMetricFromData(metric, data) : KPI_METRIC_SAMPLE[metric];
  // With a live provider an unbound tile shows the empty mark, never the reference figure:
  // a typed value is a design sample ('Familles 3'), not this POS's figure, so the bound
  // metric wins and a tile with none shows the empty mark. The editor is unchanged.
  const resolvedValue = live
    ? metricValue !== '' ? metricValue : EMPTY_VALUE
    : value !== '' ? value : metricValue !== '' ? metricValue : tile.value;
  const shownValue =
    isCurrency && resolvedValue !== EMPTY_VALUE ? formatAmount(resolvedValue, currency, currencyPosition) : resolvedValue;
  const Glyph = isKnownIcon(icon) ? iconFor(icon) : undefined;
  // The chip shows for any non-default tint OR a chosen glyph, so `tint` is
  // observable on its own even with no icon — an old document (empty icon,
  // `primary` tint) draws exactly the original tile.
  const chip = Glyph !== undefined || tint !== 'primary';
  const colors = kpiTint(tint);

  return (
    <article
      aria-label={`${resolvedLabel}: ${shownValue}`}
      style={{
        ...cardStyle(),
        display: 'flex',
        minWidth: 0,
        height: '100%',
        ...(chip
          ? { flexDirection: 'row', alignItems: 'center', gap: 8 }
          : { flexDirection: 'column', gap: 2, alignItems: justify }),
      }}
    >
      {chip ? (
        <span
          aria-hidden
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 'var(--pb-radius)',
            background: colors.bg,
            color: colors.fg,
          }}
        >
          {Glyph ? <Glyph style={{ width: 18, height: 18 }} /> : null}
        </span>
      ) : null}
      <div
        style={{
          display: 'flex',
          minWidth: 0,
          flexDirection: 'column',
          gap: 2,
          ...(chip
            ? { flex: '1 1 auto', alignItems: 'flex-start' }
            : { width: '100%', alignItems: justify }),
        }}
      >
        <span className="w-full truncate" style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.85)' }}>
          {resolvedLabel}
        </span>
        <strong
          className="w-full truncate"
          style={{
            color: TONE_VARS[tone],
            fontSize: `min(calc(var(--pb-font-size) * var(--pb-type-scale) * 1.5), ${figureSize(shownValue, 40, 72)})`,
            lineHeight: 1.1,
          }}
        >
          {shownValue}
        </strong>
        {showDelta && delta ? (
          <span
            className="hidden w-full truncate items-center gap-1 @[9rem]:inline-flex"
            style={{ color: deltaColor, fontSize: 'calc(var(--pb-font-size) * 0.8)' }}
          >
            {delta.trend === 'up' ? (
              <TrendingUp aria-hidden style={{ width: 12, height: 12, flexShrink: 0 }} />
            ) : null}
            {delta.trend === 'down' ? (
              <TrendingDown aria-hidden style={{ width: 12, height: 12, flexShrink: 0 }} />
            ) : null}
            <span className="truncate">{delta.delta}</span>
            <span className="sr-only"> {t(`widgets.kpiTile.trend.${delta.trend}`)}</span>
          </span>
        ) : null}
      </div>
    </article>
  );
}
