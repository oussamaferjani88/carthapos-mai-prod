import { DEFAULT_GUTTER_PX } from './tokens';

/**
 * Column maths for `product-grid`.
 *
 * It lives here rather than in `ProductGrid.tsx` because that file is a React
 * component module: exporting a plain function from it makes react-refresh
 * invalidate the module and re-mount the widget on every edit, which would also
 * throw away its `ResizeObserver` and its measured width. eslint's
 * `react-refresh/only-export-components` fails the build on the alternative.
 *
 * It is a separate module anyway because the maths is pure and worth testing
 * directly, at the minimum, the default and the widest box, rather than only
 * through the DOM.
 */

/**
 * Narrowest a single product card can be while its name and price stay readable.
 * 120px fits "Espresso" plus its price at the default 14px token; below that the
 * name truncates to a single glyph and the card stops communicating anything.
 */
export const PRODUCT_CARD_MIN_WIDTH_PX = 120;

/** Upper bound on columns, matching the registry's `columns` prop ceiling. */
export const PRODUCT_GRID_MAX_COLUMNS = 6;

/**
 * Gap used by the column maths. Must equal the CSS gap below, which reads
 * `--pb-gap`; `DEFAULT_GUTTER_PX` is the token's default and
 * `ProductGrid.test.tsx` pins them together so the JS and the stylesheet cannot
 * drift into computing a column count the CSS does not use.
 */
export const PRODUCT_GRID_GAP_PX = DEFAULT_GUTTER_PX;

export interface ColumnFitOptions {
  readonly minCardWidthPx?: number;
  readonly gapPx?: number;
  readonly maxColumns?: number;
}

/**
 * How many columns of `minCardWidthPx` fit in `widthPx`, accounting for the
 * `n - 1` gaps between them.
 *
 * Never returns 0: a 1-column grid is the honest answer for a box too narrow for
 * two, and it keeps the grid inside its own bounds instead of overflowing.
 */
export function columnsForWidth(widthPx: number, options: ColumnFitOptions = {}): number {
  const min = Math.max(1, options.minCardWidthPx ?? PRODUCT_CARD_MIN_WIDTH_PX);
  const gap = Math.max(0, options.gapPx ?? PRODUCT_GRID_GAP_PX);
  const max = Math.max(1, options.maxColumns ?? PRODUCT_GRID_MAX_COLUMNS);

  if (!Number.isFinite(widthPx) || widthPx <= 0) return 1;
  return Math.max(1, Math.min(max, Math.floor((widthPx + gap) / (min + gap))));
}

/** Designed height of one product card, including its image band and price row. */
export const PRODUCT_CARD_HEIGHT_PX = 96;

/**
 * How many whole card rows fit in `contentHeightPx`.
 *
 * The product grid NEVER slices a card: a box too short for another full row shows
 * one row fewer rather than a half-clipped row, exactly as `recent-transactions`
 * drops whole table rows. Returns `Infinity` for an unmeasured box (height <= 0 or
 * NaN), which callers read as "render everything" — jsdom lays nothing out, and the
 * designed state is the whole catalogue, not a single row.
 *
 * A bogus `rowHeightPx` (0 or NaN) is treated the same way, so a bad constant can
 * never collapse the grid to nothing.
 */
export function gridRowsThatFit(
  contentHeightPx: number,
  rowHeightPx: number = PRODUCT_CARD_HEIGHT_PX,
  gapPx: number = PRODUCT_GRID_GAP_PX,
): number {
  if (!Number.isFinite(contentHeightPx) || contentHeightPx <= 0) return Number.POSITIVE_INFINITY;
  if (!Number.isFinite(rowHeightPx) || rowHeightPx <= 0) return Number.POSITIVE_INFINITY;
  const gap = Number.isFinite(gapPx) && gapPx > 0 ? gapPx : 0;
  return Math.max(1, Math.floor((contentHeightPx + gap) / (rowHeightPx + gap)));
}
