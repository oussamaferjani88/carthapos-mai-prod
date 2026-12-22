import { TrendingDown, TrendingUp } from 'lucide-react';

import { iconFor, isKnownIcon } from '../icons';
import { cardStyle, figureSize, kpiTint, mutedTextStyle, truncateStyle } from '../styles';
import type { KpiTileProps } from '../KpiTile';
import { useKpiFigure } from './kpiFigure';
import { useLowTile } from './KpiTileLow';

/**
 * `kpi-tile` / `bold`: the figure at 28px, the icon in a solid colour circle, and
 * a trend line "+12% vs yesterday". The figure is resolved exactly as the classic
 * tile resolves it (authored value, then the live metric, then the sample); the
 * trend compares the last two days of the demo's revenue series, so it is drawn
 * only when `showDelta` is on (the designs turn it on for revenue alone).
 */
export function KpiTileBold(props: KpiTileProps) {
  const { showDelta, icon = '', tint = 'primary' } = props;
  const { label: resolvedLabel, value: shownValue, percent, trend, showTrend } = useKpiFigure(props);
  const { ref, low, deltaFits } = useLowTile(resolvedLabel, shownValue);
  const Glyph = isKnownIcon(icon) ? iconFor(icon) : undefined;
  const colors = kpiTint(tint);
  const up = percent >= 0;
  const TrendIcon = up ? TrendingUp : TrendingDown;

  return (
    <div ref={ref} className="min-w-0" style={{ height: '100%' }}>
      {low ?? (
        <article
          aria-label={showDelta && showTrend ? `${resolvedLabel}: ${shownValue}, ${trend}` : `${resolvedLabel}: ${shownValue}`}
          data-pb-variant="bold"
          className="flex min-w-0 items-center"
          style={{ ...cardStyle({ padding: 14 }), gap: 12, height: '100%', borderRadius: 'calc(var(--pb-radius) * 1.5)' }}
        >
          <span
            aria-hidden
            className="inline-flex shrink-0 items-center justify-center"
            style={{ width: 48, height: 48, borderRadius: 999, background: colors.fg, color: tint === 'primary' ? 'var(--pb-on-primary, #FFFFFF)' : '#FFFFFF' }}
          >
            {Glyph ? <Glyph style={{ width: 22, height: 22 }} /> : null}
          </span>
          <div className="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
            <span style={{ ...mutedTextStyle(), ...truncateStyle, fontSize: 13, fontWeight: 600 }}>{resolvedLabel}</span>
            <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: figureSize(shownValue, 28, 92), lineHeight: 1.05, fontWeight: 800 }}>
              {shownValue}
            </strong>
            {showDelta && showTrend && deltaFits ? (
              <span
                className="inline-flex min-w-0 items-center"
                style={{ gap: 4, fontSize: 12, fontWeight: 600, color: up ? 'var(--pb-success)' : 'var(--pb-danger)' }}
              >
                <TrendIcon aria-hidden style={{ width: 13, height: 13, flexShrink: 0 }} />
                <span style={truncateStyle}>{trend}</span>
              </span>
            ) : null}
          </div>
        </article>
      )}
    </div>
  );
}
