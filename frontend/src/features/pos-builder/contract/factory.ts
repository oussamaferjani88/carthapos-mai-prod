import { DEFAULT_BREAKPOINT, type Breakpoint } from './breakpoints';
import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import { designTokensSchema, type DesignTokens } from './designTokens';
import {
  layoutDocumentSchema,
  pageSchema,
  placementSchema,
  widgetInstanceSchema,
  type LayoutDocument,
  type Page,
  type Placement,
  type WidgetInstance,
} from './layoutDocument';
import { widgetInstanceIdSchema } from './widgetTypes';

/**
 * Constructors for a valid `LayoutDocument`.
 *
 * These are the only sanctioned way to build a document: every value is
 * schema-checked before it is returned, so a `LayoutDocument` held in the store
 * is always internally consistent. Nothing throws; callers branch on `status`.
 *
 * See the note in `parse.ts` for why the discriminant is a string rather than a
 * boolean.
 */

export type Result<T> =
  | { status: 'ok'; value: T }
  | { status: 'error'; issues: string[] };

function fail(error: { issues: { message: string }[] }): Result<never> {
  return { status: 'error', issues: error.issues.map((i) => i.message) };
}

export function createTokens(input: unknown): Result<DesignTokens> {
  const parsed = designTokensSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error);
  return { status: 'ok', value: parsed.data };
}

export function createWidgetInstance(input: unknown): Result<WidgetInstance> {
  const parsed = widgetInstanceSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error);
  return { status: 'ok', value: parsed.data };
}

export function createPlacement(input: unknown): Result<Placement> {
  const parsed = placementSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error);
  return { status: 'ok', value: parsed.data };
}

/** Build a page. Placements default to empty for every breakpoint. */
export function createPage(input: {
  pageId: string;
  name: string;
  requiresModule?: Page['requiresModule'];
  allowedPages?: Page['allowedPages'];
  instances?: unknown[];
  placements?: Partial<Record<Breakpoint, unknown[]>>;
}): Result<Page> {
  const parsed = pageSchema.safeParse({
    pageId: input.pageId,
    name: input.name,
    ...(input.requiresModule === undefined ? {} : { requiresModule: input.requiresModule }),
    ...(input.allowedPages === undefined ? {} : { allowedPages: input.allowedPages }),
    instances: input.instances ?? [],
    placements: {
      desktop: input.placements?.desktop ?? [],
      tablet: input.placements?.tablet ?? [],
      mobile: input.placements?.mobile ?? [],
    },
  });
  if (!parsed.success) return fail(parsed.error);
  return { status: 'ok', value: parsed.data };
}

/** Build a complete document. Every field is validated before returning. */
export function createDocument(input: {
  tokens: unknown;
  pages: unknown[];
  activePageId: string;
  defaultBreakpoint?: Breakpoint;
}): Result<LayoutDocument> {
  const tokensResult = createTokens(input.tokens);
  if (tokensResult.status === 'error') return tokensResult;

  const parsedPages = input.pages.map((page) => pageSchema.safeParse(page));
  for (const result of parsedPages) {
    if (!result.success) return fail(result.error);
  }

  const activePageId = widgetInstanceIdSchema.safeParse(input.activePageId);
  if (!activePageId.success) return fail(activePageId.error);

  const parsed = layoutDocumentSchema.safeParse({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    tokens: tokensResult.value,
    pages: parsedPages.map((result) => result.data),
    activePageId: activePageId.data,
    defaultBreakpoint: input.defaultBreakpoint ?? DEFAULT_BREAKPOINT,
  });
  if (!parsed.success) return fail(parsed.error);
  return { status: 'ok', value: parsed.data };
}