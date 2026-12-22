import type { Breakpoint } from '../../contract/breakpoints';
import { BREAKPOINT_COLUMNS } from '../../contract/breakpoints';
import type { Placement } from '../../contract/layoutDocument';

import { FRAME_PADDING, GRID_GAP, ROW_HEIGHT } from './gridMetrics';

/**
 * Pixel geometry for the grid, derived ONCE and shared by both renderers.
 *
 * WHY THIS FILE EXISTS. The canvas has two renderers: the preview is a CSS grid,
 * the editor positions cards absolutely. They must put a box at the SAME pixel position,
 * or "what you arrange is not what the client sees" — which is the one thing a
 * WYSIWYG builder may not get wrong.
 *
 * So the metrics are declared once, here, and both renderers (and the generated till) are
 * configured from these numbers.
 */

/** Everything both renderers need to agree on. */
export interface CanvasMetrics {
  readonly cols: number;
  readonly rowHeight: number;
  readonly margin: readonly [number, number];
  readonly containerPadding: readonly [number, number];
  /** Infinite: the canvas grows to fit the content, it is never scroll-clipped. */
  readonly maxRows: number;
}

/**
 * The single source of the canvas metrics.
 *
 * `containerPadding` equals `FRAME_PADDING` rather than the gutter so the first
 * column starts inside the frame's border with a consistent inset.
 *
 * `gap` defaults to `GRID_GAP`, which is every page's value unless it overrode it.
 * The parameter is what keeps that override honest: the editor reads
 * `margin` and the CSS grid with `gap`, and those two only agree if BOTH come from
 * this one call. Passing the gap in per renderer is exactly the drift this file
 * exists to prevent, which is why it is a parameter here and not read at the call
 * site.
 */
export function metricsFor(breakpoint: Breakpoint, gap: number = GRID_GAP, rowHeight: number = ROW_HEIGHT): CanvasMetrics {
  return {
    cols: BREAKPOINT_COLUMNS[breakpoint],
    rowHeight,
    margin: [gap, gap],
    containerPadding: [FRAME_PADDING, FRAME_PADDING],
    maxRows: Number.POSITIVE_INFINITY,
  };
}

/**
 * Width of one column, in px, given the container's inner width.
 *
 * The container width already excludes its
 * own padding, and the `cols - 1` gaps between columns (not `cols`) are removed.
 */
export function columnWidthPx(containerWidth: number, metrics: CanvasMetrics): number {
  const [marginX] = metrics.margin;
  const padding = metrics.containerPadding;
  const usable = containerWidth - padding[0] * 2;
  return (usable - marginX * (metrics.cols - 1)) / metrics.cols;
}

/** A box in pixels, matching what a card's style needs. */
export interface PixelBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The pixel box for a placement.
 *
 * Offsets are ROUNDED, so a 1/3-pixel difference cannot make an
 * editor box and a preview box drift apart by a hair at 150% zoom.
 */
export function pixelBoxFor(
  placement: Placement,
  metrics: CanvasMetrics,
  containerWidth: number,
): PixelBox {
  const columnWidth = columnWidthPx(containerWidth, metrics);
  const [marginX, marginY] = metrics.margin;

  return {
    left: Math.round(columnWidth * placement.x + marginX * placement.x + metrics.containerPadding[0]),
    top: Math.round(
      metrics.rowHeight * placement.y + marginY * placement.y + metrics.containerPadding[1],
    ),
    // `w - 1` gaps inside a box `w` columns wide: there are no gutters at the edges.
    width: Math.round(columnWidth * placement.w + marginX * (placement.w - 1)),
    height: Math.round(
      metrics.rowHeight * placement.h + marginY * (placement.h - 1),
    ),
  };
}

/** Total height the grid content needs, in px, including its bottom padding. */
export function contentHeightFor(rows: number, metrics: CanvasMetrics): number {
  const [marginY] = metrics.margin;
  const height = rows * metrics.rowHeight + Math.max(0, rows - 1) * marginY;
  return height + metrics.containerPadding[1] * 2;
}

/** Largest `y + h` across the placements, i.e. the number of rows in use. */
export function usedRows(placements: readonly Placement[]): number {
  return placements.reduce((max, placement) => Math.max(max, placement.y + placement.h), 0);
}

/** Measure the scale actually applied between screen and the grid container. */
export function measureScale(rectWidth: number, offsetWidth: number, fallback: number): number {
  if (!offsetWidth || offsetWidth <= 0 || !rectWidth || rectWidth <= 0) return fallback;
  const s = rectWidth / offsetWidth;
  if (!Number.isFinite(s) || s <= 0) return fallback;
  return s;
}
