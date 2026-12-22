import { describe, expect, it } from 'vitest';

import { tabsThatOverflow } from './tabsThatOverflow';

describe('the tabs that do not fit on the line', () => {
  const widths = [100, 100, 100, 100, 100];

  it('keeps them all when there is room', () => {
    expect(tabsThatOverflow(widths, 500, 0)).toEqual([]);
  });

  it('takes the last ones off, leaving room for the « + N » button', () => {
    expect(tabsThatOverflow(widths, 499, 0)).toEqual([4]);
    expect(tabsThatOverflow(widths, 360, 0)).toEqual([3, 4]);
  });

  it('never takes off the open page', () => {
    expect(tabsThatOverflow(widths, 360, 4)).toEqual([2, 3]);
    expect(tabsThatOverflow(widths, 10, 2)).toEqual([0, 1, 3, 4]);
  });
});
