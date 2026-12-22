import type { Placement } from '../contract/layoutDocument';

/**
 * Copies `source` boxes onto `target`, narrowing them to fit.
 *
 * A 12-column desktop box copied onto the 4-column mobile grid is clamped to the
 * grid rather than rejected: the whole point of "copy the desktop layout to
 * mobile" is to get a usable starting point to adjust, not an error.
 */
export function copyPlacementsFor(
  source: readonly Placement[],
  columns: number,
): readonly Placement[] {
  return source.map((placement) => {
    const w = Math.min(placement.w, columns);
    return {
      ...placement,
      w,
      x: Math.min(placement.x, Math.max(0, columns - w)),
      maxW: placement.maxW === undefined ? undefined : Math.min(placement.maxW, columns),
    };
  });
}
