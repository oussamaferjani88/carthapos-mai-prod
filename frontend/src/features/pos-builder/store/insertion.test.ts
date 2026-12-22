import { describe, expect, it } from 'vitest';

import type { Placement } from '../contract/layoutDocument';

import { firstFreeSlot } from './insertion';

/**
 * `firstFreeSlot` is the pure placement math behind click-to-add: it answers
 * "where does the next widget land?" without building a placement, so the palette
 * can tell a real slot from a full page.
 */

const at = (x: number, y: number, w: number, h: number): Placement => ({
  instanceId: `p-${x}-${y}`,
  x,
  y,
  w,
  h,
});

describe('firstFreeSlot', () => {
  it('returns the origin of an empty page', () => {
    expect(firstFreeSlot([], { w: 3, h: 2 }, 12)).toEqual({ x: 0, y: 0 });
  });

  it('skips the occupied leading columns of the first row', () => {
    // A 3-wide box at x 0 leaves x 3 as the topmost-leftmost fit.
    expect(firstFreeSlot([at(0, 0, 3, 2)], { w: 3, h: 2 }, 12)).toEqual({ x: 3, y: 0 });
  });

  it('drops to the next row when the first row is full', () => {
    const full: Placement[] = [at(0, 0, 6, 2), at(6, 0, 6, 2)];
    expect(firstFreeSlot(full, { w: 3, h: 2 }, 12)).toEqual({ x: 0, y: 2 });
  });

  it('returns null when nothing fits, because the box is wider than the grid', () => {
    expect(firstFreeSlot([], { w: 13, h: 2 }, 12)).toBeNull();
  });

  it('parks below a full slab rather than returning null', () => {
    // The scan stops at the lowest occupied edge, where empty space begins, so a
    // full-grid slab pushes the box to y 4 instead of reporting "no room".
    expect(firstFreeSlot([at(0, 0, 12, 4)], { w: 2, h: 2 }, 12)).toEqual({ x: 0, y: 4 });
  });
});
