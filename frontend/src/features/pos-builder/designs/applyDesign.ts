import { DEFAULT_TOKENS, type DesignTokens } from '../contract/designTokens';
import type { LayoutDocument, Page } from '../contract/layoutDocument';
import { shellOf } from '../contract/shell';
import type { WidgetType } from '../contract/widgetTypes';
import { variantPropOf } from '../widgets/variants/catalog';
import { USERS_PAGE_ID, usersPageInstance } from '../templates/posPages';
import { DESIGN_TOKEN_GROUPS, type Design } from './designTypes';

/**
 * Applying a design, as PURE functions over documents. The editor dispatches the
 * result as ONE `document/replace` (one undo entry); the hover preview renders it
 * in an isolated provider without ever touching the store.
 */

/**
 * The design's pages with its widget variants written onto every matching
 * instance. Every design ends with the Users page (Preview RBAC), after Settings,
 * unless it builds its own.
 */
export function designPages(design: Design): Page[] {
  const built = design.pages();
  const pages = built.some((page) => page.pageId === USERS_PAGE_ID) ? built : [...built, usersPageInstance()];
  return pages.map((page) => ({
    ...page,
    instances: page.instances.map((instance) => {
      const type = instance.type as WidgetType;
      const variant = design.widgetVariants[type];
      return variant ? { ...instance, props: { ...instance.props, [variantPropOf(type)]: variant } } : instance;
    }),
  }));
}

/**
 * The document after applying `design`:
 *
 *   - the design's pages REPLACE the pages with the same id; every other page (a
 *     module page, a custom page) is kept, after them, untouched;
 *   - the shell becomes the design's;
 *   - the VISUAL token groups become the design's (colour, shape, motion, shell
 *     density, typography, controls); business name, logo, currency, language,
 *     tax, receipt and feature flags are never touched;
 *   - with `keepColors` the client's own theme stays, the model brings only its style;
 *   - enabled modules live outside the document and are therefore kept.
 */
export function applyDesign(
  document: LayoutDocument,
  design: Design,
  { keepColors = false }: { readonly keepColors?: boolean } = {},
): LayoutDocument {
  const pages = designPages(design);
  const ids = new Set(pages.map((page) => page.pageId));
  const kept = document.pages.filter((page) => !ids.has(page.pageId));
  const allPages = [...pages, ...kept];

  const tokens = { ...document.tokens };
  for (const group of DESIGN_TOKEN_GROUPS) {
    if (group === 'color' && keepColors) continue;
    const override = design.tokens[group];
    if (override) {
      (tokens as Record<string, unknown>)[group] = { ...document.tokens[group], ...override };
    }
  }

  return {
    ...document,
    tokens,
    pages: allPages,
    activePageId: allPages.some((page) => page.pageId === document.activePageId)
      ? document.activePageId
      : allPages[0]!.pageId,
    shell: { ...design.shell },
    design: { id: design.id },
  };
}

const sameColors = (a: DesignTokens['color'], b: Partial<DesignTokens['color']>) =>
  (Object.keys(b) as (keyof DesignTokens['color'])[]).every((key) => a[key].toLowerCase() === b[key]!.toLowerCase());

/**
 * Whether the client chose these colours (a theme, a brand colour), rather than having
 * the starting palette or a model's: only then is there something to keep.
 */
export function hasOwnColors(document: LayoutDocument, designs: readonly Design[]): boolean {
  const { color } = document.tokens;
  return !sameColors(color, DEFAULT_TOKENS.color) && !designs.some((design) => design.tokens.color && sameColors(color, design.tokens.color));
}

export type DesignStatus = 'applied' | 'customised' | 'none';

/**
 * Where a document stands against a design, for the gallery's badge:
 *
 *   applied     built from this design and its STRUCTURE (pages, layouts, variants,
 *               shell) is still exactly the design's; a colour theme applied on
 *               top does not count as a change, that is the point of themes
 *   customised  built from this design, then something structural changed
 *   none        not built from this design
 */
export function designStatus(document: LayoutDocument, design: Design): DesignStatus {
  if (document.design?.id !== design.id) return 'none';
  if (JSON.stringify(shellOf(document)) !== JSON.stringify(design.shell)) return 'customised';
  for (const page of designPages(design)) {
    const current = document.pages.find((entry) => entry.pageId === page.pageId);
    if (!current) return 'customised';
    const shape = (value: Page) => JSON.stringify({ instances: value.instances, placements: value.placements });
    if (shape(current) !== shape(page)) return 'customised';
  }
  return 'applied';
}
