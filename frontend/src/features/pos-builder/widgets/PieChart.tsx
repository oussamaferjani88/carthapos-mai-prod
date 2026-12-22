import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { MOCK_PIE_CHARTS, PIE_CHART_COLORS, type PieChartDatasetKey } from './mockData';
import { EmptyState } from './primitives';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';

/**
 * `pie-chart` — a donut chart plus legend, the shape of
 * `pos-template/src/pages/Reports.jsx`'s Dashboard-tab "Catégories" and
 * "Modes de Paiement" cards. `dataset` picks which of `MOCK_PIE_CHARTS`' two
 * payloads to show, the same `key-value-card` trick as every other generic
 * widget this phase has built.
 *
 * NO CHARTING LIBRARY, same rule as `revenue-panel`: the ring is drawn with
 * the standard stacked-`<circle>`/`stroke-dasharray` donut recipe (a 36×36
 * viewBox, radius chosen so the circumference is ~100 units, one unit per
 * percentage point) rather than pulling `recharts` into this lazily-loaded
 * feature just for two widgets.
 */

export interface PieChartProps {
  readonly title: string;
  readonly dataset: PieChartDatasetKey;
}

/** Radius whose circumference is ~100, so a slice's dasharray IS its percentage. */
const RADIUS = 15.9155;
const CENTER = 18;

export function PieChart({ title, dataset }: PieChartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const slices = MOCK_PIE_CHARTS[dataset];
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const heading = title.trim() || t('widgets.pieChart.name');

  let cumulative = 0;
  const arcs = slices.map((slice, index) => {
    const pct = total > 0 ? (slice.value / total) * 100 : 0;
    const arc = { pct, offset: -cumulative, color: PIE_CHART_COLORS[index % PIE_CHART_COLORS.length]! };
    cumulative += pct;
    return arc;
  });

  const summary = `${heading}: ${slices.map((slice) => `${slice.label} ${slice.value}`).join(', ')}`;

  return (
    <div
      aria-label={heading}
      data-testid="pie-chart"
      data-pie-dataset={dataset}
      className="flex flex-col overflow-hidden"
      style={cardStyle({
        height: '100%',
        padding: 'calc(var(--pb-pad) / 2)',
        gap: 'calc(var(--pb-gap) / 2)',
      })}
    >
      {title ? (
        <strong
          className="shrink-0 truncate"
          style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)' }}
        >
          {title}
        </strong>
      ) : null}

      {total === 0 ? (
        <EmptyState label={t('widgets.pieChart.empty')} />
      ) : (
        <div className="flex min-h-0 flex-1 items-center overflow-hidden" style={{ gap: 'var(--pb-gap)' }}>
          <svg
            role="img"
            aria-label={summary}
            data-testid="pie-chart-ring"
            viewBox={`0 0 ${CENTER * 2} ${CENTER * 2}`}
            className="shrink-0"
            style={{ width: '42%', maxWidth: 140, minWidth: 48 }}
          >
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS}
              fill="none"
              stroke="color-mix(in srgb, var(--pb-muted) 16%, transparent)"
              strokeWidth={5}
            />
            <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
              {arcs.map((arc, index) => (
                <circle
                  key={index}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={5}
                  strokeDasharray={`${arc.pct} ${100 - arc.pct}`}
                  strokeDashoffset={arc.offset}
                />
              ))}
            </g>
          </svg>

          <ul className="flex min-w-0 flex-1 flex-col overflow-hidden" style={{ gap: 3 }}>
            {slices.map((slice, index) => (
              <li key={slice.label} className="flex min-w-0 items-center" style={{ gap: 6 }}>
                <span
                  aria-hidden
                  className="shrink-0"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: PIE_CHART_COLORS[index % PIE_CHART_COLORS.length],
                  }}
                />
                <span className="min-w-0 flex-1 truncate" style={{ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.8)' }}>
                  {slice.label}
                </span>
                <span className="shrink-0" style={mutedTextStyle({ fontSize: 'calc(var(--pb-font-size) * 0.75)' })}>
                  {total > 0 ? Math.round((slice.value / total) * 100) : 0}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
