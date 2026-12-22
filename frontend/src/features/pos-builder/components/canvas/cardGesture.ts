import type { CSSProperties } from 'react';

import { familyOf, type CellPoint, type Edge } from '../../store/sections';

import { columnWidthPx, type CanvasMetrics, type PixelBox } from './gridGeometry';

/** Pointer arithmetic for the canvas, in LOGICAL (unscaled) pixels. */
export interface PlaneGrid {
  readonly metrics: CanvasMetrics;
  readonly width: number;
}

/** A press becomes a drag after this many screen pixels, so a click never moves a card. */
export const DRAG_THRESHOLD = 5;

/** The (fractional) grid cell under a point of the plane. */
export function cellAt(
  point: { readonly left: number; readonly top: number },
  { metrics, width }: PlaneGrid,
): CellPoint {
  const column = columnWidthPx(width, metrics) + metrics.margin[0];
  const row = metrics.rowHeight + metrics.margin[1];
  return {
    x: column > 0 ? (point.left - metrics.containerPadding[0]) / column : 0,
    y: row > 0 ? (point.top - metrics.containerPadding[1]) / row : 0,
  };
}

/** Widths a card clicks into while its side is pulled: small, medium, large, full. */
const WIDTH_STOPS = { figure: [2, 3, 4, 6], card: [3, 4, 6, 8, 9, 12] } as const;

/** The widths worth naming for a card; a part of the sale screen can take any column. */
export function goodWidths(type: string | undefined, columns: number): readonly number[] {
  const family = familyOf(type);
  return family === 'sale' || family === 'header' || columns < 12
    ? Array.from({ length: columns }, (_, index) => index + 1)
    : WIDTH_STOPS[family];
}

/** The good width closest to the one the pointer asks for. The sale screen's parts stop at every column. */
export function snapWidth(type: string | undefined, width: number, columns: number, current: number): number {
  const family = familyOf(type);
  if (family === 'sale' || family === 'header' || columns < 12) {
    return Math.max(1, Math.min(columns, Math.round(width)));
  }
  return [...WIDTH_STOPS[family], current].reduce((best, stop) =>
    Math.abs(stop - width) < Math.abs(best - width) ? stop : best,
  );
}

/** Where the handles go: the borders that can be pulled, and the corner between two of them. */
export function handlesFor(edges: readonly Edge[]): readonly string[] {
  const x = edges.includes('e') ? 'e' : edges.includes('w') ? 'w' : '';
  const y = edges.includes('s') ? 's' : edges.includes('n') ? 'n' : '';
  return x && y ? [...edges, `${y}${x}`] : edges;
}

/** The first ancestor (excluding `node` itself) whose own box scrolls. */
export function nearestScrollableAncestor(node: HTMLElement): HTMLElement | null {
  let current = node.parentElement;
  while (current) {
    if (current.scrollHeight > current.clientHeight + 1) {
      const overflowY = getComputedStyle(current).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') return current;
    }
    current = current.parentElement;
  }
  return null;
}

/** How close to the edge of the frame a drag starts scrolling it, and how fast (screen px). */
const SCROLL_ZONE = 48;
const SCROLL_STEP = 12;

/** Scrolls the frame when a card is held near its top or bottom. True when it moved. */
export function scrollNearEdge(scroller: HTMLElement | null, clientY: number): boolean {
  if (!scroller) return false;
  const rect = scroller.getBoundingClientRect();
  const before = scroller.scrollTop;
  if (clientY < rect.top + SCROLL_ZONE) scroller.scrollTop -= SCROLL_STEP;
  else if (clientY > rect.bottom - SCROLL_ZONE) scroller.scrollTop += SCROLL_STEP;
  return scroller.scrollTop !== before;
}

export const translate = (left: number, top: number) => `translate(${left}px, ${top}px)`;

export function placeStyle(box: Pick<PixelBox, 'left' | 'top' | 'width' | 'height'>): CSSProperties {
  return { transform: translate(box.left, box.top), width: box.width, height: box.height };
}
