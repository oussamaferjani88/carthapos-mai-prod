import { figures } from '../../demo/money';
import { useId } from 'react';

import { DEMO_INTRADAY } from '../../demo/demoData';
import { useDashboardData } from '../dashboardData';
import { cardStyle, figureSize, mutedTextStyle, truncateStyle } from '../styles';
import type { KpiTileProps } from '../KpiTile';
import { chartPoints, metricSparkline, smoothArea, smoothLine } from './chartMath';
import { useKpiFigure } from './kpiFigure';
import { useLowTile } from './KpiTileLow';

/**
 * `kpi-tile` / `sparkline`: a small-caps label, the figure in large quiet tabular
 * numbers, a delta chip (with `showDelta`) and a tiny sparkline of the metric's
 * day so far, hour by hour (`chartMath.metricSparkline`). The series comes from
 * the data provider's intraday points (the demo's, so a sale in Preview lifts its
 * last point, or the POS's); metrics with no time dimension, and a provider with
 * no intraday series, draw no line.
 */
export function KpiTileSparkline(props: KpiTileProps) {
  const { label, value, percent, trend, showTrend } = useKpiFigure(props);
  const { ref, low } = useLowTile(label, value);
  const data = useDashboardData();
  const gradientId = useId();
  const intraday = data ? data.intraday : DEMO_INTRADAY;
  const series = intraday ? metricSparkline(props.metric ?? '', intraday) : null;
  const points = series ? chartPoints(series) : [];
  const up = percent >= 0;

  return (
    <div ref={ref} className="min-w-0" style={{ height: '100%' }}>
      {low ?? (
        <article
          aria-label={props.showDelta && showTrend ? `${label}: ${value}, ${trend}` : `${label}: ${value}`}
          data-pb-variant="sparkline"
          className="flex min-w-0 flex-col"
          style={{ ...cardStyle({ padding: 16 }), gap: 8, height: '100%', overflow: 'hidden' }}
        >
          <span
            style={mutedTextStyle({ ...truncateStyle, fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' })}
          >
            {label}
          </span>
          <div className="flex min-w-0 items-baseline" style={{ gap: 8 }}>
            <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: figureSize(value, 28, showTrend && props.showDelta ? 98 : 36), lineHeight: 1.1, fontWeight: 500 }}>
              {value}
            </strong>
            {props.showDelta && showTrend ? (
              <span
                title={trend}
                className="shrink-0 tabular-nums"
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background: `color-mix(in srgb, var(${up ? '--pb-success' : '--pb-danger'}) 14%, var(--pb-surface))`,
                  color: `var(${up ? '--pb-success' : '--pb-danger'})`,
                }}
              >
                {figures(`${up ? '+' : ''}${percent}%`)}
              </span>
            ) : null}
          </div>
          {points.length > 1 ? (
            <svg
              aria-hidden
              data-testid="kpi-sparkline"
              data-pb-last={series![series!.length - 1]}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{ width: '100%', flex: '1 1 0', minHeight: 16, maxHeight: 48, marginTop: 'auto' }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--pb-primary)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--pb-primary)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={smoothArea(points)} fill={`url(#${gradientId})`} />
              <path d={smoothLine(points)} fill="none" stroke="var(--pb-primary-text, var(--pb-primary))" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </svg>
          ) : null}
        </article>
      )}
    </div>
  );
}
