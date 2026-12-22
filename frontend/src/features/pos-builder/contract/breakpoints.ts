/**
 * Breakpoints for the layout document.
 *
 * The builder keeps an independent `Placement[]` per breakpoint. Column counts
 * are the grid contract; `minWidth` is only used by the builder's device-frame
 * chrome so the designer can see the layout at POS terminal sizes.
 */

export const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;

export type Breakpoint = (typeof BREAKPOINTS)[number];

/** Grid columns available at each breakpoint. `desktop` is the 12-column grid. */
export const BREAKPOINT_COLUMNS: Record<Breakpoint, number> = {
  desktop: 12,
  tablet: 8,
  mobile: 4,
};

/** Minimum viewport width, in px, used by the builder device frame. */
export const BREAKPOINT_MIN_WIDTH: Record<Breakpoint, number> = {
  desktop: 1280,
  tablet: 768,
  mobile: 0,
};

/** The breakpoint the builder opens on, and the one layouts are authored in. */
export const DEFAULT_BREAKPOINT: Breakpoint = 'desktop';

export function isBreakpoint(value: unknown): value is Breakpoint {
  return (
    typeof value === 'string' &&
    (BREAKPOINTS as readonly string[]).includes(value)
  );
}

export function columnsFor(breakpoint: Breakpoint): number {
  return BREAKPOINT_COLUMNS[breakpoint];
}

/**
 * The narrowest breakpoint whose `minWidth` the given width satisfies.
 * Falls back to `mobile` (the zero-width breakpoint).
 */
export function breakpointForWidth(width: number): Breakpoint {
  if (width >= BREAKPOINT_MIN_WIDTH.desktop) return 'desktop';
  if (width >= BREAKPOINT_MIN_WIDTH.tablet) return 'tablet';
  return 'mobile';
}