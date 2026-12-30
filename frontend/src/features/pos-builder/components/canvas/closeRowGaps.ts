interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The placements actually shown, with the holes of the absent blocks closed: when a block
 * is not on the page (its module is off, its role or hours do not match), the neighbour
 * on its left, on exactly the same rows, takes its room. The families' bar runs to the
 * edge when there is no barcode search beside it. With nobody on its left, the block right
 * below, as wide as the hole, rises into it. Shared by the Preview and the POS.
 */
export function closeRowGaps<T extends Box>(placements: readonly T[], shown: (placement: T) => boolean): readonly T[] {
  let kept = placements.filter(shown);
  const absent = placements.filter((placement) => !shown(placement)).sort((a, b) => a.x - b.x);
  for (const hole of absent) {
    const beside = (box: T) => box.y === hole.y && box.h === hole.h && box.x + box.w === hole.x;
    if (kept.some(beside)) kept = kept.map((box) => (beside(box) ? { ...box, w: box.w + hole.w } : box));
    else if (hole.y === 0) kept = kept.map((box) => (box.x === hole.x && box.w === hole.w && box.y === hole.h ? { ...box, y: 0, h: box.h + hole.h } : box));
  }
  return kept;
}
