/**
 * The editor's own visual system, scoped to `.pb-editor`.
 *
 * Same reasoning as `canvasStyles.ts`: kept as a string so it travels inside the
 * lazy builder chunk and is injected once into `<head>`, and every selector is
 * prefixed with the editor root so nothing here can reach the portal around it
 * (or the POS preview inside it, which paints from its own `--pb-*` tokens).
 *
 * The variables are prefixed `--pbe-` ("editor"), NOT `--pb-`: `--pb-primary`,
 * `--pb-radius` and friends belong to the customer's POS theme and are painted by
 * the device frame. Sharing a prefix would let the editor chrome bleed into the
 * preview the moment a name collided.
 *
 * Logical properties (`inset-inline-start`, `padding-inline`, `margin-inline-end`)
 * throughout, so a right-to-left locale mirrors the chrome without a second sheet.
 */

export const EDITOR_ROOT_CLASS = 'pb-editor';

export const EDITOR_STYLE_MARKER = 'data-pb-editor-styles';

const R = `.${EDITOR_ROOT_CLASS}`;

export const EDITOR_STYLESHEET = `
${R} {
  --pbe-ink: #1a1d1f;
  --pbe-accent: #0f766e;
  --pbe-accent-hover: #0b5f59;
  --pbe-accent-soft: #e3f1ef;
  --pbe-surface: #ffffff;
  --pbe-canvas: #efede8;
  --pbe-border: #e3e1dc;
  --pbe-border-strong: #d5d2cb;
  --pbe-muted: #5a6267;
  --pbe-hover: #f6f5f2;
  --pbe-danger: #dc2626;
  --pbe-radius-panel: 12px;
  --pbe-radius-control: 10px;
  --pbe-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  --pbe-shadow-float: 0 8px 24px rgba(0, 0, 0, 0.12);
  --pbe-motion: 150ms ease-out;
  --pbe-topbar-h: 60px;
  --pbe-rail-w: 84px;
  --pbe-panel-w: 312px;
  --pbe-inspector-w: 300px;
  font-family: Inter, system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: var(--pbe-ink);
  background: var(--pbe-surface);
}
${R} :where(button, a, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--pbe-accent);
  outline-offset: 2px;
}

/* ---------- buttons ---------- */
${R} .pbe-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding-inline: 10px;
  border-radius: var(--pbe-radius-control);
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--pbe-motion), border-color var(--pbe-motion), color var(--pbe-motion);
}
${R} .pbe-btn:disabled,
${R} .pbe-btn[aria-disabled='true'] {
  opacity: 0.4;
  cursor: not-allowed;
}
${R} .pbe-btn-primary {
  background: var(--pbe-accent);
  color: #ffffff;
}
${R} .pbe-btn-primary:not(:disabled):hover {
  background: var(--pbe-accent-hover);
}
${R} .pbe-btn-secondary {
  background: var(--pbe-surface);
  border-color: var(--pbe-border);
  color: var(--pbe-ink);
}
${R} .pbe-btn-secondary:not(:disabled):hover,
${R} .pbe-btn-ghost:not(:disabled):hover {
  background: var(--pbe-hover);
}
${R} .pbe-btn-ghost {
  background: transparent;
  color: var(--pbe-ink);
}
${R} .pbe-btn-ghost[aria-pressed='true'],
${R} .pbe-btn-ghost[data-on='true'],
${R} .pbe-btn-secondary[aria-pressed='true'] {
  background: var(--pbe-accent);
  border-color: var(--pbe-accent);
  color: #ffffff;
}
/* A pressed button keeps its dark fill under the mouse. The generic :hover rule is more
   specific than [aria-pressed], so right after "Essayer" (the pointer is still on the
   button) "Retour à l'édition" was white text on the light hover grey and read as
   disabled (EDITOR_UX_REVIEW.md, U1). */
${R} .pbe-btn-ghost[aria-pressed='true']:not(:disabled):hover,
${R} .pbe-btn-ghost[data-on='true']:not(:disabled):hover,
${R} .pbe-btn-secondary[aria-pressed='true']:not(:disabled):hover {
  background: var(--pbe-accent-hover);
  border-color: var(--pbe-accent-hover);
  color: #ffffff;
}
${R} .pbe-icon-btn {
  width: 28px;
  padding-inline: 0;
}
${R} .pbe-btn svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

/* ---------- top bar ---------- */
${R} .pbe-topbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  height: var(--pbe-topbar-h);
  padding-inline: 16px;
  border-block-end: 1px solid var(--pbe-border);
  background: var(--pbe-surface);
  flex-shrink: 0;
}
${R} .pbe-topbar .pbe-btn { height: 40px; padding-inline: 16px; font-size: 14px; font-weight: 600; }
${R} .pbe-topbar .pbe-btn-secondary { border-color: var(--pbe-border-strong); }
${R} .pbe-topbar .pbe-icon-btn { width: 40px; padding-inline: 0; }
${R} .pbe-topbar .pbe-icon-btn svg { width: 18px; height: 18px; }
${R} .pbe-where { display: flex; gap: 5px; padding-inline-start: 1px; font-size: 12px; color: var(--pbe-muted); white-space: nowrap; }
${R} .pbe-project-name {
  min-width: 0;
  max-width: 240px;
  height: 22px;
  padding-inline: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  font-size: 15px;
  font-weight: 600;
  color: var(--pbe-ink);
  text-overflow: ellipsis;
  transition: border-color var(--pbe-motion), background-color var(--pbe-motion);
}
${R} .pbe-project-name:hover {
  background: var(--pbe-hover);
}
${R} .pbe-project-name:focus {
  border-color: var(--pbe-border);
  background: var(--pbe-surface);
}
${R} .pbe-status {
  font-size: 12px;
  color: var(--pbe-muted);
  white-space: nowrap;
}
${R} .pbe-status[data-dirty='true']::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-inline-end: 6px;
  border-radius: 999px;
  background: #f59e0b;
  vertical-align: middle;
}
${R} .pbe-zoom {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
}
${R} .pbe-zoom .pbe-btn {
  height: 24px;
}
${R} .pbe-zoom-value {
  min-width: 44px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
${R} .pbe-divider {
  width: 1px;
  height: 20px;
  background: var(--pbe-border);
}

/* ---------- body, rail and side panels ---------- */
${R} .pbe-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
${R} .pbe-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: var(--pbe-rail-w);
  flex-shrink: 0;
  padding-block: 10px;
  padding-inline: 8px;
  border-inline-end: 1px solid var(--pbe-border);
  background: var(--pbe-surface);
  z-index: 3;
}
${R} .pbe-rail-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 68px;
  min-height: 68px;
  padding: 6px 2px;
  border-radius: 12px;
  background: transparent;
  color: var(--pbe-muted);
  cursor: pointer;
  transition: background-color var(--pbe-motion), color var(--pbe-motion);
}
${R} .pbe-rail-item:hover {
  background: var(--pbe-hover);
  color: var(--pbe-ink);
}
${R} .pbe-rail-item[aria-pressed='true'] {
  background: var(--pbe-accent-soft);
  color: var(--pbe-accent);
}
${R} .pbe-rail-item svg {
  width: 22px;
  height: 22px;
}
${R} .pbe-rail-label {
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  max-width: 66px;
  overflow: hidden;
  text-align: center;
  /* Two lines rather than a cut label (« Modèle et thème »). */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
${R} .pbe-side {
  flex-shrink: 0;
  overflow: hidden;
  background: var(--pbe-surface);
  transition: width var(--pbe-motion);
  z-index: 2;
}
${R} .pbe-side[data-state='closed'] {
  width: 0 !important;
}
${R} .pbe-side-left {
  width: var(--pbe-panel-w);
  border-inline-end: 1px solid var(--pbe-border);
}
${R} .pbe-side-right {
  width: var(--pbe-inspector-w);
  border-inline-start: 1px solid var(--pbe-border);
}
${R} .pbe-side[data-state='closed'] {
  border-width: 0;
}
${R} .pbe-side-inner {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  animation: pbe-fade-in var(--pbe-motion);
}
${R} .pbe-side-left .pbe-side-inner {
  width: var(--pbe-panel-w);
}
${R} .pbe-side-right .pbe-side-inner {
  width: var(--pbe-inspector-w);
}
@keyframes pbe-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* ---------- panel content: cards and section titles ---------- */
${R} .pbe-panel-scroll {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
}
${R} .pbe-card {
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-panel);
  background: var(--pbe-surface);
  padding: 12px;
  box-shadow: var(--pbe-shadow);
}
${R} .pbe-card > * + * {
  margin-block-start: 10px;
}
/* Compact forms in both side panels: 30px fields, tighter vertical rhythm. The
   selectors outrank the forms' own utility classes (h-9, gap-4, space-y-5). */
${R} .pbe-side-inner :where(input:not([type='checkbox']):not([type='radio']):not([type='color']):not([type='file']):not([type='range']), select) {
  height: 30px;
  padding-block: 0;
  font-size: 13px;
}
${R} .pbe-side-inner textarea {
  font-size: 13px;
}
${R} .pbe-side-inner input[type='color'] {
  height: 28px;
}
${R} .pbe-side-inner .gap-4 {
  gap: 10px;
}
${R} .pbe-side-inner .gap-3 {
  gap: 8px;
}
${R} .pbe-side-inner .space-y-5 > :not([hidden]) ~ :not([hidden]) {
  margin-block-start: 12px;
}
${R} .pbe-side-inner .space-y-3 > :not([hidden]) ~ :not([hidden]) {
  margin-block-start: 8px;
}
${R} .pbe-side-inner .space-y-1\\.5 > :not([hidden]) ~ :not([hidden]) {
  margin-block-start: 4px;
}
${R} .pbe-side-inner .p-3 {
  padding: 8px;
}
${R} .pbe-section-title {
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--pbe-muted);
}
/* ---------- a block that opens (+) and closes (−) ---------- */
${R} .pbe-fold { flex-shrink: 0; border: 1px solid var(--pbe-border); border-radius: 12px; background: var(--pbe-surface); }
${R} .pbe-fold-head { display: flex; align-items: center; gap: 2px; padding-inline-end: 4px; }
${R} .pbe-fold-head h2 { flex: 1; min-width: 0; }
${R} .pbe-fold-head h2 > button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 6px 8px 6px 12px; border-radius: 12px; text-align: start; }
${R} .pbe-fold-head h2 > button:hover { background: var(--pbe-hover); }
${R} .pbe-fold-title { flex: 1 1 auto; min-width: 0; font-size: 14px; font-weight: 600; line-height: 1.25; }
${R} .pbe-fold-value { flex: 0 1 auto; min-width: 0; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--pbe-muted); }
${R} .pbe-fold-sign { display: grid; place-items: center; flex-shrink: 0; width: 24px; height: 24px; border-radius: 8px; background: var(--pbe-canvas); }
${R} .pbe-fold-sign svg { width: 14px; height: 14px; }
${R} .pbe-fold[data-open] .pbe-fold-sign { background: var(--pbe-ink); color: #ffffff; }
${R} .pbe-fold-body:not([hidden]) { display: flex; flex-direction: column; gap: 12px; padding: 4px 12px 12px; }
${R} .pbe-fold-hint { font-size: 12px; line-height: 1.35; color: var(--pbe-muted); }
${R} .pbe-more-models { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-height: 36px; margin-top: 8px; border: 1px dashed var(--pbe-border); border-radius: 10px; font-size: 13px; font-weight: 600; }
${R} .pbe-more-models:hover { background: var(--pbe-hover); }
${R} .pbe-more-models svg { width: 14px; height: 14px; }
${R} details.pbe-disclosure > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  list-style: none;
  border-radius: var(--pbe-radius-control);
}
${R} details.pbe-disclosure > summary::-webkit-details-marker {
  display: none;
}
${R} details.pbe-disclosure > summary::after {
  content: '+';
  width: 16px;
  text-align: center;
  font-size: 17px;
  font-weight: 500;
  line-height: 1;
  color: var(--pbe-muted);
}
${R} details.pbe-disclosure[open] > summary::after {
  content: '−';
}
${R} .pbe-panel-scroll :where(input:not([type='checkbox']):not([type='color']):not([type='file']), select) {
  border-radius: var(--pbe-radius-control);
  font-size: 13px;
}
${R} .pbe-panel-scroll :where(label, .text-xs) {
  font-size: 12px;
}

/* ---------- canvas ---------- */
${R} .pbe-canvas-area {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 560px;
  min-height: 0;
  background-color: var(--pbe-canvas);
}
${R} .pbe-canvas-viewport {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: auto;
}
${R} [data-testid='device-frame'] {
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 24px 64px -12px rgba(0, 0, 0, 0.28);
  border-color: rgba(0, 0, 0, 0.08);
}

/* ---------- under the till: page tabs, hint, zoom ---------- */
${R} .pbe-underbar { display: flex; flex-direction: column; align-items: center; gap: 8px; flex-shrink: 0; padding: 0 16px 12px; }
${R} .pbe-page-tabs-holder { display: flex; justify-content: center; width: 100%; min-width: 0; }
${R} .pbe-page-tabs {
  display: flex; gap: 2px; max-width: 100%; padding: 4px; overflow: hidden;
  border: 1px solid var(--pbe-border); border-radius: 14px; background: var(--pbe-surface);
}
${R} .pbe-page-tabs button[data-ready-made='true']:not([aria-selected='true']) { color: var(--pbe-muted); font-weight: 500; }
${R} .pbe-page-tabs button:not([data-ready-made]) + button[data-ready-made='true'] { margin-inline-start: 11px; position: relative; }
${R} .pbe-page-tabs button:not([data-ready-made]) + button[data-ready-made='true']::before { content: ''; position: absolute; inset-block: 7px; inset-inline-start: -7px; width: 1px; background: var(--pbe-border); }
${R} .pbe-page-tabs button { flex-shrink: 0; height: 30px; padding-inline: 8px; border-radius: 9px; font-size: 12px; font-weight: 600; white-space: nowrap; color: var(--pbe-ink); }
${R} .pbe-page-tabs button[hidden] { display: none; }
${R} .pbe-page-tabs .pbe-page-more { display: flex; align-items: center; gap: 2px; background: var(--pbe-canvas); }
${R} .pbe-page-more svg { width: 12px; height: 12px; }
${R} .pbe-page-tabs button:hover { background: var(--pbe-hover); }
${R} .pbe-page-tabs button[aria-selected='true'] { background: var(--pbe-ink); color: #ffffff; }
${R} .pbe-underbar-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; }
${R} .pbe-hint { min-width: 0; font-size: 12px; line-height: 1.35; color: var(--pbe-muted); }
${R} .pbe-toolbar { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }

/* ---------- plain settings: segments, checks, chips ---------- */
${R} .pbe-panel-title { font-size: 19px; font-weight: 600; line-height: 1.25; }
${R} .pbe-right-header { display: flex; align-items: flex-start; gap: 8px; padding: 18px 10px 12px 18px; flex-shrink: 0; }
${R} .pbe-field-label { font-size: 13px; font-weight: 600; color: var(--pbe-muted); }
${R} .pbe-simple { display: flex; flex-direction: column; gap: 16px; padding: 4px 18px 18px; }
${R} .pbe-field { display: flex; flex-direction: column; gap: 8px; }
${R} .pbe-seg { display: flex; gap: 3px; padding: 3px; border-radius: 12px; background: var(--pbe-canvas); }
${R} .pbe-seg button { flex: 1 1 0; height: 36px; padding-inline: 12px; border-radius: 9px; font-size: 14px; font-weight: 600; white-space: nowrap; color: var(--pbe-muted); }
${R} .pbe-seg button[aria-pressed='true'],
${R} .pbe-seg button[aria-checked='true'] { background: var(--pbe-surface); color: var(--pbe-ink); box-shadow: var(--pbe-shadow); }
${R} .pbe-seg button:disabled { opacity: 0.45; cursor: not-allowed; }
${R} .pbe-seg-tight button { padding-inline: 4px; }
${R} .pbe-seg-wrap { flex-wrap: wrap; }
${R} .pbe-seg-wrap button { flex: 1 0 auto; padding-inline: 10px; font-size: 13px; }

/* ---------- the settings of one card ---------- */
${R} .pbe-card-settings { display: flex; flex-direction: column; padding-bottom: 12px; }
${R} .pbe-group-title { margin: 0 18px 10px; padding-top: 16px; border-top: 1px solid var(--pbe-border); font-size: 15px; font-weight: 600; }
${R} .pbe-card-settings .pbe-more-settings { margin-top: 4px; }
${R} .pbe-styles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
${R} .pbe-style { position: relative; display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 6px 6px 0; border-radius: 12px; background: var(--pbe-surface); }
${R} .pbe-style > button { flex: 1; width: 100%; min-height: 32px; padding: 6px 2px 8px; font-size: 12px; font-weight: 600; line-height: 1.2; text-align: center; }
${R} .pbe-style > button::after { content: ''; position: absolute; inset: 0; border: 1px solid var(--pbe-border); border-radius: 12px; }
${R} .pbe-style > button:hover::after { border-color: #b9b5ac; }
${R} .pbe-style > button[aria-checked='true'] { color: var(--pbe-accent); }
${R} .pbe-style > button[aria-checked='true']::after { border: 2px solid var(--pbe-accent); }
${R} .pbe-style-picture { position: relative; display: block; max-width: 100%; overflow: hidden; border-radius: 7px; background: var(--pbe-canvas); pointer-events: none; }
${R} .pbe-style-picture > span { position: absolute; inset: 0 auto auto 0; display: flex; transform-origin: 0 0; text-align: start; }
${R} .pbe-sizes, ${R} .pbe-shapes { display: flex; gap: 6px; }
${R} .pbe-sizes button, ${R} .pbe-shapes button { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 10px 4px 8px; border: 1px solid var(--pbe-border); border-radius: 12px; background: var(--pbe-surface); font-size: 12px; font-weight: 600; }
${R} .pbe-sizes button:hover, ${R} .pbe-shapes button:hover { border-color: #b9b5ac; }
${R} .pbe-sizes button[aria-checked='true'], ${R} .pbe-shapes button[aria-checked='true'] { border-color: var(--pbe-accent); box-shadow: inset 0 0 0 1px var(--pbe-accent); color: var(--pbe-accent); }
${R} .pbe-size-bar { display: block; width: 44px; height: 14px; border-radius: 4px; background: var(--pbe-canvas); overflow: hidden; }
${R} .pbe-size-bar > span { display: block; height: 100%; border-radius: 4px; background: currentColor; opacity: 0.75; }
${R} .pbe-shapes button > span { width: 34px; height: 22px; border: 2px solid currentColor; opacity: 0.75; }
${R} .pbe-shapes button > span[data-dashed='true'] { border-style: dashed; }
${R} .pbe-stepper { display: inline-flex; gap: 4px; }
${R} .pbe-stepper button { display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--pbe-border); border-radius: 10px; background: var(--pbe-surface); }
${R} .pbe-stepper button:hover:not(:disabled) { border-color: var(--pbe-accent); color: var(--pbe-accent); }
${R} .pbe-stepper button:disabled { opacity: 0.35; cursor: not-allowed; }
${R} .pbe-stepper svg { width: 16px; height: 16px; }
${R} .pbe-dots { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
${R} .pbe-dot { position: relative; display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 99px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.16); cursor: pointer; }
${R} .pbe-dot[aria-checked='true'], ${R} .pbe-dot[data-active='true'] { outline: 2px solid var(--pbe-accent); outline-offset: 2px; }
${R} .pbe-dot-auto { height: 30px; padding-inline: 11px; border: 1px solid var(--pbe-border); border-radius: 99px; background: var(--pbe-surface); font-size: 12px; font-weight: 600; }
${R} .pbe-dot-auto[aria-checked='true'] { border-color: transparent; background: var(--pbe-accent-soft); color: var(--pbe-accent); }
${R} .pbe-dot-custom { overflow: hidden; font-size: 17px; line-height: 1; color: var(--pbe-muted); }
${R} .pbe-dot-custom > span { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 99px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.16); }
${R} .pbe-dot-custom > input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
${R} .pbe-icons { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
${R} .pbe-icons button { display: grid; place-items: center; height: 40px; border: 1px solid var(--pbe-border); border-radius: 10px; background: var(--pbe-surface); }
${R} .pbe-icons button:hover { border-color: #b9b5ac; }
${R} .pbe-icons button[aria-checked='true'] { border-color: var(--pbe-accent); background: var(--pbe-accent-soft); color: var(--pbe-accent); }
${R} .pbe-icons svg { width: 19px; height: 19px; }
${R} .pbe-link { align-self: flex-start; font-size: 13px; font-weight: 600; color: var(--pbe-accent); }
${R} .pbe-link:hover { text-decoration: underline; }
${R} .pbe-select { width: 100%; height: 40px; padding-inline: 10px; border: 1px solid var(--pbe-border); border-radius: var(--pbe-radius-control); background: var(--pbe-surface); font-size: 14px; }
${R} .pbe-topbar-devices button { height: 34px; font-size: 13px; }
${R} .pbe-check { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; font-size: 15px; cursor: pointer; }
${R} .pbe-check input { width: 20px; height: 20px; flex-shrink: 0; accent-color: var(--pbe-accent); }
${R} .pbe-check[data-disabled='true'] { opacity: 0.6; cursor: not-allowed; }
${R} .pbe-option { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding-inline: 12px; border: 1px dashed #b9b5ac; border-radius: 99px; font-size: 13px; font-weight: 600; }
${R} .pbe-option[aria-pressed='true'] { border: 1px solid transparent; background: var(--pbe-accent-soft); color: var(--pbe-accent); }
${R} .pbe-row { width: 100%; min-height: 42px; padding: 8px 12px; border: 1px solid var(--pbe-border); border-radius: var(--pbe-radius-control); font-size: 14px; font-weight: 600; text-align: start; }
${R} .pbe-row:hover { border-color: var(--pbe-accent); background: var(--pbe-accent-soft); }
${R} .pbe-more-settings { margin: 0 18px 12px; height: 40px; border-block-start: 1px solid var(--pbe-border); font-size: 13px; font-weight: 600; text-align: start; color: var(--pbe-accent); }
${R} .pbe-more-settings::after { content: '▾'; float: inline-end; }
${R} .pbe-more-settings[aria-expanded='true']::after { content: '▴'; }

/* ---------- floating bars ---------- */
${R} .pbe-float {
  position: absolute;
  inset-inline-start: 50%;
  transform: translateX(-50%);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--pbe-border);
  background: var(--pbe-surface);
  box-shadow: var(--pbe-shadow-float);
}
[dir='rtl'] ${R} .pbe-float {
  transform: translateX(50%);
}
${R} .pbe-pill {
  inset-block-end: 12px;
  height: 38px;
  max-width: calc(100% - 24px);
  padding-inline: 3px;
  border-radius: 999px;
}
${R} .pbe-pill .pbe-btn {
  height: 28px;
  border-radius: 999px;
}
/* Preview RBAC, Lecture without Écriture: the template's .readonly-lock. Every
   control stays visible but cannot be used; the grid's title says why. */
${R} [data-pb-readonly='true'] button,
${R} [data-pb-readonly='true'] [role='button'],
${R} [data-pb-readonly='true'] input,
${R} [data-pb-readonly='true'] select,
${R} [data-pb-readonly='true'] textarea {
  pointer-events: none !important;
  cursor: not-allowed !important;
}
${R} [data-pb-readonly='true'] button:not([disabled]) {
  opacity: 0.55;
}
${R} .pbe-preview-as {
  display: grid;
  gap: 8px;
  min-width: 240px;
  font-size: 12px;
}
${R} .pbe-preview-as select,
${R} .pbe-preview-as input {
  height: 28px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
  padding-inline: 6px;
  background: var(--pbe-surface);
  font-size: 12px;
}

/* ---------- inspector ---------- */
${R} .pbe-inspector-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 40px;
  padding-inline: 12px 6px;
  border-block-end: 1px solid var(--pbe-border);
}
${R} .pbe-tabs {
  display: flex;
  gap: 4px;
  padding: 6px 8px;
  border-block-end: 1px solid var(--pbe-border);
}
${R} .pbe-tab {
  flex: 1 1 0;
  height: 26px;
  padding-inline: 8px;
  border-radius: var(--pbe-radius-control);
  font-size: 12px;
  font-weight: 500;
  color: var(--pbe-muted);
  white-space: nowrap;
  transition: background-color var(--pbe-motion), color var(--pbe-motion);
}
${R} .pbe-tab:hover {
  color: var(--pbe-ink);
}
${R} .pbe-tab[aria-selected='true'] {
  background: var(--pbe-canvas);
  color: var(--pbe-ink);
}
${R} .pbe-tab[aria-disabled='true'] {
  opacity: 0.4;
  cursor: not-allowed;
}

/* ---------- danger button: red only on hover ---------- */
${R} .pbe-btn-danger:not(:disabled):hover {
  background: #fef2f2;
  color: var(--pbe-danger);
}

/* ---------- chips ---------- */
${R} .pbe-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
${R} .pbe-chip {
  height: 26px;
  padding-inline: 10px;
  border: 1px solid var(--pbe-border);
  border-radius: 999px;
  background: var(--pbe-surface);
  font-size: 12px;
  font-weight: 500;
  color: var(--pbe-ink);
  transition: background-color var(--pbe-motion), color var(--pbe-motion);
}
${R} .pbe-chip:hover {
  background: var(--pbe-hover);
}
${R} .pbe-chip[aria-pressed='true'] {
  background: var(--pbe-ink);
  border-color: var(--pbe-ink);
  color: #ffffff;
}

/* ---------- element tiles ---------- */
${R} .pbe-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: 100%;
  min-height: 92px;
  padding: 10px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-panel);
  background: var(--pbe-surface);
  text-align: start;
  transition: border-color var(--pbe-motion), box-shadow var(--pbe-motion);
}
${R} .pbe-tile:hover {
  border-color: #a1a1aa;
  box-shadow: var(--pbe-shadow);
}
${R} .pbe-tile[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.55;
}
${R} .pbe-tile-icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--pbe-radius-control);
  background: var(--pbe-canvas);
}
${R} .pbe-tile-icon svg {
  width: 16px;
  height: 16px;
}
${R} .pbe-tile-lock {
  position: absolute;
  inset-block-start: 10px;
  inset-inline-end: 10px;
  width: 14px;
  height: 14px;
  color: var(--pbe-muted);
}
${R} .pbe-tile-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
}
${R} .pbe-tile-desc {
  font-size: 12px;
  color: var(--pbe-muted);
  overflow: hidden;
  /* Two lines, not one: one line cut every description to two or three words. */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

/* ---------- theme gallery ---------- */
${R} .pbe-theme-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
${R} .pbe-theme-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0;
  background: transparent;
  text-align: start;
}
${R} .pbe-mini {
  position: relative;
  display: flex;
  height: 96px;
  overflow: hidden;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
  transition: box-shadow var(--pbe-motion), transform var(--pbe-motion);
}
${R} .pbe-theme-card:hover .pbe-mini {
  box-shadow: var(--pbe-shadow-float);
}
${R} .pbe-theme-card[data-applied='true'] .pbe-mini {
  outline: 2px solid var(--pbe-accent);
  outline-offset: 2px;
}
${R} .pbe-mini-side {
  width: 14px;
  flex-shrink: 0;
}
${R} .pbe-mini-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  padding: 5px;
}
${R} .pbe-mini-header {
  height: 12px;
  border: 1px solid;
  border-radius: 3px;
}
${R} .pbe-mini-cards {
  display: grid;
  flex: 1;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
${R} .pbe-mini-cards > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 4px;
  border: 1px solid;
  border-radius: 3px;
}
${R} .pbe-mini-cards i {
  display: block;
  height: 3px;
  border-radius: 2px;
}
${R} .pbe-mini-cards i + i {
  width: 60%;
  opacity: 0.7;
}
${R} .pbe-mini-button {
  align-self: flex-end;
  width: 34%;
  height: 10px;
  border-radius: 999px;
}
${R} .pbe-theme-check {
  position: absolute;
  inset-block-start: 6px;
  inset-inline-end: 6px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: var(--pbe-ink);
  color: #ffffff;
}
${R} .pbe-theme-check svg {
  width: 12px;
  height: 12px;
}
${R} .pbe-theme-name {
  font-size: 12px;
  font-weight: 500;
}

/* ---------- colour swatches ---------- */
${R} .pbe-swatch {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
  background: var(--pbe-surface);
  text-align: start;
  transition: border-color var(--pbe-motion);
}
${R} .pbe-swatch:hover {
  border-color: #a1a1aa;
}
${R} .pbe-swatch-chip {
  width: 100%;
  height: 28px;
  border-radius: 6px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
}
${R} .pbe-swatch-label {
  font-size: 12px;
  font-weight: 500;
}
${R} .pbe-swatch-hex {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--pbe-muted);
}
${R} .pbe-preset-dot {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.1);
}
${R} .pbe-preset-dot[aria-pressed='true'] {
  outline: 2px solid var(--pbe-accent);
  outline-offset: 2px;
}

/* ---------- segmented control ---------- */
${R} .pbe-segmented {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
  background: var(--pbe-canvas);
}
${R} .pbe-segmented > button {
  flex: 1 1 0;
  height: 28px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--pbe-muted);
  white-space: nowrap;
  transition: background-color var(--pbe-motion), color var(--pbe-motion);
}
${R} .pbe-segmented > button[aria-pressed='true'] {
  background: var(--pbe-surface);
  color: var(--pbe-ink);
  box-shadow: var(--pbe-shadow);
}

/* ---------- floating selection toolbar ---------- */
${R} .pbe-selection-bar {
  position: absolute;
  z-index: 7;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 36px;
  padding-inline: 4px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-control);
  background: var(--pbe-surface);
  box-shadow: var(--pbe-shadow-float);
  animation: pbe-fade-in var(--pbe-motion);
}
${R} .pbe-selection-bar .pbe-btn {
  height: 28px;
}
${R} .pbe-selection-label {
  max-width: 160px;
  padding-inline: 8px 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 600;
}

/* ---------- welcome card ---------- */
${R} .pbe-welcome {
  inset-block-start: 16px;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  width: min(440px, calc(100% - 32px));
  padding: 16px;
  border-radius: var(--pbe-radius-panel);
  animation: pbe-fade-in var(--pbe-motion);
}

/* The preview's own scrollbar took 17px from a page laid out at the terminal's full
   width, cutting its right edge. Hidden here only: the POS measures its real width. */
${R} [data-testid='device-frame-canvas-area'] {
  scrollbar-width: none;
}

/* ---------- designs gallery ---------- */
${R} .pbe-design-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
${R} .pbe-design-grid > * {
  min-width: 0;
}
${R} .pbe-design-card {
  display: flex;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--pbe-border);
  border-radius: var(--pbe-radius-panel);
  background: var(--pbe-surface);
  text-align: start;
  transition: border-color var(--pbe-motion), box-shadow var(--pbe-motion);
}
${R} .pbe-design-card:hover {
  border-color: #a1a1aa;
  box-shadow: var(--pbe-shadow-float);
}
${R} .pbe-design-card[data-status='applied'] {
  border-color: var(--pbe-accent);
  box-shadow: 0 0 0 1px var(--pbe-accent);
}
${R} .pbe-design-mini {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 160 / 96;
  flex-shrink: 0;
  border-radius: var(--pbe-radius-control);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08);
}
${R} .pbe-design-card { position: relative; }
${R} .pbe-design-advised { position: absolute; inset: 8px auto auto 8px; padding: 2px 7px; border-radius: 999px; background: var(--pbe-accent); color: #FFFFFF; font-size: 11px; font-weight: 700; line-height: 1.4; }
${R} .pbe-design-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-inline: 4px;
}
${R} .pbe-design-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
${R} .pbe-design-desc {
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 12px;
  color: var(--pbe-muted);
}
${R} .pbe-design-badge {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: var(--pbe-ink);
  color: #ffffff;
}
${R} .pbe-design-badge svg {
  width: 10px;
  height: 10px;
}
/* « Personnalisé »: a dot in the compact card (the words are its spoken text and tooltip). */
${R} .pbe-design-chip {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  overflow: hidden;
  border-radius: 99px;
  background: #b45309;
  font-size: 0;
}
/* The hovered design, live over the canvas: never interactive, never stored. */
${R} .pbe-design-preview {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: none;
  background-color: var(--pbe-canvas);
  animation: pbe-fade-in var(--pbe-motion);
}

@media (prefers-reduced-motion: reduce) {
  ${R} *,
  ${R} *::before,
  ${R} *::after {
    transition-duration: 0ms !important;
    animation-duration: 0ms !important;
  }
}
`;

/** Injects the editor sheet once per document (idempotent on the marker). */
export function injectEditorStyles(target: Document = document): void {
  if (target.querySelector(`style[${EDITOR_STYLE_MARKER}]`)) return;
  const style = target.createElement('style');
  style.setAttribute(EDITOR_STYLE_MARKER, '');
  style.textContent = EDITOR_STYLESHEET;
  target.head.append(style);
}
