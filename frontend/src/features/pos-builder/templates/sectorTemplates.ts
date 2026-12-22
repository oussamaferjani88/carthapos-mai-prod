import { DEFAULT_BREAKPOINT, type Breakpoint } from '../contract/breakpoints';
import type { LayoutDocument } from '../contract/layoutDocument';
import type { WidgetType } from '../contract/widgetTypes';
import { WIDGET_DEFINITIONS } from '../widgets/registry';
import { DASHBOARD_PAGE_ID, posPages, usersPageInstance } from './posPages';

/**
 * The six sector templates.
 *
 * WHAT THIS IS FOR. A blank canvas is honest but unhelpful: a restaurant operator
 * opening the builder for the first time has no idea that a POS layout is a grid
 * of widgets, let alone which ones. A template gives them a layout that already
 * works, which they then adjust. That is the whole point of the Templates panel.
 *
 * WHAT A TEMPLATE PRODUCES. Every sector seeds the SAME two reference screens —
 * Dashboard then Sales — authored cell-by-cell in `posPages.ts` against the exact
 * geometry in `FIDELITY_SPEC.md` §F.2/§F.3. There used to be six different
 * row-based layouts here, one per trade, whose widths were apportioned and whose
 * heights were derived. That engine was deleted: the product ships one reference
 * POS, and the sector id now only selects the catalog row the operator picks,
 * not a different arrangement. Keeping six near-identical copies of the same two
 * pages would have been six places to fix every future geometry change.
 *
 * WHY THEY ARE FUNCTIONS. Applying a template returns a fresh document with
 * freshly built pages every call, so applying the same template twice produces
 * two independent documents rather than two references to one.
 *
 * WHAT IT DOES NOT TOUCH. The caller's `tokens`, `schemaVersion` and
 * `defaultBreakpoint` are carried through unchanged. A template changes the
 * LAYOUT; the tenant's brand is theirs, and re-seeding it here would silently
 * discard a theme the operator had already chosen.
 */

export type SectorId = 'restaurant' | 'cafe' | 'retail' | 'grocery' | 'services' | 'pharmacy';

export const SECTOR_IDS: readonly SectorId[] = [
  'restaurant',
  'cafe',
  'retail',
  'grocery',
  'services',
  'pharmacy',
];

export interface SectorTemplate {
  readonly id: SectorId;
  /** i18n key under `posBuilder:templates.bySector`. */
  readonly labelKey: string;
  readonly descriptionKey: string;
}

export const SECTOR_TEMPLATES: readonly SectorTemplate[] = [
  {
    id: 'restaurant',
    labelKey: 'templates.bySector.restaurant',
    descriptionKey: 'templates.description.restaurant',
  },
  {
    id: 'cafe',
    labelKey: 'templates.bySector.cafe',
    descriptionKey: 'templates.description.cafe',
  },
  {
    id: 'retail',
    labelKey: 'templates.bySector.retail',
    descriptionKey: 'templates.description.retail',
  },
  {
    id: 'grocery',
    labelKey: 'templates.bySector.grocery',
    descriptionKey: 'templates.description.grocery',
  },
  {
    id: 'services',
    labelKey: 'templates.bySector.services',
    descriptionKey: 'templates.description.services',
  },
  {
    id: 'pharmacy',
    labelKey: 'templates.bySector.pharmacy',
    descriptionKey: 'templates.description.pharmacy',
  },
];

/**
 * The template a fresh builder seeds when there is nothing saved to load. Every
 * sector produces the same two pages, so the id is cosmetic; `cafe` is chosen so
 * the reference the product demos is what an operator sees on first open.
 */
export const DEFAULT_SECTOR_TEMPLATE_ID: SectorId = 'cafe';

/** The catalog row for a sector, or `undefined` when the id is not one of the six. */
export function sectorTemplate(id: SectorId): SectorTemplate | undefined {
  return SECTOR_TEMPLATES.find((template) => template.id === id);
}

/**
 * Replace the document's pages with the reference pages (Dashboard, Sales, Stock,
 * Reports, Settings) and the Users page, and open on the Dashboard.
 *
 * Returns a NEW document with the caller's tokens, schema version and breakpoint
 * preserved, so the caller's state is never mutated and `document/replace` has a
 * clean before/after to push onto the undo stack. The Templates panel dispatches
 * that action, which makes applying a template undoable with the ordinary
 * Ctrl+Z — no dedicated `template/apply` action exists, and adding one that
 * duplicates `document/replace` would give the undo stack two ways to say the
 * same thing.
 */
export function applyTemplate(document: LayoutDocument, id: SectorId): LayoutDocument {
  const template = sectorTemplate(id);
  if (!template) throw new Error(`[pos-builder] unknown sector template "${id}"`);

  return {
    ...document,
    // The five reference pages, then the Users page (gated by the `user-management`
    // permission in the POS), exactly as every design ends.
    pages: [...posPages(), usersPageInstance()],
    activePageId: DASHBOARD_PAGE_ID,
    defaultBreakpoint: (document.defaultBreakpoint ?? DEFAULT_BREAKPOINT) as Breakpoint,
  };
}

/** Registry types, re-exported so tests and panels agree on one source. */
export const TEMPLATE_WIDGET_TYPES: readonly WidgetType[] = WIDGET_DEFINITIONS.map(
  (definition) => definition.type,
);
