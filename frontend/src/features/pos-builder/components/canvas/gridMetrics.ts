/**
 * Grid metrics for the STATIC canvas.
 *
 * These constants are the builder's answer to "where does the row height come
 * from". The page model in `contract/layoutDocument.ts` deliberately has no
 * `grid` field: a POS layout is a 12/8/4-column grid at a fixed row height, and
 * letting each page invent its own would mean every consumer — the canvas, the
 * future interactive grid, the generated POS renderer — would have to agree on
 * numbers nobody wrote down.
 *
 * They live here, next to the grid itself, and the geometry tests pin them so a
 * change to one without the other fails.
 *
 * The GAP is the one that varies. `GUTTER` below is the default every page gets; a
 * page may override it, and both renderers thread the page's value through
 * `metricsFor` so a non-default gap still lands in the same place in each.
 */
import { DEFAULT_GRID_GAP } from '../../contract/layoutDocument';

/**
 * Row height in px.
 *
 * A row is HALF the 44px touch target on purpose: it gives templates a finer
 * vertical unit (the block of `h` rows is `ROW_HEIGHT * h + GUTTER * (h - 1)`,
 * i.e. `30h - 8`), while `guardrails.MIN_TARGET_ROWS` derives the smallest span
 * whose block still clears 44px. At 22px that is 2 rows = 52px.
 */
export const ROW_HEIGHT = 22;

/** Default gutter between grid cells, in px. A page may override it. */
export const GUTTER = DEFAULT_GRID_GAP;

/** Horizontal padding of the canvas frame, in px. */
export const FRAME_PADDING = 16;

/** Default gap between widgets, in CSS grid terms (equal to {@link GUTTER}). */
export const GRID_GAP = GUTTER;

/**
 * Row height that fills a device frame's grid area, but NEVER below
 * {@link ROW_HEIGHT}.
 *
 * WHY THIS EXISTS. With a device frame mounted, a sparse page should stretch its
 * rows so the terminal looks full (`a 6-row page in a 684px area`), which is why
 * the canvases derive a row height from the grid area at all. But a page whose
 * natural height EXCEEDS the area — the Dashboard is 27 rows, `30·27 − 8 = 802px`
 * against a 684px area (`FIDELITY_SPEC.md` §F.2) — must NOT be squeezed: dividing
 * the area across 27 rows yields ~16px rows and the page silently stops matching
 * the reference.
 *
 * The floor is the whole rule: divide the area by the row count only when the
 * result is at least a real row, otherwise keep real rows and let the canvas grow
 * so the frame's `overflow-y-auto` scrolls it (F.2: "Dashboard scrolls, Sales
 * must not").
 */
export function fittedRowHeight(
  gridAreaHeight: number,
  rows: number,
  gap: number = GRID_GAP,
  padding: number = FRAME_PADDING,
  base: number = ROW_HEIGHT,
): number {
  if (rows <= 0) return base;
  const available = gridAreaHeight - padding * 2 - Math.max(0, rows - 1) * gap;
  const fit = Math.floor(available / rows);
  // An EXACT-FIT page (the Sales layouts are 22 rows, FIDELITY_SPEC F.3: "Sales
  // must not scroll") may shrink its rows to stay inside a shorter grid area — the
  // `top` shell takes 44px for its navigation bar — down to a floor that keeps
  // every widget usable. Taller pages (the Dashboard) keep real rows and scroll.
  if (rows <= EXACT_FIT_MAX_ROWS) return Math.max(MIN_FIT_ROW_HEIGHT, fit);
  return Math.max(base, fit);
}

/** Pages up to this many rows are laid out to fit the frame without scrolling. */
export const EXACT_FIT_MAX_ROWS = 22;

/** The smallest row an exact-fit page may shrink to (22 rows of it still fit 568px). */
export const MIN_FIT_ROW_HEIGHT = 18;

/**
 * Number of grid rows needed to hold a page's placements.
 *
 * `lowestBottomEdge` is the largest `y + h` on the page, and it is ALREADY a row
 * count: a placement at `y=0, h=3` occupies rows 0, 1 and 2, so the page needs
 * three rows. Passing a `y` instead under-counts by the height of the last row
 * and clips it, which is the kind of off-by-one that only shows up as a few
 * missing pixels.
 *
 * This used to add one, which gave every page a trailing empty row (one row plus
 * its gutter) taller than its content. Phase 4 never noticed because nothing compared the two
 * canvases; Phase 5 does, and the preview canvas and the RGL editor disagreed by
 * exactly one row. Both now call this, and `canvasGeometry.test.ts` pins the
 * agreement.
 *
 * Floored at one row so an empty page still renders a visible canvas instead of
 * collapsing to nothing.
 */
export function rowCountFor(lowestBottomEdge: number): number {
  return Math.max(1, lowestBottomEdge);
}

/**
 * Total pixel height of a canvas holding `rows` rows.
 *
 * Floored at one row: the arithmetic alone gives `-8` for zero rows, and a
 * negative `minHeight` is silently ignored by CSS, which leaves an empty canvas
 * with whatever height its content happens to take.
 */
export function canvasHeightFor(rows: number, gap: number = GRID_GAP, rowHeight: number = ROW_HEIGHT): number {
  return Math.max(rowHeight, rows * (rowHeight + gap) - gap);
}
/**
 * The gap a page actually uses.
 *
 * `undefined` is the common case — a page that never touched the setting — and must
 * resolve to the default rather than to `NaN` from `0 * undefined`.
 */
export function gapFor(pageGap: number | undefined): number {
  return typeof pageGap === 'number' && Number.isFinite(pageGap) ? pageGap : GRID_GAP;
}
