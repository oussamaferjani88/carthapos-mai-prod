/**
 * Schema version bookkeeping for the POS builder layout document.
 *
 * A `LayoutDocument` is persisted inside `formData.configuration.layoutDocument`
 * and read back by generated POS applications, so the on-disk shape is a public
 * contract. Every structural change bumps `DOCUMENT_SCHEMA_VERSION` and adds an
 * entry to `MIGRATIONS` in `migrations.ts`.
 */

/** The version written by the current builder. */
export const DOCUMENT_SCHEMA_VERSION = 1;

/** Every version this build of the builder can understand, oldest first. */
export const SUPPORTED_SCHEMA_VERSIONS = [1] as const;

/** The oldest version `migrations.ts` can upgrade from. */
export const OLDEST_SUPPORTED_SCHEMA_VERSION = 1;

/** Widening for the literal so callers get `number` where a runtime value is used. */
export type DocumentSchemaVersion = number;

export function isSupportedSchemaVersion(
  version: unknown,
): version is DocumentSchemaVersion {
  return (
    typeof version === 'number' &&
    (SUPPORTED_SCHEMA_VERSIONS as readonly number[]).includes(version)
  );
}