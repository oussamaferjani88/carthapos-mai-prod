/**
 * The POS's ONE colour system.
 *
 * Every page, dialog and component of the generated POS reads the same CSS variables
 * (the shadcn names Tailwind maps in App.css: --background, --card, --primary, --border,
 * --muted-foreground..., plus the states --success, --warning, --info, --destructive).
 * They are computed HERE from the client's design and set on <html>, with the `dark`
 * class when the palette is dark. Nothing else writes colours on <html>: before this,
 * POSConfiguration wrote a second set (--color-*) over Tailwind's own, and ~1,800
 * hard-coded classes (bg-card, text-foreground...) ignored both, so a dark design only
 * darkened some areas.
 *
 * Source, in order:
 *   1. the design document's colours (config.layout.document.tokens.color), the editor's
 *      model + theme + the client's own colour changes;
 *   2. the legacy flat theme (config.theme: primaryColor, backgroundColor...);
 *   3. the defaults below: CarthaPOS's own black, what a till shows before its activation.
 * Appearance: the design's `appearance` (editor: Clair / Sombre / Auto), else
 * config.theme.appearance, 'light' | 'dark' | 'auto' (auto follows the computer); else
 * the palette decides (a dark background is the dark mode).
 */

const DEFAULT_COLORS = Object.freeze({
  primary: '#111317',
  secondary: '#334155',
  accent: '#B45309',
  background: '#F6F5F2',
  text: '#1A1D1F',
  muted: '#5A6267',
  cardBackground: '#FFFFFF',
  cardBorder: '#E3E1DC',
});

/** The fixed state colours, contrast-checked on each palette (same values as the editor's widgets). */
const STATES = Object.freeze({
  light: { success: '#15803D', warning: '#B45309', info: '#1D4ED8', destructive: '#B91C1C' },
  dark: { success: '#4ADE80', warning: '#FBBF24', info: '#60A5FA', destructive: '#FCA5A5' },
});

/** The dark palette a light design switches to when the appearance asks for dark. */
const DARK_BASE = Object.freeze({
  background: '#0E1113',
  cardBackground: '#171B1E',
  cardBorder: '#2A3135',
  text: '#E8ECEC',
  muted: '#A3AEB3',
});

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value) {
  return typeof value === 'string' && HEX.test(value.trim());
}

function rgb(hex) {
  let h = hex.trim().slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function toHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** `a` mixed with `b`: weight of `b` in 0..1. */
export function mix(a, b, weight) {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * weight));
}

/** WCAG relative luminance. */
export function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** The text colour that reads best on `fill`: white or the near-black ink. */
export function onColor(fill, dark = '#111416') {
  return contrast(fill, '#FFFFFF') >= contrast(fill, dark) ? '#FFFFFF' : dark;
}

/**
 * Text on a primary fill (a button label): white, unless the brand colour is too pale for
 * it (3:1, WCAG's bar for large bold text and controls), then near black. The editor's
 * blocks use the same rule (`--pb-on-primary`).
 */
export function onPrimaryFill(primary) {
  return contrast('#FFFFFF', primary) >= 3 ? '#FFFFFF' : '#111416';
}

/**
 * `color` made readable AS TEXT on `surface` (>= 4.5:1): lightened on a dark surface,
 * darkened on a light one, in small steps; the colour itself when it already reads.
 */
export function readableOn(color, surface) {
  if (contrast(color, surface) >= 4.5) return color;
  const towards = luminance(surface) < 0.2 ? '#FFFFFF' : '#000000';
  for (let w = 0.1; w <= 1; w += 0.1) {
    const candidate = mix(color, towards, w);
    if (contrast(candidate, surface) >= 4.5) return candidate;
  }
  return towards === '#FFFFFF' ? '#FFFFFF' : '#111416';
}

/** The design's colours, completed with the defaults (a bad or missing value is replaced). */
export function colorsFromConfig(config) {
  const fromDocument = config?.layout?.document?.tokens?.color;
  const t = config?.theme || {};
  const fromTheme = {
    primary: t.primaryColor,
    secondary: t.secondaryColor,
    accent: t.accentColor,
    background: t.backgroundColor,
    text: t.textColor,
    muted: t.textMutedColor,
    cardBackground: t.cardBackgroundColor,
    cardBorder: t.cardBorderColor,
  };
  const source = fromDocument && typeof fromDocument === 'object' ? fromDocument : fromTheme;
  const colors = {};
  for (const [key, fallback] of Object.entries(DEFAULT_COLORS)) {
    colors[key] = isHexColor(source[key]) ? source[key].trim() : fallback;
  }
  return colors;
}

/** 'light' or 'dark' for this config (and, for 'auto', the computer's preference). */
export function appearanceFor(config, colors = colorsFromConfig(config), prefersDark = false) {
  // A theme that is itself dark IS the dark mode: « Clair » cannot lighten it halfway.
  if (luminance(colors.background) < 0.2) return 'dark';
  const asked = config?.layout?.document?.appearance ?? config?.theme?.appearance;
  if (asked === 'dark' || asked === 'light') return asked;
  if (asked === 'auto') return prefersDark ? 'dark' : 'light';
  return 'light';
}

/**
 * The full variable set for one palette.
 * @returns {{ mode: 'light'|'dark', vars: Record<string, string> }}
 */
