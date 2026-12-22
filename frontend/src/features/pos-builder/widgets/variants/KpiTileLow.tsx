import type { ReactElement, RefObject } from 'react';

import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { useMeasuredBox } from '../useMeasuredBox';

/** Under this height a 28px figure below its label is cut in half. */
const LOW = 80;
/** Under this one there is no room for a line below the figure (« +12 % vs hier »). */
const ROOM_FOR_DELTA = 112;

/**
 * A tile too low for a label above a large figure (the two-row tiles at the top of
 * Stocks and Rapports): label on the left, figure on the right, both whole.
 */
export function useLowTile(label: string, value: string): { readonly ref: RefObject<HTMLDivElement>; readonly low: ReactElement | null; readonly deltaFits: boolean } {
  const { ref, height, measured } = useMeasuredBox<HTMLDivElement>();
  const deltaFits = !measured || height >= ROOM_FOR_DELTA;
  if (!measured || height >= LOW) return { ref, low: null, deltaFits };
  return {
    ref,
    deltaFits,
    low: (
      <article
        aria-label={`${label}: ${value}`}
        data-pb-variant="low"
        className="flex min-w-0 items-center justify-between"
        style={{ ...cardStyle({ padding: '0 16px' }), gap: 10, height: '100%' }}
      >
        <span style={mutedTextStyle({ ...truncateStyle, fontSize: 14, fontWeight: 500 })}>{label}</span>
        <strong className="shrink-0 tabular-nums" style={{ fontSize: 20, lineHeight: 1.1, fontWeight: 700 }}>{value}</strong>
      </article>
    ),
  };
}
