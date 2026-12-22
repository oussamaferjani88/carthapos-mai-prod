import { DEFAULT_BREAKPOINT } from '../contract/breakpoints';
import { DEFAULT_TOKENS } from '../contract/designTokens';
import type { LayoutDocument } from '../contract/layoutDocument';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';

/**
 * A valid, empty, single-page document.
 *
 * Exists so a developer poking at the gallery can copy a well-formed document
 * rather than hand-writing one — and so `templates.test.ts` and the gallery have
 * a shared starting point that is guaranteed to pass `layoutDocumentSchema`.
 */
export function galleryDocument(): LayoutDocument {
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    tokens: structuredClone(DEFAULT_TOKENS),
    pages: [
      {
        pageId: 'gallery-page',
        name: 'Gallery',
        instances: [],
        placements: { desktop: [], tablet: [], mobile: [] },
      },
    ],
    activePageId: 'gallery-page',
    defaultBreakpoint: DEFAULT_BREAKPOINT,
  };
}
