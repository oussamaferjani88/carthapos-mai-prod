import type { DesignTokens } from '../contract/designTokens';

/**
 * WCAG 2.x contrast helpers for the Theme panel's non-blocking AA warnings.
 *
 * SCOPE. The panel evaluates four pairs over the CURRENT palette and shows a
 * warning (never a refusal) with the measured ratio: text/background,
 * muted/background, the on-primary text/primary, and text/surface
 * (cardBackground). The widgets that place white text on a primary surface
 * (LogoImage chip, HeaderBar identity chip, KPI accents) justify the
 * on-primary pair; see `widgets/LogoImage.tsx` and `widgets/KpiTile.tsx`.
 *
 * HEX ONLY, PER THE SCHEMA CONTRACT. `DesignTokens.color` is validated by
 * `hexColorSchema` (`#rgb` / `#rrggbb`), and the extended alpha forms from
 * `hexColorExtendedSchema` are exercised here so the parser cannot be broken by
 * a future schema widening. Anything else throws — a hostile value must fail
 * loudly in a test, not silently return 21:1.
 *
 * ALPHA. A foreground with alpha is composited over its pair's background; a
 * background with alpha is composited over white. Documented in `parse` so the
 * two partners of a pair never disagree about the backdrop.
 */

export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const HEX_RE = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

/**
 * Parses `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`. Throws on anything else,
 * mirroring the strict schemas so a hostile string becomes a test failure.
 */
export function parseHexColor(value: string): Rgba {
  const hex = value.trim();
  if (!HEX_RE.test(hex)) {
    throw new Error(`[pos-builder] expected #rgb/#rgba/#rrggbb/#rrggbbaa, got "${value}"`);
  }

  const digits = hex.slice(1);
  if (digits.length === 3 || digits.length === 4) {
    const [r, g, b, a] = digits.split('');
    return {
      r: parseInt(`${r!}${r!}`, 16),
      g: parseInt(`${g!}${g!}`, 16),
      b: parseInt(`${b!}${b!}`, 16),
      a: digits.length === 4 ? parseInt(`${a!}${a!}`, 16) / 255 : 1,
    };
  }
  return {
    r: parseInt(digits.slice(0, 2), 16),
    g: parseInt(digits.slice(2, 4), 16),
    b: parseInt(digits.slice(4, 6), 16),
    a: digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1,
  };
}

/** Composites an alpha foreground over an opaque backdrop, all channels 0-255. */
function composite(fg: Rgba, bg: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  const out = (channel: 'r' | 'g' | 'b'): number =>
    fg.a * fg[channel] + (1 - fg.a) * bg[channel];
  return { r: out('r'), g: out('g'), b: out('b') };
}

/**
 * The pair's effective foreground and background channels. An alpha foreground
 * composites over the background; an alpha background composites over white.
 */
function resolvePair(
  fgHex: string,
  bgHex: string,
): { fg: { r: number; g: number; b: number }; bg: { r: number; g: number; b: number } } {
  const fg = parseHexColor(fgHex);
  const rawBg = parseHexColor(bgHex);
  const bg = composite(rawBg, { r: 255, g: 255, b: 255 });
  return { fg: composite(fg, bg), bg };
}

/** WCAG relative luminance of a resolved channel triple, 0-1. */
function luminance(rgb: { r: number; g: number; b: number }): number {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b)
  );
}

/**
 * WCAG contrast ratio of `fgHex` over `bgHex`, >= 1:1. The lighter of the two
 * resolved colors is always the numerator, so the ratio is never inverted.
 */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const { fg, bg } = resolvePair(fgHex, bgHex);
  const lFg = luminance(fg);
  const lBg = luminance(bg);
  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  return (lighter + 0.05) / (darker + 0.05);
}

/** WCAG AA normal-text threshold: >= 4.5:1. */
export const AA_CONTRAST = 4.5;

/** Rounds to one decimal without trailing ".0": 4.53 -> "4.5", 21 -> "21". */
export function formatRatio(ratio: number): string {
  const rounded = Math.round(ratio * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}:1`;
}

/**
 * A contrast pair the Theme panel reports on. `fg`/`bg` are the hex values
 * actually compared (already composited semantics handled by `contrastRatio`).
 */
export interface ContrastPair {
  /** Stable id, mapped to i18n by the panel. */
  readonly id: 'textOnBackground' | 'mutedOnBackground' | 'onPrimary' | 'textOnSurface';
  readonly fg: string;
  readonly bg: string;
  readonly ratio: number;
  readonly passes: boolean;
}

/**
 * Text on a primary fill: white, unless the brand colour is too pale for a button label
 * (3:1, WCAG's bar for large bold text and controls), then near black. Same rule as the
 * POS's `--primary-foreground`.
 */
export function onPrimary(primary: string): string {
  try {
    return contrastRatio('#FFFFFF', primary) >= 3 ? '#FFFFFF' : '#111416';
  } catch {
    return '#FFFFFF';
  }
}

/**
 * The Theme panel's four pairs over the palette currently being previewed.
 *
 * Pass the tokens AFTER dark-palette overrides have been applied, so the
 * warnings describe exactly what the canvas is showing (the panel calls this
 * with `withDarkPalette(tokens)` in dark preview).
 */
export function themeContrastChecks(tokens: DesignTokens): readonly ContrastPair[] {
  const { color } = tokens;
  const pairs: Array<[ContrastPair['id'], string, string]> = [
    ['textOnBackground', color.text, color.background],
    ['mutedOnBackground', color.muted, color.background],
    ['onPrimary', onPrimary(color.primary), color.primary],
    ['textOnSurface', color.text, color.cardBackground],
  ];

  return pairs.map(([id, fg, bg]) => {
    const ratio = contrastRatio(fg, bg);
    return { id, fg, bg, ratio, passes: ratio >= AA_CONTRAST };
  });
}