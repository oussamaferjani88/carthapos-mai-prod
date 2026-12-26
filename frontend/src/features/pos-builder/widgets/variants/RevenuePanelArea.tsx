import { useEffect, useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { RevenuePeriod } from '../mockData';
import type { RevenuePanelProps } from '../RevenuePanel';
import { useRevenuePoints } from '../revenueSeries';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { chartPoints, nearestIndex, smoothArea, smoothLine } from './chartMath';

const PERIODS: readonly { readonly value: RevenuePeriod; readonly labelKey: string }[] = [
  { value: 'today', labelKey: 'mock.periodToday' },
  { value: 'week', labelKey: 'mock.periodWeek' },
  { value: 'month', labelKey: 'mock.periodMonth' },
  { value: 'year', labelKey: 'mock.periodYear' },
];

/**
 * `revenue-panel` / `area`: the same revenue series as the classic bars, drawn as
 * a smooth area with a soft gradient, light grid lines and the period tabs.
 *
 * Inline SVG in a stretched 0..100 viewBox (strokes stay 1.5px with
 * `vector-effect`), axis text in HTML. Hovering, or focusing the chart and using
 * the arrow keys, picks the NEAREST point: a guide line, a dot and a tooltip with
 * its label and value. Like the classic panel, the tabs switch the window only on
 * the preview canvas (`interactive`).
 */
export function RevenuePanelArea({ title, subtitle, defaultPeriod, showGrid, interactive }: RevenuePanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [selected, setSelected] = useState<RevenuePeriod>(defaultPeriod);
  const [active, setActive] = useState<number | null>(null);
  const gradientId = useId();

  useEffect(() => {
    setSelected(defaultPeriod);
  }, [defaultPeriod]);

  const period = interactive ? selected : defaultPeriod;
  const series = useRevenuePoints(period);
  const values = series.map((point) => point.value);
  const points = chartPoints(values, { fromZero: true, inset: 6 });
  const max = Math.max(0, ...values);
  const heading = title.trim() || t('widgets.revenuePanel.title');
  const sub = subtitle.trim() || t('widgets.revenuePanel.subtitle');
  const format = (value: number) => value.toFixed(2);
  const summary = `${t('widgets.revenuePanel.chartLabel')}: ${series.map((point) => `${t(point.labelKey)} ${format(point.value)}`).join(', ')}`;
  const shown = active !== null && active < series.length ? active : null;

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    setActive(nearestIndex((event.clientX - box.left) / box.width, series.length));
  };
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const from = shown ?? (event.key === 'ArrowLeft' ? series.length : -1);
    setActive(Math.max(0, Math.min(series.length - 1, from + (event.key === 'ArrowRight' ? 1 : -1))));
  };

  return (
    <div
      aria-label={t('widgets.revenuePanel.name')}
      data-pb-variant="area"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <header className="flex min-w-0 shrink-0 items-start justify-between" style={{ gap: 16 }}>
        <div className="flex min-w-0 flex-col">
          <span style={{ ...truncateStyle, fontWeight: 600 }}>{heading}</span>
          <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>{sub}</span>
        </div>
        <div role="group" aria-label={t('widgets.revenuePanel.title')} className="flex shrink-0 items-center" style={{ gap: 16 }}>
          {PERIODS.map((option) => {
            const on = option.value === period;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                data-testid={`revenue-area-period-${option.value}`}
                onClick={interactive ? () => setSelected(option.value) : undefined}
                style={{
                  padding: '2px 0',
                  border: 'none',
                  borderBottom: `2px solid ${on ? 'var(--pb-primary)' : 'transparent'}`,
                  background: 'transparent',
                  color: on ? 'var(--pb-text)' : 'var(--pb-muted)',
                  fontSize: 12,
                  fontWeight: on ? 600 : 500,
                  fontFamily: 'inherit',
                  cursor: interactive ? 'pointer' : 'default',
                }}
              >
                {t(option.labelKey)}
              </button>
            );
          })}
        </div>
      </header>

      {/* Time runs left to right on a chart, in Arabic too. */}
      <div dir="ltr" className="flex min-h-0 flex-1" style={{ gap: 8 }}>
        <div className="flex shrink-0 flex-col justify-between tabular-nums" aria-hidden style={mutedTextStyle({ fontSize: 10, padding: '2px 0 18px' })}>
          <span>{Math.round(max)}</span>
          <span>{Math.round(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col" style={{ gap: 4 }}>
          <div
            role="img"
            tabIndex={0}
            aria-label={summary}
            data-testid="revenue-area-chart"
            onPointerMove={pick}
            onPointerLeave={() => setActive(null)}
            onKeyDown={step}
            onBlur={() => setActive(null)}
            className="relative min-h-0 flex-1"
            style={{ outlineOffset: 2 }}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--pb-primary)" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="var(--pb-primary)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {showGrid
                ? [6, 50, 94].map((y) => (
                    <line key={y} x1={0} x2={100} y1={y} y2={y} stroke="var(--pb-border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  ))
                : null}
              <path data-testid="revenue-area-fill" d={smoothArea(points)} fill={`url(#${gradientId})`} />
              <path d={smoothLine(points)} fill="none" stroke="var(--pb-primary-text, var(--pb-primary))" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              {shown !== null ? (
                <line
                  x1={points[shown]!.x}
                  x2={points[shown]!.x}
                  y1={0}
                  y2={100}
                  stroke="var(--pb-muted)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>
            {shown !== null ? (
              <>
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    left: `${points[shown]!.x}%`,
                    top: `${points[shown]!.y}%`,
                    width: 10,
                    height: 10,
                    marginLeft: -5,
                    marginTop: -5,
                    borderRadius: 999,
                    background: 'var(--pb-surface)',
                    border: '2px solid var(--pb-primary)',
                  }}
                />
                <span
                  role="status"
                  data-testid="revenue-area-tooltip"
                  className="tabular-nums"
                  style={{
                    position: 'absolute',
                    left: `${Math.min(80, Math.max(0, points[shown]!.x - 10))}%`,
                    top: 0,
                    padding: '4px 8px',
                    borderRadius: 6,
                    background: 'var(--pb-text)',
                    color: 'var(--pb-surface)',
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                  }}
                >
                  {t(series[shown]!.labelKey)} · {format(series[shown]!.value)}
                </span>
              </>
            ) : null}
          </div>
          <div className="flex shrink-0 justify-between" aria-hidden style={mutedTextStyle({ fontSize: 10 })}>
            {series.map((point) => (
              <span key={point.labelKey}>{t(point.labelKey)}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
