import type { WidgetType } from '../../contract/widgetTypes';

/**
 * The one piece of cross-component state a browser drag needs, and why it is not
 * in the store.
 *
 * THE PROBLEM. The widgets palette and the canvas are siblings, so they cannot
 * share props. The palette starts an HTML5 drag; the canvas must decide, while
 * the pointer is still moving, whether the widget being dragged can land here and
 * at what size. Both facts come from the drag session, and neither is document
 * state — no history entry, no `layoutDocument`, no undo.
 *
 * WHY NOT `dataTransfer`. The obvious channel is the drag's own data store, but
 * `getData` is only readable once the drop happens. During `dragover` Chrome
 * returns an empty string, so the canvas would have to fall back to a generic
 * 1x1 size and reject a 12-wide widget as too small on every single drag. The
 * palette therefore writes the type here at `dragstart` and still writes
 * `dataTransfer` for the drop itself.
 *
 * WHY A SUBSCRIPTION RATHER THAN A BARE MODULE VARIABLE. The canvas needs to
 * RE-RENDER when a drag starts, because `droppingItem`'s size is per widget type.
 * Reading a bare variable during render would give a stale size on the first
 * dragover of the next drag.
 *
 * The module is intentionally minimal and has no React dependency, so it can be
 * unit tested without a renderer.
 */

/**
 * MIME type the palette writes the widget type to.
 *
 * The bus, not this, is what the canvas reads mid-drag. This is still set because a
 * real `drop` event has readable `dataTransfer`, and because any future native drag
 * source — including one outside React — can publish the same type.
 */
export const PALETTE_DRAG_TYPE = 'application/x-pb-widget';

type Listener = (type: WidgetType | null) => void;

let current: WidgetType | null = null;
const listeners = new Set<Listener>();

/** The widget type currently being dragged, or `null` when no drag is active. */
export function paletteDragType(): WidgetType | null {
  return current;
}

/** Called by the palette on `dragstart`. Notifies subscribers synchronously. */
export function beginPaletteDrag(type: WidgetType): void {
  current = type;
  for (const listener of listeners) listener(type);
}

/**
 * Called by the palette on `dragend` — which fires whether the drop succeeded,
 * failed, or was cancelled with Escape, so it is the only reliable teardown.
 */
export function endPaletteDrag(): void {
  if (current === null) return;
  current = null;
  for (const listener of listeners) listener(null);
}

/** Subscribes to drag start/end. Returns the unsubscribe function. */
export function subscribePaletteDrag(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test-only. Drops every subscriber so one test cannot leak into the next. */
export function resetPaletteDrag(): void {
  current = null;
  listeners.clear();
}