import { describe, expect, it } from 'vitest';

import { canvasHeightFor, gapFor, GUTTER, ROW_HEIGHT } from './gridMetrics';

/**
 * Grid metrics.
 *
 * The row height moved from 44px to 22px so templates can address half-steps.
 * Two consequences are easy to break silently and are pinned here: the height of
 * a block of `h` rows, and the fact that the gutter — not the row height — is
 * what makes a block taller than `h * ROW_HEIGHT`.
 */
describe('grid metrics', () => {
  it('is a 22px row with an 8px gutter (30px pitch)', () => {
    expect(ROW_HEIGHT).toBe(22);
    expect(GUTTER).toBe(8);
    expect(ROW_HEIGHT + GUTTER).toBe(30);
  });

  it('sizes a block of h rows as 30h - 8 px', () => {
    for (const h of [1, 2, 13, 22]) {
      expect(canvasHeightFor(h)).toBe(30 * h - 8);
    }
  });

  it('gives the section-F Sales reference height for its span', () => {
    // Section F's Sales page stops at 22 rows: 30 * 22 - 8 = 652px.
    expect(canvasHeightFor(22)).toBe(652);
  });

  it('falls back to the default gutter for an undefined or unusable page gap', () => {
    expect(gapFor(undefined)).toBe(GUTTER);
    expect(gapFor(Number.NaN)).toBe(GUTTER);
    expect(gapFor(12)).toBe(12);
  });

  it('floors at one row so an empty page still renders a visible canvas', () => {
    expect(canvasHeightFor(0)).toBe(ROW_HEIGHT);
    expect(canvasHeightFor(-5)).toBe(ROW_HEIGHT);
  });
});
