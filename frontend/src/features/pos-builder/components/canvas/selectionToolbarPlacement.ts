/** Gap between the selection and the toolbar, and the toolbar's own height. */
const OFFSET = 8;
const HEIGHT = 36;
/** Kept this far from the viewport's edges when clamped. */
const MARGIN = 8;

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface ToolbarPlacement {
  readonly left: number;
  readonly top: number;
  readonly side: 'above' | 'below';
}

/**
 * Where the toolbar goes, in the container's coordinates: centred above the
 * selection, below it when there is no room above, and clamped so it never leaves
 * the visible canvas. Pure, so the arithmetic is tested without a layout engine.
 */
export function placeToolbar(selection: Rect, container: Rect, width: number): ToolbarPlacement {
  const containerWidth = container.right - container.left;
  const containerHeight = container.bottom - container.top;
  const centre = (selection.left + selection.right) / 2 - container.left;
  const left = Math.min(
    Math.max(MARGIN, centre - width / 2),
    Math.max(MARGIN, containerWidth - width - MARGIN),
  );
  const above = selection.top - container.top - OFFSET - HEIGHT;
  if (above >= MARGIN) return { left, top: above, side: 'above' };
  const below = selection.bottom - container.top + OFFSET;
  const top = Math.min(Math.max(MARGIN, below), Math.max(MARGIN, containerHeight - HEIGHT - MARGIN));
  return { left, top, side: 'below' };
}
