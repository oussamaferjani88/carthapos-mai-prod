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
 * edge when there is no barcode search beside it. Shared by the Preview and the POS.
 */
export function closeRowGaps<T extends Box>(placements: readonly T[], shown: (placement: T) => boolean): readonly T[] {
  let kept = placements.filter(shown);
  const absent = placements.filter((placement) => !shown(placement)).sort((a, b) => a.x - b.x);
  for (const hole of absent) {
    kept = kept.map((box) =>
      box.y === hole.y && box.h === hole.h && box.x + box.w === hole.x ? { ...box, w: box.w + hole.w } : box,
    );
  }
  return kept;
}
