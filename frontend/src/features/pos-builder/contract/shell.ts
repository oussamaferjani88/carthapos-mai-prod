import { z } from 'zod';

/**
 * The POS shell: the fixed chrome around the editable grid (sidebar, header,
 * footer). A document may carry it as an OPTIONAL top-level `shell`; a document
 * without one is today's shell, so every saved document renders exactly as before
 * and no schema version bump is needed (an older editor simply drops the field).
 *
 *   rail     64px icon rail on the left (the reference POS, the default)
 *   labeled  a wider left sidebar, icon + label on every item
 *   top      no left sidebar: a horizontal navigation bar under the header
 *   bottom   no left sidebar: large touch keys along the bottom, in place of the footer
 *
 * and its optional TONE (absent = brand, today's look):
 *
 *   brand    the navigation in the brand primary, white icons
 *   light    white like the header, a 1px border, muted icons, the active item
 *            tinted with the primary
 *   ink      near black, the active item lit with the primary
 *
 * and its optional SIDE for the rail / labeled sidebar (absent = left, today's look):
 *
 *   left     the sidebar before the page
 *   right    the sidebar after the page (the top and bottom menus ignore it)
 */
export const SIDEBAR_VARIANTS = ['rail', 'labeled', 'top', 'bottom'] as const;
export type SidebarVariant = (typeof SIDEBAR_VARIANTS)[number];

export const SIDEBAR_TONES = ['brand', 'light', 'ink'] as const;
export type SidebarTone = (typeof SIDEBAR_TONES)[number];

/** The header bar's colour: the card colour (absent, today's look), the brand, or ink. */
export const HEADER_TONES = ['light', 'brand', 'ink'] as const;
export type HeaderTone = (typeof HEADER_TONES)[number];

export const SIDEBAR_SIDES = ['left', 'right'] as const;
export type SidebarSide = (typeof SIDEBAR_SIDES)[number];

export const shellSchema = z.object({
  sidebar: z.enum(SIDEBAR_VARIANTS),
  tone: z.enum(SIDEBAR_TONES).optional(),
  side: z.enum(SIDEBAR_SIDES).optional(),
  header: z.enum(HEADER_TONES).optional(),
});
export type Shell = z.infer<typeof shellSchema>;

export const DEFAULT_SHELL: Shell = { sidebar: 'rail' };

/**
 * Which design the document was last built from (`designs/`), so the gallery can
 * say "applied" or "customised". The pages that are not made of blocks are also drawn
 * after it (`designs/pageStyles.ts`), so it must stay when a design is customised.
 */
export const appliedDesignSchema = z.object({
  id: z.string().min(1).max(64),
});
export type AppliedDesign = z.infer<typeof appliedDesignSchema>;

/** The shell a document renders with: its own, or today's when it has none. */
export function shellOf(document: { readonly shell?: Shell }): Shell {
  return document.shell ?? DEFAULT_SHELL;
}

/**
 * The shell after a change, in canonical form: `tone: 'brand'` and `side: 'left'` are
 * the defaults and are stored as ABSENT (as in every document written before they
 * existed), so switching to Light / Right and back gives back the same shell.
 */
export function nextShell(current: Shell, patch: Partial<Shell>): Shell {
  const merged = { ...current, ...patch };
  const { tone, side, header, ...rest } = merged;
  return {
    ...rest,
    ...(tone && tone !== 'brand' ? { tone } : {}),
    ...(side === 'right' ? { side } : {}),
    ...(header && header !== 'light' ? { header } : {}),
  };
}

/** The menu runs across the page (top or bottom) instead of standing beside it. */
export function isAcross(sidebar: SidebarVariant | undefined): boolean {
  return sidebar === 'top' || sidebar === 'bottom';
}

/** The side the sidebar sits on; always left for a menu across the page. */
export function sideOf(shell: Shell | undefined): SidebarSide {
  return shell && !isAcross(shell.sidebar) && shell.side === 'right' ? 'right' : 'left';
}

/** Two shells draw the same chrome (an absent tone is `brand`, an absent side `left`). */
export function sameShell(a: Shell | undefined, b: Shell | undefined): boolean {
  const left = nextShell(a ?? DEFAULT_SHELL, {});
  const right = nextShell(b ?? DEFAULT_SHELL, {});
  return left.sidebar === right.sidebar && left.tone === right.tone && left.side === right.side && left.header === right.header;
}
