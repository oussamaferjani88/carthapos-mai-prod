import type { CSSProperties } from 'react';

/**
 * Token-driven style helpers shared by the 21 widgets.
 *
 * Every one of these is a pure function of its props and reads its colours,
 * radius, shadow, spacing and font from the `--pb-*` variables that
 * `WidgetFrame` attaches to the enclosing frame. No widget may hardcode a colour,
 * a radius in px, or a font stack — that is what makes a single token edit visible
 * everywhere at once.
 *
 * Kept in a `.ts` file (not `.tsx`) so this module contains no components and
 * Fast Refresh stays intact during development.
 */

/** Root styles every widget uses: token font, token surface, token border. */
export function widgetRootStyle(extra?: CSSProperties): CSSProperties {
  return {
    fontFamily: 'var(--pb-font)',
    fontSize: 'var(--pb-font-size)',
    fontWeight: 'var(--pb-font-weight)',
    color: 'var(--pb-text)',
    background: 'var(--pb-surface)',
    borderColor: 'var(--pb-border)',
    borderRadius: 'var(--pb-radius)',
    boxShadow: 'var(--pb-shadow)',
    ...extra,
  };
}

/** A card: surface + border + radius + shadow. */
export function cardStyle(extra?: CSSProperties): CSSProperties {
  return widgetRootStyle({
    borderWidth: '1px',
    borderStyle: 'solid',
    padding: 'var(--pb-pad)',
    ...extra,
  });
}

/** Single-line truncation that cannot overflow its box. */
export const truncateStyle: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
};

/** Multi-line truncation for body copy. */
export function clampStyle(lines: number): CSSProperties {
  return {
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    minWidth: 0,
  };
}

/**
 * Clamp for every interactive-looking element.
 *
 * 44px is the WCAG 2.5.5 / platform touch-target floor, and `guardrails`
 * picks the smallest grid span whose block height clears it (`MIN_TARGET_ROWS`,
 * 2 rows = 52px), so a widget's internal control always fits the cell holding it.
 */
export function targetStyle(extra?: CSSProperties): CSSProperties {
  return {
    minHeight: 'var(--pb-target)',
    minWidth: 'var(--pb-target)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'calc(var(--pb-gap) / 2)',
    borderRadius: 'var(--pb-radius)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    fontFamily: 'var(--pb-font)',
    fontSize: 'var(--pb-font-size)',
    ...extra,
  };
}

/** Primary-coloured variant of {@link targetStyle}. */
export function primaryTargetStyle(extra?: CSSProperties): CSSProperties {
  return targetStyle({
    background: 'var(--pb-primary)',
    color: 'var(--pb-on-primary, #ffffff)',
    borderColor: 'var(--pb-primary)',
    ...extra,
  });
}

/** Muted text: secondary labels, prices, hints. */
export function mutedTextStyle(extra?: CSSProperties): CSSProperties {
  return { color: 'var(--pb-muted)', ...extra };
}

/**
 * The KPI tile's tint palette (`FIDELITY_SPEC.md` §A.1).
 *
 * These are the raw swatch hexes the real dashboard paints its KPI icon chips
 * with — part of the reference layout, not a theme role — plus `primary`, which
 * DOES resolve through the token so a rebrand carries the default tile with it.
 * They live in this `.ts` module (never a `.tsx` widget) so the widget layer's
 * "no literal colours in a component" rule still holds: `KpiTile` reads the map,
 * it does not spell a hex itself.
 */
export type KpiTint = 'primary' | 'green' | 'blue' | 'purple' | 'teal' | 'yellow' | 'red';

/** The tints, in the order the inspector offers them. */
export const KPI_TINT_OPTIONS: readonly KpiTint[] = [
  'primary',
  'green',
  'blue',
  'purple',
  'teal',
  'yellow',
  'red',
];

const KPI_TINTS: Readonly<Record<KpiTint, { readonly fg: string; readonly bg: string }>> = {
  primary: {
    // The KPI value and icon are TEXT on the card: the text variant of the primary.
    fg: 'var(--pb-primary-text, var(--pb-primary))',
    bg: 'color-mix(in srgb, var(--pb-primary) 14%, var(--pb-surface))',
  },
  green: { fg: '#22c55e', bg: '#dcfce7' },
  blue: { fg: '#3b82f6', bg: '#dbeafe' },
  purple: { fg: '#8b5cf6', bg: '#ede9fe' },
  teal: { fg: '#14b8a6', bg: '#ccfbf1' },
  yellow: { fg: '#f59e0b', bg: '#fef3c7' },
  red: { fg: '#ef4444', bg: '#fee2e2' },
};

/** Foreground/background for a tint; an unknown name degrades to `primary`. */
export function kpiTint(tint: KpiTint): { readonly fg: string; readonly bg: string } {
  return KPI_TINTS[tint] ?? KPI_TINTS.primary;
}

/**
 * The five-tone palette for a status badge (`entity-table`, `record-cards`).
 *
 * One shared map rather than one per widget, so a cancelled appointment and a
 * cancelled prescription are drawn in the same colour by construction.
 */
export type StatusTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_COLORS: Readonly<Record<StatusTone, string>> = {
  ok: 'var(--pb-success)',
  warn: 'var(--pb-warning)',
  danger: 'var(--pb-danger)',
  info: 'var(--pb-primary)',
  neutral: 'var(--pb-muted)',
};

export function toneColor(tone: StatusTone): string {
  return TONE_COLORS[tone];
}

/**
 * A figure is never cut: its size comes down until it fits the card. `beside` is the room (px)
 * the padding, an icon or a pill take on its line.
 */
export function figureSize(value: string, max: number, beside: number): string {
  return `clamp(12px, calc((100cqi - ${beside}px) / ${(Math.max(1, value.length) * 0.6).toFixed(1)}), ${max}px)`;
}

/**
 * A list in a card too low for all its rows: whole rows only, never rows squeezed onto
 * each other. The rows that do not fit wrap into a second column, outside the card.
 * Goes with {@link wholeRow} on each row.
 */
export const wholeRows: CSSProperties = { flexWrap: 'wrap', alignContent: 'flex-start', overflow: 'hidden' };
export const wholeRow = (height: number): CSSProperties => ({ flex: `1 1 ${height}px`, width: '100%' });
