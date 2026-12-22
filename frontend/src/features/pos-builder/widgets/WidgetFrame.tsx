import { type CSSProperties, type ReactNode } from 'react';

import type { DesignTokens } from '../contract/designTokens';
import type { WidgetStyleOverride } from '../contract/layoutDocument';
import { tokenVariables, type PreviewMode } from './tokens';
import { styleOverrideVars } from './styleOverrides';
import { widgetDefinition } from './registry';
import { WidgetErrorBoundary } from './WidgetErrorBoundary';

/**
 * The box a widget is rendered into.
 *
 * Responsibilities, in order of importance:
 *  1. Attach the `--pb-*` token variables **here**, so they are scoped to the
 *     frame and never reach `document.documentElement` or the portal's theme.
 *  2. Establish a CSS container (`container-type: inline-size`) so each widget
 *     can degrade itself as its own box narrows, independently of the viewport.
 *  3. Clip overflow, so a widget that misbehaves cannot bleed into a neighbour's
 *     cell.
 *  4. Name itself for assistive tech and for tests.
 *
 * Container queries are used rather than `ResizeObserver` because the browsers in
 * scope all support them natively (Chrome/Edge 105+, Safari 16+, Firefox 110+)
 * and the generated POS is Electron, i.e. Chromium. That means no observer, no
 * layout thrash, and no JS state per widget. jsdom evaluates neither, so the
 * degradation thresholds are verified by class assertions (`renderMatrix.test.tsx`)
 * rather than by measuring layout. The fill contract this frame owns is pinned by
 * `widgetFill.test.tsx`.
 */

export interface WidgetFrameProps {
  readonly widgetType: string;
  readonly tokens: DesignTokens;
  readonly mode: PreviewMode;
  /** Accessible name for the region. */
  readonly label: string;
  readonly disabled?: boolean;
  readonly disabledLabel?: string;
  /**
   * Targeted style override (Style tab). Merged over the theme variables BEFORE
   * `style`, so it REPLACES theme keys without ever needing to reproduce them.
   */
  readonly styleOverride?: WidgetStyleOverride;
  /** Shape of the buttons inside (ticket, keypad); the style's own when absent. */
  readonly buttonShape?: 'square' | 'rounded' | 'pill';
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly children: ReactNode;
}

/**
 * The fill contract: the ONE place that makes a widget occupy its grid cell.
 *
 * WHY THIS EXISTS. The grid sizes the CELL, not the widget inside it. A widget root
 * sets `height: '100%'` but almost never a `width`, so whether it fills its cell
 * depends entirely on how the frame lays it out. With the frame as a flex ROW the
 * widget was the main-axis item, sized to its CONTENT (`flex: 0 1 auto`) — so a card
 * drawn eight columns wide still rendered at the width of its own text, correct left
 * edge and all, leaving the rest of the cell empty beside it.
 *
 * The frame is therefore a flex COLUMN. The widget is now laid out on the CROSS axis,
 * where the flexbox default `align-items: stretch` makes it the frame's full width,
 * while its own `height: '100%'` fills the vertical. Both axes, no widget file
 * involved, one mechanism shared by the editor and the preview.
 *
 * WHY NOT PATCH EACH WIDGET, OR CLONE THE CHILD'S STYLE. The child of this frame is a
 * component ELEMENT (`<ProductGrid/>`), not a DOM node, so there is no style prop to
 * inject — `cloneElement` would hand the widget a `style` prop it does not read.
 * Editing twenty widget files to add `width: '100%'` would also leave the twenty-first
 * wrong. `box-sizing: border-box` keeps a widget's own `padding` inside the width and
 * `overflow: hidden` matches the frame, which already clips a misbehaving widget: the
 * contract is stated once, on the frame, and every widget inherits it.
 */
const BUTTON_RADIUS = { square: '2px', rounded: '10px', pill: '999px' } as const;

const FILL_STYLE: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  height: '100%',
  minWidth: 0,
  minHeight: 0,
  overflow: 'hidden',
};

/** The axis that turns the child into a cross-axis (stretched) flex item. */
const FILL_CONTAINER: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
};

export function WidgetFrame({
  widgetType,
  tokens,
  mode,
  label,
  disabled,
  disabledLabel,
  styleOverride,
  buttonShape,
  className,
  style,
  children,
}: WidgetFrameProps) {
  const variables = tokenVariables(tokens, { mode });
  const overrides = styleOverrideVars(styleOverride, variables);

  return (
    <WidgetErrorBoundary widgetType={widgetType} resetKey={widgetType}>
      <section
        aria-label={label}
        // A widget blocked by module gating is genuinely unavailable, so it is
        // announced as disabled rather than merely dimmed. `aria-disabled` keeps the
        // frame focusable and readable, which `disabled` would not.
        aria-disabled={disabled || undefined}
        data-testid={`widget-frame-${widgetType}`}
        data-pb-mode={mode}
        data-pb-widget={widgetType}
        data-pb-buttons={buttonShape}
        data-pb-disabled={disabled ? 'true' : undefined}
        data-pb-min={widgetDefinition(widgetType)?.minSize ? 'known' : undefined}
        className={['@container', className].filter(Boolean).join(' ')}
        style={{
          ...(variables as CSSProperties),
          ...(overrides as CSSProperties),
          ...FILL_STYLE,
          ...FILL_CONTAINER,
          containerType: 'inline-size',
          ...style,
        }}
      >
        {buttonShape ? (
          <style>{`[data-pb-buttons="${buttonShape}"] button { border-radius: ${BUTTON_RADIUS[buttonShape]} !important; }`}</style>
        ) : null}
        {disabled && disabledLabel ? (
          <div className="flex items-center justify-center p-2 text-center" style={FILL_STYLE}>
            <span
              data-testid="widget-disabled"
              className="truncate"
              style={{
                background: 'var(--pb-bg)',
                color: 'var(--pb-muted)',
                border: '1px solid var(--pb-border)',
                borderRadius: 'var(--pb-radius)',
                padding: 'calc(var(--pb-pad) / 2) var(--pb-pad)',
                maxWidth: '100%',
              }}
            >
              {disabledLabel}
            </span>
          </div>
        ) : (
          children
        )}
      </section>
    </WidgetErrorBoundary>
  );
}