export function posThemeVars(config, { prefersDark = false } = {}) {
  const design = colorsFromConfig(config);
  const mode = appearanceFor(config, design, prefersDark);
  const paletteIsDark = luminance(design.background) < 0.2;
  // A light design shown in dark mode keeps its brand colours on the dark base.
  const c = mode === 'dark' && !paletteIsDark ? { ...design, ...DARK_BASE } : design;
  const dark = mode === 'dark';
  const base = dark ? STATES.dark : STATES.light;

  const background = c.background;
  const card = c.cardBackground;
  const foreground = readableOn(c.text, card);
  const muted = mix(card, foreground, dark ? 0.08 : 0.05);
  // Muted text sits on cards AND on muted fills (table headers, chips): readable on both.
  const mutedForeground = readableOn(readableOn(c.muted, card), muted);
  const primary = c.primary;
  const primaryText = readableOn(primary, card);
  const border = c.cardBorder;
  // Each state is used as text on its own soft fill (a « Rupture » chip) and as a fill:
  // nudged until it reads on that soft fill, on this palette's cards.
  const states = {};
  const soft = {};
  for (const [name, value] of Object.entries(base)) {
    const fill = mix(card, value, dark ? 0.2 : 0.1);
    soft[name] = fill;
    states[name] = readableOn(value, fill);
  }

  const vars = {
    '--background': background,
    '--foreground': foreground,
    '--card': card,
    '--card-foreground': foreground,
    '--popover': card,
    '--popover-foreground': foreground,
    '--primary': primary,
    '--primary-foreground': onPrimaryFill(primary),
    // The primary used as TEXT or an outline on cards (prices, links): readable in dark too.
    '--primary-text': primaryText,
    '--primary-soft': mix(card, primary, dark ? 0.22 : 0.12),
    '--secondary': muted,
    '--secondary-foreground': foreground,
    '--muted': muted,
    '--muted-foreground': mutedForeground,
    '--accent': mix(card, primary, dark ? 0.16 : 0.08),
    '--accent-foreground': foreground,
    '--destructive': states.destructive,
    '--destructive-foreground': onColor(states.destructive),
    '--destructive-soft': soft.destructive,
    '--success': states.success,
    '--success-foreground': onColor(states.success),
    '--success-soft': soft.success,
    '--warning': states.warning,
    '--warning-foreground': onColor(states.warning),
    '--warning-soft': soft.warning,
    '--info': states.info,
    '--info-foreground': onColor(states.info),
    '--info-soft': soft.info,
    '--border': border,
    '--input': border,
    '--ring': primaryText,
    '--sidebar': card,
    '--sidebar-foreground': foreground,
    '--sidebar-primary': primary,
    '--sidebar-primary-foreground': onPrimaryFill(primary),
    '--sidebar-accent': mix(card, primary, dark ? 0.22 : 0.12),
    '--sidebar-accent-foreground': primaryText,
    '--sidebar-border': border,
    '--sidebar-ring': primaryText,
    // The older names some template CSS still reads: the same values, never a second palette.
    '--color-background': background,
    '--color-card-background': card,
    '--color-text': foreground,
    '--color-text-muted': mutedForeground,
    '--color-border': border,
    '--primary-color': primary,
    '--secondary-color': c.secondary,
    '--accent-color': c.accent,
    '--background-color': background,
    '--text-color': foreground,
    '--text-muted-color': mutedForeground,
    '--card-border-color': border,
  };
  return { mode, vars, colors: { ...c, text: foreground, muted: mutedForeground } };
}

/**
 * The editor widgets' variables (--pb-*) for a design page or the design's menu frame,
 * from the SAME theme as the rest of the POS: the design's tokens with the resolved
 * colours (a dark base in dark mode, the client's brand colours kept), and the state
 * colours readable on that palette. `tokenVariables` is the vendored editor function
 * (passed in, so this module stays plain JS).
 */
export function resolvedTokens(config, tokens, options = {}) {
  return { ...tokens, color: { ...tokens.color, ...posThemeVars(config, options).colors } };
}

export function widgetVars(config, tokens, tokenVariables, options = {}) {
  const theme = posThemeVars(config, options);
  const resolved = { ...tokens, color: { ...tokens.color, ...theme.colors } };
  const v = theme.vars;
  return {
    ...tokenVariables(resolved, { mode: 'light' }),
    '--pb-success': v['--success'],
    '--pb-danger': v['--destructive'],
    '--pb-info': v['--info'],
    '--pb-warning': v['--warning'],
    '--pb-primary-text': v['--primary-text'],
    '--pb-secondary-text': theme.mode === 'dark' ? v['--muted-foreground'] : resolved.color.secondary,
    '--pb-on-danger': v['--destructive-foreground'],
  };
}

/**
 * Apply the theme to <html> (or `root`): the variables, the `dark` class, and the
 * colour-scheme so native controls (scrollbars, date pickers) follow.
 */
export function applyPosTheme(config, root = typeof document === 'undefined' ? null : document.documentElement, options = {}) {
  if (!root) return null;
  const prefersDark = options.prefersDark ?? (typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false);
  const theme = posThemeVars(config, { prefersDark });
  for (const [name, value] of Object.entries(theme.vars)) root.style.setProperty(name, value);
  root.classList.toggle('dark', theme.mode === 'dark');
  root.style.colorScheme = theme.mode;
  return theme;
}

export { DEFAULT_COLORS };
