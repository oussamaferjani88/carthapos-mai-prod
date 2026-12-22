import { DEFAULT_BREAKPOINT } from './breakpoints';
import { DEFAULT_TOKENS } from './designTokens';
import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import type { LayoutDocument } from './layoutDocument';
import { CANONICAL_PAGE_IDS } from '../registry/moduleIds';

/**
 * The document the builder starts from when it has nothing to load.
 *
 * One page, no widgets, no placements. Deliberately not derived from a
 * sector template: seeding a real layout belongs to the phase that also
 * implements the seed templates, so until then the canvas shows the honest
 * empty state rather than a plausible-looking arrangement the user did not
 * author and would have to unpick.
 *
 * Every token comes from `DEFAULT_TOKENS`, cloned so a caller mutating the
 * result cannot corrupt the defaults for every later mount.
 */
export const EMPTY_DOCUMENT_PAGE_ID = 'page-1';

export function createEmptyDocument(): LayoutDocument {
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    tokens: structuredClone(DEFAULT_TOKENS),
    pages: [
      {
        pageId: EMPTY_DOCUMENT_PAGE_ID,
        name: 'Page 1',
        // No `requiresModule`: this page is not yet bound to a canonical POS nav id,
        // and guessing one would make the adapter emit a mapping the POS does
        // not expect.
        requiresModule: undefined,
        instances: [],
        placements: {
          desktop: [],
          tablet: [],
          mobile: [],
        },
      },
    ],
    activePageId: EMPTY_DOCUMENT_PAGE_ID,
    defaultBreakpoint: DEFAULT_BREAKPOINT,
  };
}

/** Page ids a client can bind a builder page to. Re-exported for callers. */
export { CANONICAL_PAGE_IDS };