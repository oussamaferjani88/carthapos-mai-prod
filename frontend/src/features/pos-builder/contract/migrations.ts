import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import { layoutDocumentSchema, type LayoutDocument } from './layoutDocument';

/**
 * Ordered migration chain.
 *
 * Each entry upgrades a document from `from` to `from + 1`. The chain is
 * applied in order by `migrate()`, so a v1 document read by a future v4 build
 * is upgraded step by step and never skipped.
 *
 * Migrations must be tolerant: they receive `unknown` and return a shape the
 * *next* migration (or the final schema parse) can validate. A migration is
 * never allowed to throw.
 */

/** A single step. Returns the migrated document, or the input unchanged if it cannot be upgraded. */
export type Migration = (document: unknown) => unknown;

/** Keyed by the version the step upgrades *from*. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // No historical steps yet: v1 is the first published layout document.
  // When v2 lands, add `2: (doc) => ...` here and bump DOCUMENT_SCHEMA_VERSION.
};

export interface MigrationResult {
  document: LayoutDocument;
  /** Versions applied, oldest first, e.g. `[1, 2]` when going v1 -> v3. */
  appliedVersions: number[];
}

/**
 * Upgrade a parsed-but-unvalidated document to the current schema version.
 * Returns `null` when the chain cannot reach the current version, which the
 * caller treats as "corrupt document, fall back to defaults".
 */
export function migrate(document: unknown): MigrationResult | null {
  if (typeof document !== 'object' || document === null) return null;

  const version = (document as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) return null;
  if (version > DOCUMENT_SCHEMA_VERSION) return null;

  let current: unknown = document;
  const appliedVersions: number[] = [];

  for (let v = version; v < DOCUMENT_SCHEMA_VERSION; v += 1) {
    const step = MIGRATIONS[v];
    if (!step) return null;
    current = step(current);
    if (typeof current !== 'object' || current === null) return null;
    appliedVersions.push(v);
  }

  const parsed = layoutDocumentSchema.safeParse(current);
  if (!parsed.success) return null;

  return { document: parsed.data, appliedVersions };
}