/** How many columns and rows a mosaic tile takes. */
export interface Span {
  readonly cols: number;
  readonly rows: number;
}

const ONE: Span = { cols: 1, rows: 1 };

/** `count` tiles over whole rows of `columns`: the last row's tiles widen to fill it. */
function filledRows(count: number, columns: number): Span[] {
  const last = count % columns;
  return Array.from({ length: count }, (_, index) => {
    const place = index - (count - last);
    if (last === 0 || place < 0) return ONE;
    const width = Math.floor(columns / last);
    return { cols: width + (place < columns % last ? 1 : 0), rows: 1 };
  });
}

/** The families: two large ones with small ones beside them, then full rows. Never a hole. */
export function familySpans(count: number, columns: number): readonly Span[] {
  const beside = (columns - 2) * 2;
  if (columns < 3 || count < 2 + beside) return filledRows(count, columns);
  return [
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
    ...Array.from({ length: beside }, () => ONE),
    ...filledRows(count - 2 - beside, columns),
  ];
}

/** The products: the first two large, a wide one beside them, the others even. */
export function productSpans(count: number, columns: number): readonly Span[] {
  const small = columns - 2;
  if (columns < 3 || count < 3 + small) return Array.from({ length: count }, () => ONE);
  return Array.from({ length: count }, (_, index) => (index < 2 ? { cols: 1, rows: 2 } : index === 2 + small ? { cols: small, rows: 1 } : ONE));
}
