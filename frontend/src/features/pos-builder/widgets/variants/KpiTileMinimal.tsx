import { cardStyle, figureSize, mutedTextStyle, truncateStyle } from '../styles';
import type { KpiTileProps } from '../KpiTile';
import { useKpiFigure } from './kpiFigure';
import { useLowTile } from './KpiTileLow';

/**
 * `kpi-tile` / `minimal`: a small muted label, a large number, and (with
 * `showDelta`) a small delta in the success or danger colour. No icon box, no
 * tint: the figure is the whole tile.
 */
export function KpiTileMinimal(props: KpiTileProps) {
  const { label, value, percent, trend, showTrend } = useKpiFigure(props);
  const { ref, low, deltaFits } = useLowTile(label, value);
  const align = props.align === 'right' ? 'end' : props.align === 'center' ? 'center' : 'start';
  return (
    <div ref={ref} className="min-w-0" style={{ height: '100%' }}>
      {low ?? (
        <article
          aria-label={props.showDelta && showTrend ? `${label}: ${value}, ${trend}` : `${label}: ${value}`}
          data-pb-variant="minimal"
          className="flex min-w-0 flex-col justify-center"
          style={{ ...cardStyle({ padding: 16 }), gap: 8, height: '100%', textAlign: align }}
        >
          <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12, fontWeight: 500 })}>{label}</span>
          <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: figureSize(value, 28, 36), lineHeight: 1.1, fontWeight: 600 }}>
            {value}
          </strong>
          {props.showDelta && showTrend && deltaFits ? (
            <span
              className="tabular-nums"
              style={{ ...truncateStyle, fontSize: 12, fontWeight: 500, color: percent >= 0 ? 'var(--pb-success)' : 'var(--pb-danger)' }}
            >
              {trend}
            </span>
          ) : null}
        </article>
      )}
    </div>
  );
}
