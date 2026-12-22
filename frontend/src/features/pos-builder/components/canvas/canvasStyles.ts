/**
 * The editable canvas's stylesheet.
 *
 * Every selector is prefixed with `[data-pb-canvas-root]` and the sheet is injected once
 * into `<head>`: the builder lives inside a portal that also shows the customer's own pages,
 * and a rule only applies below a canvas root, which exists while the builder is open.
 *
 * Kept as a string rather than a `.css` file so it travels inside the lazy builder chunk.
 */

/** The canvas root. Every rule below is scoped to this attribute. */
export const CANVAS_ROOT_ATTRIBUTE = 'data-pb-canvas-root';

/** Marker attribute on the injected `<style>` element, for idempotent insertion. */
export const CANVAS_STYLE_MARKER = 'data-pb-canvas-styles';

/** Prefix of every selector. */
const S = `[${CANVAS_ROOT_ATTRIBUTE}]`;

export const CANVAS_STYLESHEET = `
${S} .pb-zoom-plane {
  position: relative;
  transform-origin: top left;
}

/* A card. The slide is the whole feel of the canvas: cards move out of the way instead of
   jumping. The card in hand has none, it follows the pointer. */
${S} .pb-card {
  position: absolute;
  top: 0;
  left: 0;
  cursor: grab;
  outline: none;
  user-select: none;
  touch-action: pan-y;
  transition: transform 180ms cubic-bezier(0.2, 0, 0, 1), width 180ms cubic-bezier(0.2, 0, 0, 1),
    height 180ms cubic-bezier(0.2, 0, 0, 1);
}
${S} .pb-card-body {
  width: 100%;
  height: 100%;
}
${S} .pb-card img {
  pointer-events: none;
}
${S} .pb-card[data-pb-locked='true'] {
  cursor: default;
}
${S} .pb-card[data-pb-visibility='hidden'] > .pb-card-body {
  opacity: 0.5;
}
${S} .pb-card:focus-visible {
  box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #0F766E;
  border-radius: var(--pb-radius);
}
/* A finger on the selected card moves it; anywhere else it still scrolls the page. */
${S} .pb-card[data-pb-selected='true'],
${S} .pb-handle {
  touch-action: none;
}
${S} .pb-card[data-pb-held='move'] {
  z-index: 6;
  cursor: grabbing;
  transition: none;
  will-change: transform;
}
${S} .pb-card[data-pb-held='move'] > .pb-card-body {
  opacity: 0.94;
  border-radius: var(--pb-radius);
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.22);
}
${S} .pb-card[data-pb-held='resize'] {
  z-index: 5;
}
${S}[data-pb-gesture='move'] .pb-zoom-plane {
  cursor: grabbing;
}
@media (prefers-reduced-motion: reduce) {
  ${S} .pb-card {
    transition: none;
  }
}

/* Where the card will land. */
${S} .pb-landing {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  box-sizing: border-box;
  pointer-events: none;
  border: 2px dashed #0F766E;
  border-radius: var(--pb-radius);
  background: rgba(15, 118, 110, 0.1);
}
${S}[data-pb-gesture='add'] .pb-landing {
  z-index: 5;
}
${S}[data-pb-refused='true'] .pb-landing {
  border-color: #B45309;
  background: rgba(180, 83, 9, 0.08);
}

${S} .pb-selection {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  /* Editor chrome, not POS theme: teal with a white ring reads on any colour. */
  border: 2px solid #0F766E;
  box-shadow: 0 0 0 1px #ffffff, inset 0 0 0 1px #ffffff;
  border-radius: var(--pb-radius);
}
${S} .pb-hidden-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 4;
  padding: 2px 8px;
  border-radius: 999px;
  background: #1F2937;
  color: #ffffff;
  font-size: 11px;
  pointer-events: none;
}

/* Handles: the whole border can be pulled; a small bar shows where on the selected card. */
${S} .pb-handle {
  position: absolute;
  z-index: 5;
}
${S} .pb-handle[data-edge='e'],
${S} .pb-handle[data-edge='w'] {
  top: 0;
  bottom: 0;
  width: 14px;
  cursor: ew-resize;
}
${S} .pb-handle[data-edge='e'] { right: -7px; }
${S} .pb-handle[data-edge='w'] { left: -7px; }
${S} .pb-handle[data-edge='s'],
${S} .pb-handle[data-edge='n'] {
  left: 0;
  right: 0;
  height: 14px;
  cursor: ns-resize;
}
${S} .pb-handle[data-edge='s'] { bottom: -7px; }
${S} .pb-handle[data-edge='n'] { top: -7px; }
${S} .pb-handle[data-edge='se'],
${S} .pb-handle[data-edge='sw'],
${S} .pb-handle[data-edge='ne'],
${S} .pb-handle[data-edge='nw'] {
  width: 22px;
  height: 22px;
  z-index: 6;
}
${S} .pb-handle[data-edge='se'] { right: -11px; bottom: -11px; cursor: nwse-resize; }
${S} .pb-handle[data-edge='sw'] { left: -11px; bottom: -11px; cursor: nesw-resize; }
${S} .pb-handle[data-edge='ne'] { right: -11px; top: -11px; cursor: nesw-resize; }
${S} .pb-handle[data-edge='nw'] { left: -11px; top: -11px; cursor: nwse-resize; }
${S} .pb-card[data-pb-selected='true'] > .pb-handle::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  box-sizing: border-box;
  transform: translate(-50%, -50%);
  background: #ffffff;
  border: 2px solid #0F766E;
  border-radius: 999px;
  width: 12px;
  height: 12px;
}
${S} .pb-card[data-pb-selected='true'] > .pb-handle[data-edge='e']::after,
${S} .pb-card[data-pb-selected='true'] > .pb-handle[data-edge='w']::after {
  width: 8px;
  height: 28px;
  max-height: 50%;
}
${S} .pb-card[data-pb-selected='true'] > .pb-handle[data-edge='s']::after,
${S} .pb-card[data-pb-selected='true'] > .pb-handle[data-edge='n']::after {
  width: 28px;
  height: 8px;
}

/* Says why a card goes back to its place; stays in view on a page that scrolls. */
${S} .pb-canvas-hint {
  position: sticky;
  bottom: 16px;
  z-index: 8;
  width: fit-content;
  margin: 0 auto;
  padding: 6px 14px;
  border-radius: 999px;
  background: #1F2937;
  color: #ffffff;
  font-size: 13px;
  pointer-events: none;
}
${S} .pb-canvas-hint:empty {
  display: none;
}
`;

/**
 * Injects the sheet once per document.
 *
 * Idempotent on the marker attribute rather than a module-level boolean, so a
 * hot reload or a second canvas in the same document cannot produce a duplicate
 * tag, and a test that resets `document.head` still gets an injection.
 */
export function injectCanvasStyles(target: Document = document): void {
  if (target.querySelector(`style[${CANVAS_STYLE_MARKER}]`)) return;
  const style = target.createElement('style');
  style.setAttribute(CANVAS_STYLE_MARKER, '');
  style.textContent = CANVAS_STYLESHEET;
  target.head.append(style);
}