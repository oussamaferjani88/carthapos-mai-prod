import type { CSSProperties } from 'react';

/**
 * Coloured panels. Setting these variables on an element repaints everything inside it
 * (text, borders, buttons all read `--pb-*`), so a dark ticket or a brand-coloured header
 * is the same component on another surface, and it follows the client's theme.
 */

type Vars = CSSProperties & Record<`--pb-${string}`, string>;

/** A near-black panel, faintly tinted with the brand colour. Readable in light and dark. */
export const INK_SURFACE: Vars = {
  '--pb-surface': 'color-mix(in srgb, var(--pb-primary) 9%, #14171A)',
  '--pb-text': '#F4F6F6',
  '--pb-muted': '#A9B2B6',
  '--pb-border': 'rgba(255, 255, 255, 0.13)',
  '--pb-primary-text': 'color-mix(in srgb, var(--pb-primary) 45%, #FFFFFF)',
  '--pb-success': '#4ADE80',
  '--pb-danger': '#FCA5A5',
  '--pb-warning': '#FBBF24',
};

/** The brand colour itself as the panel. */
export const BRAND_SURFACE: Vars = {
  '--pb-surface': 'var(--pb-primary)',
  '--pb-text': 'var(--pb-on-primary, #FFFFFF)',
  '--pb-muted': 'color-mix(in srgb, var(--pb-on-primary, #FFFFFF) 88%, var(--pb-primary))',
  '--pb-border': 'color-mix(in srgb, var(--pb-on-primary, #FFFFFF) 20%, var(--pb-primary))',
  '--pb-success': 'var(--pb-on-primary, #FFFFFF)',
  '--pb-danger': 'var(--pb-on-primary, #FFFFFF)',
};

/** Back to plain paper inside a coloured panel (a menu opened from the header). */
export const PAPER_SURFACE: Vars = {
  '--pb-surface': '#FFFFFF',
  '--pb-text': '#1A1D1F',
  '--pb-muted': '#5A6267',
  '--pb-border': '#E3E1DC',
  '--pb-danger': '#B91C1C',
};
