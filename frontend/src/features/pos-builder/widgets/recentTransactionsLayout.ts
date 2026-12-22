/**
 * Row-fitting maths for `recent-transactions`.
 *
 * WHY THIS IS A PURE MODULE. A table that fits whole rows into a box has to know
 * how many rows the box's measured height can hold WITHOUT clipping one half-way.
 * CSS cannot express "the largest integer count of 26px rows that fits" on its own:
 * `overflow: hidden` clips the last row mid-height, and a scrollbar is a control the
 * widget is explicitly not allowed to grow. So the component measures its own height
 * (jsdom has no layout engine, so the measurement cannot drive a jsdom assertion) and
 * delegates the arithmetic here, where it is unit-tested against the boundaries.
 *
 * Kept in a `.ts` module next to `productGridLayout.ts` for the same reason: the
 * maths and the component that uses it can be reviewed and tested independently.
 */

/** Height of one transaction row, in px. Set on each `<tr>` so the maths holds. */
export const TRANSACTION_ROW_HEIGHT_PX = 26;

/** Height of the table's header row, in px. Reserved before any data row. */
export const TRANSACTION_HEADER_HEIGHT_PX = 22;

/**
 * Below this box width the `Articles` column is dropped. 420px is the width at
 * which five columns of `text-xs` stop fitting without truncating every cell.
 */
export const TRANSACTION_COLUMN_BREAKPOINT_PX = 420;

/**
 * How many data rows fit completely inside `height`.
 *
 * `height <= 0` (and any non-finite value) means "not measured yet", and is treated
 * as the declared cap rather than zero: an unmeasured box — jsdom, a server pass, a
 * browser without `ResizeObserver` — must show the designer's intent, not an empty
 * table. A measured box then floors the division, so a partial row is never shown.
 */
export function rowsThatFit(
  height: number,
  rowHeight: number,
  headerHeight: number,
  maxRows: number,
): number {
  const cap = Math.max(0, Math.floor(Number.isFinite(maxRows) ? maxRows : 0));
  if (!Number.isFinite(height) || height <= 0) return cap;
  if (!Number.isFinite(rowHeight) || rowHeight <= 0) return cap;

  const usable = height - Math.max(0, headerHeight);
  if (usable < rowHeight) return 0;
  return Math.min(cap, Math.floor(usable / rowHeight));
}
