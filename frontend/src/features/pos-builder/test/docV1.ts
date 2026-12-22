import { DEFAULT_BREAKPOINT } from '../contract/breakpoints';
import { DEFAULT_TOKENS } from '../contract/designTokens';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import type { LayoutDocument } from '../contract/layoutDocument';

/**
 * A populated, valid `LayoutDocument` shared by the Phase 4 tests.
 *
 * `validDocument()` in `test/fixtures.ts` holds one widget on one breakpoint. The
 * canvas, the template tests and the token-scoping tests all need a document that
 * exercises several widgets across several breakpoints at once, so it lives here
 * rather than being rebuilt in each file — one definition, one truth about what
 * the canvas is looking at.
 *
 * Placement maths is written out by hand against `BREAKPOINT_COLUMNS` (12 / 8 / 4)
 * and `gridMetrics`' 22px row height, because a template that silently overflowed
 * its grid would make every canvas assertion pass for the wrong reason.
 */
function doc(): LayoutDocument {
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    tokens: structuredClone(DEFAULT_TOKENS),
    pages: [
      {
        pageId: 'page-1',
        name: 'Ventes',
        requiresModule: 'sales',
        instances: [
          { instanceId: 'w-header', type: 'header-bar', props: {}, required: true, singleton: true },
          { instanceId: 'w-search', type: 'search-barcode', props: {}, requiresModule: ['barcode'] },
          { instanceId: 'w-grid', type: 'product-grid', props: { columns: 3 } },
          { instanceId: 'w-cart', type: 'cart', props: {}, singleton: true },
          { instanceId: 'w-queue', type: 'order-queue', props: {}, requiresModule: ['kitchen'] },
          {
            instanceId: 'w-suspended',
            type: 'table-map',
            props: {},
            requiresModule: ['tables'],
            suspended: true,
          },
        ],
        placements: {
          desktop: [
            { instanceId: 'w-header', x: 0, y: 0, w: 12, h: 3 },
            { instanceId: 'w-search', x: 0, y: 3, w: 12, h: 3 },
            { instanceId: 'w-grid', x: 0, y: 6, w: 8, h: 9 },
            { instanceId: 'w-cart', x: 8, y: 6, w: 4, h: 9 },
            { instanceId: 'w-queue', x: 0, y: 15, w: 7, h: 6 },
            { instanceId: 'w-suspended', x: 7, y: 15, w: 5, h: 6 },
          ],
          tablet: [
            { instanceId: 'w-header', x: 0, y: 0, w: 8, h: 3 },
            { instanceId: 'w-search', x: 0, y: 3, w: 8, h: 3 },
            { instanceId: 'w-grid', x: 0, y: 6, w: 8, h: 8 },
            { instanceId: 'w-cart', x: 0, y: 14, w: 8, h: 6 },
          ],
          mobile: [
            { instanceId: 'w-header', x: 0, y: 0, w: 4, h: 3 },
            { instanceId: 'w-search', x: 0, y: 3, w: 4, h: 3 },
            { instanceId: 'w-grid', x: 0, y: 6, w: 4, h: 6 },
            { instanceId: 'w-cart', x: 0, y: 12, w: 4, h: 5 },
          ],
        },
      },
      {
        pageId: 'page-2',
        name: 'Cuisine',
        requiresModule: 'kitchen',
        instances: [
          { instanceId: 'k-queue', type: 'order-queue', props: {}, requiresModule: ['kitchen'] },
        ],
        placements: {
          desktop: [{ instanceId: 'k-queue', x: 0, y: 0, w: 12, h: 12 }],
          tablet: [],
          mobile: [],
        },
      },
    ],
    activePageId: 'page-1',
    defaultBreakpoint: DEFAULT_BREAKPOINT,
  };
}

export const DOC_V1: LayoutDocument = doc();

/** A second, independent copy, for tests that must not mutate the shared one. */
export function docV1(): LayoutDocument {
  return doc();
}