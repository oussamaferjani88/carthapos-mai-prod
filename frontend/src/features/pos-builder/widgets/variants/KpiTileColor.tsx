import { iconFor, isKnownIcon } from '../icons';
import { cardStyle, figureSize, kpiTint, mutedTextStyle, truncateStyle } from '../styles';
import type { KpiTileProps } from '../KpiTile';
import { useKpiFigure } from './kpiFigure';
import { useLowTile } from './KpiTileLow';

/** Two figures in colour: the whole card filled, and a coloured edge with the figure first. */

export function KpiTileSolid(props: KpiTileProps) {
  const { showDelta, icon = '', tint = 'primary' } = props;
  const { label, value, trend, showTrend } = useKpiFigure(props);
  const { ref, low, deltaFits } = useLowTile(label, value);
  const Glyph = isKnownIcon(icon) ? iconFor(icon) : undefined;
  const brand = tint === 'primary';
  return (
    <div ref={ref} className="min-w-0" style={{ height: '100%' }}>
      {low ?? (
        <article
          aria-label={`${label}: ${value}`}
          data-pb-variant="solid"
          className="relative flex min-w-0 flex-col justify-between overflow-hidden"
          style={{
            ...cardStyle({ padding: 14 }),
            height: '100%',
            borderColor: 'transparent',
            // Deep enough for white text, whatever the colour chosen.
            background: `var(--pb-fill, ${brand ? 'var(--pb-primary)' : `color-mix(in srgb, ${kpiTint(tint).fg} 60%, #0B1220)`})`,
            color: `var(--pb-on-fill, ${brand ? 'var(--pb-on-primary, #FFFFFF)' : '#FFFFFF'})`,
          }}
        >
          {Glyph ? (
            <Glyph aria-hidden style={{ position: 'absolute', insetBlockEnd: -14, insetInlineEnd: -10, width: 84, height: 84, opacity: 0.16 }} />
          ) : null}
          <span style={{ ...truncateStyle, fontSize: 13, fontWeight: 600 }}>{label}</span>
          <span className="flex min-w-0 flex-col" style={{ gap: 2 }}>
            <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: figureSize(value, 28, 32), lineHeight: 1.1, fontWeight: 800 }}>{value}</strong>
            {showDelta && showTrend && deltaFits ? <span style={{ ...truncateStyle, fontSize: 12, fontWeight: 600 }}>{trend}</span> : null}
          </span>
        </article>
      )}
    </div>
  );
}

export function KpiTileAccent(props: KpiTileProps) {
  const { showDelta, icon = '', tint = 'primary' } = props;
  const { label, value, percent, trend, showTrend } = useKpiFigure(props);
  const { ref, low, deltaFits } = useLowTile(label, value);
  const Glyph = isKnownIcon(icon) ? iconFor(icon) : undefined;
  const color = kpiTint(tint).fg;
  return (
    <div ref={ref} className="min-w-0" style={{ height: '100%' }}>
      {low ?? (
        <article
          aria-label={`${label}: ${value}`}
          data-pb-variant="accent"
          className="flex min-w-0 flex-col justify-center overflow-hidden"
          style={{ ...cardStyle({ padding: '12px 14px 12px 18px' }), gap: 3, height: '100%', boxShadow: `inset 6px 0 0 ${color}` }}
        >
          <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: figureSize(value, 26, 36), lineHeight: 1.1, fontWeight: 800 }}>{value}</strong>
          <span className="flex min-w-0 items-center" style={{ gap: 6 }}>
            {Glyph ? <Glyph aria-hidden style={{ width: 15, height: 15, flexShrink: 0, color }} /> : null}
            <span style={mutedTextStyle({ ...truncateStyle, fontSize: 13, fontWeight: 600 })}>{label}</span>
          </span>
          {showDelta && showTrend && deltaFits ? (
            <span style={{ ...truncateStyle, fontSize: 12, fontWeight: 600, color: percent >= 0 ? 'var(--pb-success)' : 'var(--pb-danger)' }}>{trend}</span>
          ) : null}
        </article>
      )}
    </div>
  );
}
