import type { LayoutDocument } from '../contract/layoutDocument';
import { parseLayoutDocument } from '../contract/parse';
import { buildDocumentFromConfiguration } from '../contract/legacyHydration';
import { createEmptyDocument } from '../contract/emptyDocument';
import type { LegacyConfiguration } from '../contract/legacyAdapter';
import { applyTemplate, DEFAULT_SECTOR_TEMPLATE_ID } from '../templates/sectorTemplates';
import { withEnabledCatalogPages } from '../templates/pageCatalog';
import { loadDraft, type DraftRecord } from './draft';

/**
 * Mount-time hydration: decide the document the builder opens with, and what
 * to tell the operator about it.
 *
 * PRIORITY (first valid source wins, later ones only as fallback):
 *   1. a surviving DRAFT (it is by construction newer than the stored config —
 *      publish deletes the draft, see `draft.ts`) — offered via Restore/Discard
 *      rather than silently overwritten.
 *   2. `configuration.layoutDocument`, parsed + migrated + validated.
 *   3. a purely LEGACY flat configuration, reconstructed via
 *      `legacyConfigToTokens` + the sector template.
 *   4. the default template's two reference pages (nothing to load) — a fresh
 *      builder opens on a working Dashboard, not a blank canvas.
 *
 * A CORRUPT source never crashes hydration: the reason + stripped-key paths
 * are carried in `notice` for a translated dialog, and the next source takes
 * over. "Download broken document" keeps working because the RAW value is left
 * untouched inside the caller's `configuration` prop — this module never
 * mutates or clears it.
 *
 * This runs SYNCHRONOUSLY at mount (localStorage reads + `parseLayoutDocument`
 * are deterministic), so `BuilderProvider` can be seeded with the resolved
 * document directly and the canvas never flashes a default first.
 */

export type HydrationSource = 'draft' | 'layoutDocument' | 'legacy' | 'empty';

export interface HydrationNotice {
  /** The source that was tried and rejected. */
  readonly source: Exclude<HydrationSource, 'legacy' | 'empty'>;
  /** Why it was rejected (schema version, validation, shape). */
  readonly problems: readonly string[];
  /** Dotted key paths the parser had to strip (kept for the report). */
  readonly stripped: readonly string[];
}

export interface DraftProposal {
  readonly draft: DraftRecord;
  /** The document restored if the operator picks "Discard". */
  readonly sourceDocument: LayoutDocument;
}

export interface HydrationResult {
  /** The document the provider will mount with. */
  readonly initialDocument: LayoutDocument;
  readonly source: HydrationSource;
  /** Non-null when a source was rejected and a fallback was used. */
  readonly notice: HydrationNotice | null;
  /** Non-null when a valid draft survives: prompt the operator. */
  readonly proposal: DraftProposal | null;
}

interface ConfigurationResolution {
  readonly document: LayoutDocument;
  readonly source: Exclude<HydrationSource, 'draft'>;
  readonly notice: HydrationNotice | null;
}

function fromLayoutDocument(raw: unknown): ConfigurationResolution {
  const parsed = parseLayoutDocument(raw);
  if (parsed.status === 'ok') {
    return { document: parsed.document, source: 'layoutDocument', notice: null };
  }
  return {
    document: defaultDocument(),
    source: 'layoutDocument',
    notice: {
      source: 'layoutDocument',
      problems: [`reason: ${parsed.reason}`],
      stripped: parsed.stripped,
    },
  };
}

function asPlainConfig(config: LegacyConfiguration | null): Record<string, unknown> {
  return config && typeof config === 'object' && !Array.isArray(config) ? config : {};
}

/**
 * The document a fresh builder opens with. Not a blank page: the two reference
 * screens (`FIDELITY_SPEC.md` §F.2/§F.3) are seeded from the default template so
 * an operator sees a working Dashboard immediately and unmakes it with Ctrl+Z
 * rather than staring at an empty canvas wondering where the widgets live.
 */
function defaultDocument(): LayoutDocument {
  return applyTemplate(createEmptyDocument(), DEFAULT_SECTOR_TEMPLATE_ID);
}

/** Sources 2-4, in order. */
function resolveConfigurationSource(config: Record<string, unknown>): ConfigurationResolution {
  if (Object.prototype.hasOwnProperty.call(config, 'layoutDocument')) {
    const resolved = fromLayoutDocument(config.layoutDocument);
    if (resolved.source === 'layoutDocument' && resolved.notice === null) {
      return resolved;
    }
    const hasLegacy = Object.keys(config).length > 0;
    const legacy = hasLegacy ? buildDocumentFromConfiguration(config) : defaultDocument();
    return {
      document: legacy,
      source: hasLegacy ? 'legacy' : 'empty',
      notice: resolved.notice,
    };
  }

  const hasAnyValue = Object.keys(config).length > 0;
  return hasAnyValue
    ? { document: buildDocumentFromConfiguration(config), source: 'legacy', notice: null }
    : { document: defaultDocument(), source: 'empty', notice: null };
}

function resolveInitialDocumentSources(input: {
  configuration: LegacyConfiguration | null;
  projectKey: string;
}): HydrationResult {
  const plainConfig = asPlainConfig(input.configuration);

  const draft = loadDraft(input.projectKey);
  if (draft) {
    const parsed = parseLayoutDocument(draft.document);
    if (parsed.status === 'ok') {
      const fallback = resolveConfigurationSource(plainConfig);
      return {
        initialDocument: parsed.document,
        source: 'draft',
        notice: null,
        proposal: { draft, sourceDocument: fallback.document },
      };
    }
    // Corrupt draft: use the configuration sources and say so.
    const fallback = resolveConfigurationSource(plainConfig);
    return {
      initialDocument: fallback.document,
      source: fallback.source,
      notice: {
        source: 'draft',
        problems: [`reason: ${parsed.reason}`],
        stripped: parsed.stripped,
      },
      proposal: null,
    };
  }

  const fallback = resolveConfigurationSource(plainConfig);
  return {
    initialDocument: fallback.document,
    source: fallback.source,
    notice: fallback.notice,
    proposal: null,
  };
}

/**
 * `resolveInitialDocumentSources`, then seed the module-gated pages the
 * operator's wizard selection unlocks (`pageCatalog.ts`'s
 * `addEnabledCatalogPages`) — on EVERY source, draft included: a draft can
 * predate a module the operator only just selected, and its page must still
 * appear rather than waiting for the operator to notice it is missing. The
 * discard fallback (`proposal.sourceDocument`) is reconciled too, since
 * picking "Discard" must not land the operator on a document missing pages
 * their current module selection says should be there.
 */
export function resolveInitialDocument(input: {
  configuration: LegacyConfiguration | null;
  projectKey: string;
  enabledModules?: readonly string[];
}): HydrationResult {
  const result = resolveInitialDocumentSources(input);
  const enabledModules = input.enabledModules ?? [];
  const initialDocument = withEnabledCatalogPages(result.initialDocument, enabledModules);
  const reconciledSource = result.proposal
    ? withEnabledCatalogPages(result.proposal.sourceDocument, enabledModules)
    : null;
  const proposal =
    result.proposal && reconciledSource !== result.proposal.sourceDocument
      ? { ...result.proposal, sourceDocument: reconciledSource! }
      : result.proposal;
  if (initialDocument === result.initialDocument && proposal === result.proposal) return result;
  return { ...result, initialDocument, proposal };
}