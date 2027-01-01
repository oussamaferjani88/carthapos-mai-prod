import type { CSSProperties } from 'react';

import { DEFAULT_TOKENS, type DesignTokens } from '../contract/designTokens';
import { contrastRatio, onPrimary } from '../utils/contrast';

/**
 * Token plumbing for widget previews.
 *
 * SCOPE RULE (the important one): every `--pb-*` variable produced here is
 * attached to the canvas / device-frame root by `WidgetFrame` or
 * `BuilderDeviceFrame`. Nothing in this module writes to `:root`, `body`,
 * `document.documentElement` or the global `.dark` class, so the portal's own
 * theme is untouched while the builder is open. `tokenScoping.test.ts` asserts
 * that no variable leaks to `documentElement`.
 *
 * The prefix is `pb-` (pos-builder) precisely so it cannot collide with the
 * shadcn `--primary` / `--background` variables the portal already uses.
 */

/** Light or dark preview. Recorded on the frame as `data-pb-mode`. */
export type PreviewMode = 'light' | 'dark';

/* -------------------------------------------------------------------------- */
/* Fonts                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The fonts a design may use: those the app carries (`fonts/fonts.css`, one per model) and a
 * few that are on every Windows. Never one from the internet: a till has none. An unknown name
 * would silently become the system's font, and the preview would lie about what the client gets.
 */
