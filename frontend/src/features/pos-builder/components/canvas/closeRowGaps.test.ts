import { describe, expect, it } from 'vitest';

import { closeRowGaps } from './closeRowGaps';

const row = [
  { id: 'families', x: 0, y: 0, w: 6, h: 3 },
  { id: 'search', x: 6, y: 0, w: 3, h: 3 },
  { id: 'ticket', x: 9, y: 0, w: 3, h: 22 },
];

describe('closeRowGaps', () => {
  it('gives an absent block\'s room to its left neighbour on the same rows', () => {
    const shown = closeRowGaps(row, (box) => box.id !== 'search');
    expect(shown.map((box) => [box.id, box.x, box.w])).toEqual([['families', 0, 9], ['ticket', 9, 3]]);
  });

  it('changes nothing when everything is shown, or when no neighbour has the same rows', () => {
    expect(closeRowGaps(row, () => true)).toEqual(row);
    expect(closeRowGaps(row, (box) => box.id !== 'ticket').map((box) => box.w)).toEqual([6, 3]);
  });
});
