import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import type { RevenuePeriod } from './mockData';
import { useRevenuePoints } from './revenueSeries';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';

/**
 * `revenue-panel` — a bar chart of revenue over one of four windows.
 *
 * THE CHART IS INLINE SVG; NO CHARTING LIBRARY. The bars and grid live in an SVG
 * with `preserveAspectRatio="none"` and a `0 0 N 100` viewBox, so the drawing
 * stretches to its box without the layout engine having to measure anything. Axis
 * TEXT is NOT in that SVG: a stretched viewBox would also stretch glyphs, so the
 * tick values and the month labels are ordinary HTML next to the SVG. Finally, the
 * grid lines carry `vector-effect="non-scaling-stroke"` so they stay exactly 1px
 * tall no matter how far the viewBox is scaled — the alternative (a stroked line
 * whose thickness is a viewBox unit) turns into a wedge at large sizes.
 *
 * TABS ONLY WORK IN PREVIEW. The period buttons are `aria-pressed` in both modes
 * for the active window, but only flip the data when the widget was rendered as
 * `interactive` — i.e. on the preview canvas. In the editor the buttons are a
 * faithful picture of the configured `defaultPeriod`; letting a click rewrite the
 * chart would change the canvas under the operator's hands while they are editing,
 * and the change would not be part of the document.
 */
export interface RevenuePanelProps {
  readonly title: string;
  readonly subtitle: string;
  readonly defaultPeriod: RevenuePeriod;
  readonly showGrid: boolean;
  /** True only on the preview canvas; enables the period tabs (see module doc). */
  readonly interactive: boolean;
}

const PERIODS: readonly { readonly value: RevenuePeriod; readonly labelKey: string }[] = [
  { value: 'today', labelKey: 'mock.periodToday' },
  { value: 'week', labelKey: 'mock.periodWeek' },
  { value: 'month', labelKey: 'mock.periodMonth' },
  { value: 'year', labelKey: 'mock.periodYear' },
];

/** Plain thousands, no currency: the y-axis is a magnitude, not a price. */
function formatTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function RevenuePanel({ title, subtitle, defaultPeriod, showGrid, interactive }: RevenuePanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [selected, setSelected] = useState<RevenuePeriod>(defaultPeriod);

  useEffect(() => {
    setSelected(defaultPeriod);
  }, [defaultPeriod]);

  const period = interactive ? selected : defaultPeriod;
  const heading = title.trim() || t('widgets.revenuePanel.title');
  const sub = subtitle.trim() || t('widgets.revenuePanel.subtitle');
  // With a demo mounted the bars are the live series (in cents); the bars are a
  // magnitude, so the demo's cents divide straight into the mock's unit.
  const series = useRevenuePoints(period);
  const maxValue = series.reduce((max, point) => Math.max(max, point.value), 0) || 1;
  const ticks = [0, maxValue / 2, maxValue];
  const chartLabel = t('widgets.revenuePanel.chartLabel');
  const summary = `${chartLabel}: ${series
    .map((point) => `${t(point.labelKey)} ${point.value}`)
    .join(', ')}`;

  return (
    <div
      aria-label={t('widgets.revenuePanel.name')}
      style={{
        ...cardStyle(),
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: 'calc(var(--pb-gap) / 2)',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <header className="flex min-w-0 shrink-0 items-start justify-between" style={{ gap: 'var(--pb-gap)' }}>
        <div className="flex min-w-0 flex-col">
          <span
            className="truncate"
            style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.95)' }}
          >
            {heading}
          </span>
          <span
            className="truncate"
            style={mutedTextStyle({ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.7)' })}
          >
            {sub}
          </span>
        </div>

        <div
          role="group"
          aria-label={t('widgets.revenuePanel.title')}
          className="flex shrink-0 items-center"
          style={{
            gap: 2,
            padding: 2,
            borderRadius: 'var(--pb-radius)',
            background: 'color-mix(in srgb, var(--pb-muted) 14%, transparent)',
          }}
        >
          {PERIODS.map((option) => {
            const active = option.value === period;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={interactive ? () => setSelected(option.value) : undefined}
                style={{
                  border: 'none',
                  borderRadius: 'calc(var(--pb-radius) - 2px)',
                  padding: '2px 6px',
                  cursor: interactive ? 'pointer' : 'default',
                  fontWeight: active ? 600 : 500,
                  fontSize: 'calc(var(--pb-font-size) * 0.68)',
                  background: active ? 'var(--pb-surface)' : 'transparent',
                  color: active ? 'var(--pb-text)' : 'var(--pb-muted)',
                  boxShadow: active ? 'var(--pb-shadow)' : 'none',
                  fontFamily: 'inherit',
                }}
              >
                {t(option.labelKey)}
              </button>
            );
          })}
        </div>
      </header>

      {/* Time runs left to right on a chart, in Arabic too. */}
      <div dir="ltr" className="flex min-h-0 flex-1 flex-col">
        <div
          role="img"
          aria-label={summary}
          data-testid="revenue-chart"
          data-pb-period={period}
          data-pb-points={series.length}
          className="relative min-h-0 flex-1"
        >
          {ticks.map((tick, index) => (
            <span
              key={index}
              aria-hidden
              className="absolute tabular-nums"
              style={{
                left: 0,
                width: 28,
                paddingRight: 4,
                textAlign: 'right',
                top: `${(1 - tick / maxValue) * 100}%`,
                transform: 'translateY(-50%)',
                fontSize: 'calc(var(--pb-font-size) * 0.6)',
                color: 'var(--pb-muted)',
              }}
            >
              {formatTick(tick)}
            </span>
          ))}

          <div style={{ height: '100%', paddingLeft: 32 }}>
            <svg
              className="h-full w-full"
              viewBox={`0 0 ${series.length} 100`}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              {showGrid
                ? ticks.map((tick, index) => {
                    const y = 100 - (tick / maxValue) * 100;
                    return (
                      <line
                        key={index}
                        x1={0}
                        x2={series.length}
                        y1={y}
                        y2={y}
                        vectorEffect="non-scaling-stroke"
                        style={{ stroke: 'color-mix(in srgb, var(--pb-muted) 30%, transparent)', strokeWidth: 1 }}
                      />
                    );
                  })
                : null}

              {series.map((point, index) => {
                const barHeight = (point.value / maxValue) * 100;
                return (
                  <rect
                    key={index}
                    data-testid="revenue-bar"
                    x={index + 0.2}
                    y={100 - barHeight}
                    width={0.6}
                    height={barHeight}
                    rx={0.12}
                    style={{ fill: 'var(--pb-primary)' }}
                  />
                );
              })}
            </svg>
          </div>
        </div>

        <div
          aria-hidden
          className="flex shrink-0"
          style={{ paddingLeft: 32, fontSize: 'calc(var(--pb-font-size) * 0.6)', color: 'var(--pb-muted)' }}
        >
          {series.map((point, index) => (
            <span key={index} className="min-w-0 flex-1 truncate text-center">
              {t(point.labelKey)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