export interface FontOption {
  /** Value stored in `DesignTokens.typography.fontFamily`. */
  readonly value: string;
  /** i18n key suffix under `posBuilder.fonts`. */
  readonly labelKey: string;
  /** Full CSS `font-family` value, quoted and fallbacks included. */
  readonly stack: string;
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    value: 'Inter',
    labelKey: 'inter',
    stack: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  {
    value: 'Archivo',
    labelKey: 'archivo',
    stack: "'Archivo', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Figtree',
    labelKey: 'figtree',
    stack: "'Figtree', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Fredoka',
    labelKey: 'fredoka',
    stack: "'Fredoka', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'IBM Plex Sans',
    labelKey: 'ibmPlexSans',
    stack: "'IBM Plex Sans', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Instrument Sans',
    labelKey: 'instrumentSans',
    stack: "'Instrument Sans', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Jost',
    labelKey: 'jost',
    stack: "'Jost', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Lexend',
    labelKey: 'lexend',
    stack: "'Lexend', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Lora',
    labelKey: 'lora',
    stack: "'Lora', Georgia, serif",
  },
  {
    value: 'Manrope',
    labelKey: 'manrope',
    stack: "'Manrope', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Nunito',
    labelKey: 'nunito',
    stack: "'Nunito', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Outfit',
    labelKey: 'outfit',
    stack: "'Outfit', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Plus Jakarta Sans',
    labelKey: 'plusJakartaSans',
    stack: "'Plus Jakarta Sans', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Quicksand',
    labelKey: 'quicksand',
    stack: "'Quicksand', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Rubik',
    labelKey: 'rubik',
    stack: "'Rubik', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Source Sans 3',
    labelKey: 'sourceSans3',
    stack: "'Source Sans 3', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Space Grotesk',
    labelKey: 'spaceGrotesk',
    stack: "'Space Grotesk', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Urbanist',
    labelKey: 'urbanist',
    stack: "'Urbanist', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'Work Sans',
    labelKey: 'workSans',
    stack: "'Work Sans', system-ui, 'Segoe UI', sans-serif",
  },
  {
    value: 'system-ui',
    labelKey: 'systemUi',
    stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  },
  {
    value: 'Segoe UI',
    labelKey: 'segoeUi',
    stack: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
  },
  {
    value: 'Helvetica',
    labelKey: 'helvetica',
    stack: "'Helvetica Neue', Helvetica, Arial, system-ui, sans-serif",
  },
  {
    value: 'Georgia',
    labelKey: 'georgia',
    stack: "Georgia, 'Times New Roman', Times, serif",
  },
  {
    value: 'Courier New',
    labelKey: 'courierNew',
    // Never a monospace generic: where Courier New is missing the POS must fall
    // back to a readable sans, not a terminal font.
    stack: "'Courier New', Courier, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
];

const FONT_STACKS: ReadonlyMap<string, string> = new Map(
  FONT_OPTIONS.map((option) => [option.value, option.stack]),
);

/** The allowlisted values, in menu order. */
export const ALLOWED_FONT_VALUES: readonly string[] = FONT_OPTIONS.map((o) => o.value);

export function isAllowedFont(value: string): boolean {
  return FONT_STACKS.has(value);
}

/**
 * Full `font-family` value for a token value.
 *
 * An unrecognised value falls back to the Inter stack rather than being passed
 * through: passing it through would produce a family the browser cannot resolve,
 * which is exactly the silent-fallback bug this allowlist exists to prevent.
 */
export function fontStackFor(fontFamily: string): string {
  return FONT_STACKS.get(fontFamily) ?? (FONT_STACKS.get('Inter') as string);
}

/* -------------------------------------------------------------------------- */
/* Scale mappings                                                              */
/* -------------------------------------------------------------------------- */

const RADIUS_PX: Readonly<Record<DesignTokens['shape']['borderRadius'], string>> = {
  none: '0px',
  small: '2px',
  medium: '6px',
  large: '10px',
  xl: '16px',
  full: '9999px',
};

/** `mapThemeForApplier.js` resolves these to 1 / 1.5 / 2 multipliers. */
const SHADOW_PX: Readonly<Record<DesignTokens['motion']['shadowIntensity'], string>> = {
  none: '0 0 0 0 transparent',
  light: '0 1px 2px 0 rgb(0 0 0 / 0.08)',
  medium: '0 2px 6px 0 rgb(0 0 0 / 0.12)',
  large: '0 8px 20px 0 rgb(0 0 0 / 0.16)',
  heavy: '0 16px 40px 0 rgb(0 0 0 / 0.22)',
};

/**
 * The two value presets a style override may name. Exported for
 * `widgets/styleOverrides.ts`, which maps a `WidgetStyleOverride.radius` /
 * `.shadow` onto the SAME px values the theme itself uses, so "radius = large"
 * on one widget looks exactly like "radius = large" in the theme.
 */
export { RADIUS_PX, SHADOW_PX };

/**
 * Density. The POS emits one `spacingScale` number and the portal's own presets
 * use named `spacing` values (`usePOSConfiguration.ts:120`), so density is
 * derived from the scale plus `compactMode` rather than being a separate token
 * the user could set inconsistently.
 */
export interface Density {
  /** Unit of internal padding, in px. */
  readonly pad: number;
  /** Unit of internal gap, in px. */
  readonly gap: number;
  /** Height of an interactive target, in px. Never below 44. */
  readonly target: number;
  /** Multiplier applied to font sizes for hierarchy. */
  readonly typeScale: number;
}

const BASE_TARGET_PX = 44;

export function densityFor(tokens: DesignTokens): Density {
  const scale = Math.max(0.5, Math.min(2, tokens.shell.spacingScale));
  const compact = tokens.shell.compactMode ? 0.75 : 1;
  const factor = scale * compact;
  return {
    pad: Math.round(8 * factor),
    gap: Math.round(8 * factor),
    target: BASE_TARGET_PX,
    typeScale: Math.max(0.85, Math.min(1.3, factor)),
  };
}

/* -------------------------------------------------------------------------- */
/* Variable bag                                                                */
/* -------------------------------------------------------------------------- */

/** One resolved preview variable. */
export type TokenVariable = readonly [name: `--pb-${string}`, value: string];

export interface TokenVariableOptions {
  readonly mode: PreviewMode;
  /**
   * Grid metrics for the frame. These are builder chrome, not client-facing
   * design tokens, but the widgets need them to lay out at a given row height.
   */
  readonly rowHeight?: number;
  readonly gutter?: number;
}

/**
 * Default grid metrics. Mirrors `components/canvas/gridMetrics.ts` `ROW_HEIGHT`;
 * two rows (52px with the gutter) clear `guardrails.MIN_TARGET_ROWS`' 44px floor.
 */
export const DEFAULT_ROW_HEIGHT_PX = 22;
export const DEFAULT_GUTTER_PX = 8;

function px(value: number): string {
  return `${Math.round(value)}px`;
}

/**
 * Every `--pb-*` variable a widget may read, derived from the document tokens.
 *
 * Returned as a plain object rather than assigned anywhere, so the caller
 * decides the scope. `WidgetFrame` attaches it to the frame element.
 */
export function tokenVariables(
  tokens: DesignTokens,
  options: TokenVariableOptions,
): Record<`--pb-${string}`, string> {
  // Dark mode is a PALETTE OVERRIDE, not a second token set: `DesignTokens` has
  // no `dark` branch, because the POS emits one flat palette and dark is a preset
  // the user picks. Applying it here rather than at each call site means a widget
  // cannot render a light surface with dark text by forgetting one branch.
  const source = options.mode === 'dark' ? withDarkPalette(tokens) : tokens;
  // A model that is dark by itself (Nuit) needs the dark states whatever the mode asked for.
  const dark = options.mode === 'dark' || isDarkPalette(tokens);
  const status = dark ? DARK_STATUS_COLORS : STATUS_COLORS;

  const density = densityFor(source);
  const radius = RADIUS_PX[source.shape.borderRadius];
  const shadow =
    source.motion.shadows && source.motion.shadowIntensity !== 'none'
      ? SHADOW_PX[source.motion.shadowIntensity]
      : 'none';

  // `compactMode` and `largeTextMode` are POS-applied flags; the preview honours
  // them so the designer sees what the client will see.
  const baseFontPx = Number.parseFloat(source.typography.fontSize) || 14;
  const fontPx = source.motion.largeTextMode ? baseFontPx * 1.15 : baseFontPx;

  return {
    '--pb-primary': source.color.primary,
    '--pb-secondary': source.color.secondary,
    '--pb-accent': source.color.accent,
    '--pb-bg': source.color.background,
    '--pb-text': source.color.text,
    '--pb-muted': source.color.muted,
    '--pb-surface': source.color.cardBackground,
    '--pb-border': source.color.cardBorder,

    // Semantic states. `DesignTokens.color` carries brand colours only — there is
    // no "success" or "danger" field, because the POS derives those from the
    // theme's own palettes. The widgets that need them (order queue states, table
    // statuses, KPI direction) need a fixed, contrast-checked value, so they are
    // defined once HERE rather than hardcoded per widget: Tailwind's 700 steps on the
    // light palette, its 400 steps on the dark one (the 700 steps measured 1.9-2.9:1 on
    // the dark cards, e2e-builder/dark.e2e.spec.ts).
    '--pb-success': status.success,
    '--pb-danger': status.danger,
    '--pb-info': status.info,
    '--pb-warning': status.warning,
    // The primary colour used AS TEXT on a surface (prices, the "Card" chip). On the
    // light palette it is the primary itself; on the dark one the primary is dark
    // enough for white text on it, so as text it is lightened to stay readable.
    '--pb-primary-text': dark
      ? `color-mix(in srgb, ${source.color.primary} 45%, #FFFFFF)`
      : source.color.primary,
    // The secondary colour used as text: the dark preset's secondary is a surface grey
    // (#374151, 1.4:1 as text on the cards), so in dark it reads as the muted colour.
    '--pb-secondary-text': dark ? source.color.muted : source.color.secondary,
    // Text ON a danger fill (the keypad's C): white on the light palette's red 700, near
    // black on the dark palette's red 300 (white on it measured 2.77:1).
    '--pb-on-danger': dark ? '#111827' : '#FFFFFF',
    // Text ON a primary fill (Encaisser, the quantity badge): white, or near black when
    // the brand colour is too pale for white to read (a yellow, a light teal).
    '--pb-on-primary': onPrimary(source.color.primary),

    '--pb-font': fontStackFor(source.typography.fontFamily),
    '--pb-font-size': px(fontPx),
    '--pb-font-weight': source.typography.fontWeight,
    '--pb-type-scale': String(density.typeScale),

    '--pb-radius': radius,
    '--pb-shadow': shadow,
    '--pb-pad': px(density.pad),
    '--pb-gap': px(density.gap),
    '--pb-target': px(density.target),

    '--pb-row-height': px(options.rowHeight ?? DEFAULT_ROW_HEIGHT_PX),
    '--pb-gutter': px(options.gutter ?? DEFAULT_GUTTER_PX),

    '--pb-motion-duration': source.motion.animations
      ? source.motion.animationSpeed === 'slow'
        ? '0.4s'
        : source.motion.animationSpeed === 'fast'
          ? '0.1s'
          : '0.2s'
      : '0s',
    '--pb-high-contrast': source.motion.highContrastMode ? '1' : '0',
  };
}

/**
 * Semantic state colours.
 *
 * Fixed, not derived: the whole reason a queue shows "ready" or a table shows
 * "awaiting bill" in a distinct colour is that they must stay distinguishable from
 * the brand palette the client may set to anything. Deriving them from
 * `color.primary` would make every client's queue the same colour and destroy the
 * distinction the widget exists to draw.
 */
const STATUS_COLORS = {
  success: '#15803D',
  danger: '#B91C1C',
  info: '#1D4ED8',
  warning: '#B45309',
} as const;

/**
 * The same states on the dark palette, >= 4.5:1 on its cards AND on their own 12-16%
 * tints (Tailwind 400 steps; danger is red 300: red 400 measured 4.43-4.48:1).
 */
export const DARK_STATUS_COLORS = {
  success: '#4ADE80',
  danger: '#FCA5A5',
  info: '#60A5FA',
  warning: '#FBBF24',
} as const;

/** The same bag as a React `style` object. */
export function tokenStyle(
  tokens: DesignTokens,
  options: TokenVariableOptions,
): CSSProperties {
  return tokenVariables(tokens, options) as CSSProperties;
}

/** Every variable name a widget may read. Pinned by a test so a rename cannot
 * silently drop one from the bag. */
export const TOKEN_VARIABLE_NAMES: readonly string[] = Object.keys(
  tokenVariables(DEFAULT_TOKENS, { mode: 'light' }),
);

/* -------------------------------------------------------------------------- */
/* Dark mode                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * What « Sombre » does to a theme: a dark base (page, cards, borders, text) under the
 * client's OWN brand colours. The same values as the POS (pos-template/src/theme/
 * posTheme.js DARK_BASE; tests/layout-renderer/posTheme.test.jsx compares the two), so
 * the editor shows exactly what the till will show. It used to be the portal's dark
 * preset, which also replaced the brand colour with an indigo.
 */
export const DARK_PRESET_OVERRIDES: Partial<DesignTokens['color']> = {
  background: '#0E1113',
  text: '#E8ECEC',
  muted: '#A3AEB3',
  cardBackground: '#171B1E',
  cardBorder: '#2A3135',
};

/** Whether the theme itself is dark (its page colour): it then IS the dark mode. */
export function isDarkPalette(tokens: DesignTokens): boolean {
  try {
    // Luminance below 0.2, the POS's rule, said as a contrast with white.
    return contrastRatio('#FFFFFF', tokens.color.background) > 1.05 / 0.25;
  } catch {
    return false;
  }
}

/** `tokens` in dark mode: on the dark base, brand colours kept; a dark theme is left as it is. */
export function withDarkPalette(tokens: DesignTokens): DesignTokens {
  if (isDarkPalette(tokens)) return tokens;
  return {
    ...tokens,
    color: { ...tokens.color, ...DARK_PRESET_OVERRIDES },
  };
}
