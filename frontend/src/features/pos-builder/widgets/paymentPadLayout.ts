/**
 * Geometry maths for `payment-pad`.
 *
 * Lives in a `.ts` module (not the `.tsx` component) for the same reason as
 * `productGridLayout.ts`: exporting a plain function from a component module makes
 * react-refresh invalidate it on every edit and re-mount the widget, throwing away
 * its `ResizeObserver` and measured box. It is also pure, so the "hide the quick
 * actions first, then shrink the keys" rule can be tested directly rather than only
 * through the DOM.
 */

/**
 * Shortest measured card height at which the 2-column quick-action block still
 * fits above a usable keypad.
 *
 * The block is four rows of `h-11` (44px) plus gaps and padding (~200px), the
 * header is ~36px, the display ~32px, the operator row ~44px and four key rows
 * need at least 4 * 36 = 144px: ~456px. Rounded down to a threshold the reference
 * card (652px at the Sales layout's `h: 22`) clears comfortably.
 */
export const PAYMENT_PAD_QUICK_ACTIONS_MIN_PX = 420;

/** Touch-target floor for a keypad key; below this the key is not tappable. */
export const PAYMENT_PAD_KEY_MIN_PX = 36;

/** The reference key height (`POSSales.tsx:554-582`, `h-11` is 44px). */
export const PAYMENT_PAD_KEY_MAX_PX = 44;

/** Vertical gap between keypad rows, in px. Mirrors the CSS `gap`. */
export const PAYMENT_PAD_KEY_GAP_PX = 6;

/**
 * Whether the quick-action block still fits in a card of `heightPx`.
 *
 * An unmeasured box (height <= 0 or NaN) KEEPS the block: jsdom lays nothing out,
 * and on first paint the designed state is the full card, not the degraded one.
 * The block is the first thing dropped as the card shrinks; it is the least
 * essential and the most likely to be the cause of an overflow.
 */
export function quickActionsFit(heightPx: number): boolean {
  if (!Number.isFinite(heightPx) || heightPx <= 0) return true;
  return heightPx >= PAYMENT_PAD_QUICK_ACTIONS_MIN_PX;
}

/**
 * Height of one keypad key given the space the keypad block may occupy.
 *
 * Four rows must share `availableHeightPx` minus the `rows - 1` gaps. The result is
 * clamped to `[PAYMENT_PAD_KEY_MIN_PX, PAYMENT_PAD_KEY_MAX_PX]`: a key never grows
 * past the reference 44px, and never shrinks below the 36px touch floor (the card's
 * own `overflow: hidden` then clips rather than rendering an untappable key).
 *
 * Unmeasured input returns the max, the designed state.
 */
export function keyHeightFor(availableHeightPx: number, rows = 4): number {
  if (!Number.isFinite(availableHeightPx) || availableHeightPx <= 0 || rows < 1) {
    return PAYMENT_PAD_KEY_MAX_PX;
  }
  const raw = (availableHeightPx - PAYMENT_PAD_KEY_GAP_PX * (rows - 1)) / rows;
  return Math.max(
    PAYMENT_PAD_KEY_MIN_PX,
    Math.min(PAYMENT_PAD_KEY_MAX_PX, Math.floor(raw)),
  );
}
