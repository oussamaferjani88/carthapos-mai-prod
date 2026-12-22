/**
 * Derived views over `LEGACY_CONFIG_MAPPING` plus the forbidden-key lists.
 *
 * Nothing here is hand-maintained: every set is computed from the one mapping
 * table, so a row cannot be added without automatically updating the emitted
 * key set. `legacyMapping.test.ts` pins all of it.
 */

import { LEGACY_CONFIG_MAPPING, type MappingRow } from './legacyMapping';

/**
 * The exact numeric scale `pos-template/src/lib/mapThemeForApplier.js` applies
 * (decision 3). All five values are kept; the Phase 6 inspector must offer all
 * five, not the four the legacy effects editor happened to render.
 */
export const SHADOW_INTENSITY_SCALE = {
  none: 0,
  light: 0.5,
  medium: 1,
  large: 1.5,
  heavy: 2,
} as const;

export type ShadowIntensity = keyof typeof SHADOW_INTENSITY_SCALE;

export const SHADOW_INTENSITIES = Object.keys(SHADOW_INTENSITY_SCALE) as ShadowIntensity[];

/** Flat keys the adapter writes. Derived, so it cannot drift from the table. */
export const EMITTED_CONFIG_KEYS: readonly string[] = LEGACY_CONFIG_MAPPING.filter(
  (row): row is MappingRow & { emit: string } => row.emit !== null,
).map((row) => row.emit);

/** Token paths the builder exposes. Derived from the same rows. */
export const EMITTED_TOKEN_PATHS: readonly string[] = LEGACY_CONFIG_MAPPING.filter(
  (row): row is MappingRow & { token: string } => row.token !== null,
).map((row) => row.token);

/** Rows where the portal and the POS disagree on the name or path. */
export const PORTAL_POS_DISAGREEMENTS: readonly MappingRow[] = LEGACY_CONFIG_MAPPING.filter(
  (row) => row.tier === 'renamed',
);

/** Every row carrying a note, i.e. the full disagreement/weak-consumer list. */
export const ANNOTATED_ROWS: readonly MappingRow[] = LEGACY_CONFIG_MAPPING.filter(
  (row) => row.note !== undefined,
);

/**
 * Portal-canonical keys the adapter never writes.
 *
 * DERIVED from `neverEmit` on the table, so the inventory cannot drift from the
 * rows that justify it. Each entry has either zero `theme.*` reads in
 * `pos-template/` or is superseded by a renamed row above.
 */
export const NEVER_EMITTED_KEYS: readonly string[] = [
  ...new Set(
    LEGACY_CONFIG_MAPPING.flatMap((row) => row.neverEmit ?? []),
  ),
].sort();

/**
 * Nested namespaces the adapter must never write, DERIVED from `forbids`.
 *  - `components` approved rule; the POS does read `.buttons.hoverEffects`
 *    (POSConfiguration.js:123) but falls back to enabled when absent.
 *  - `sales` / `inventory` / `reports` portal-only nesting the POS does not
 *    read; the flat spellings are mapped separately.
 *  - `customCSS` / `customJS` are copied by POSConfiguration.js:146-147 but
 *    NEVER applied anywhere.
 */
export const NEVER_EMITTED_NAMESPACES: readonly string[] = [
  ...new Set(
    LEGACY_CONFIG_MAPPING.flatMap((row) => row.forbids ?? []),
  ),
].sort();

/**
 * Keys the adapter emits under the POS spelling while the portal stores them
 * under a different name. The Phase 7 publish report lists these so the user
 * can see which settings were silently inert before this change.
 */
export const RENAMED_CONFIG_KEYS: readonly string[] = LEGACY_CONFIG_MAPPING.filter(
  (row): row is MappingRow & { emit: string } => row.tier === 'renamed' && row.emit !== null,
).map((row) => row.emit);

/**
 * Keys whose portal default and the POS/generator fallback disagree. Distinct
 * from `RENAMED_CONFIG_KEYS`, which is a NAME or PATH mismatch. Phase 7 reports
 * both lists, because the user-visible symptom is the same: the setting looks
 * editable and does nothing.
 */
export const DEFAULT_DISAGREEMENT_KEYS: readonly string[] = LEGACY_CONFIG_MAPPING.filter(
  (row): row is MappingRow & { emit: string } => row.defaultDisagrees === true && row.emit !== null,
).map((row) => row.emit);

/** Everything Phase 7 must surface as "was silently inert before". */
export const REPORTED_DISAGREEMENTS: readonly string[] = [
  ...new Set([...RENAMED_CONFIG_KEYS, ...DEFAULT_DISAGREEMENT_KEYS]),
].sort();

export function isNeverEmittedKey(key: string): boolean {
  return (
    (NEVER_EMITTED_KEYS as readonly string[]).includes(key) ||
    (NEVER_EMITTED_NAMESPACES as readonly string[]).includes(key)
  );
}

/**
 * `tokenPath -> emitted flat key`. Built once from the table so the adapter
 * needs no second hand-written list. A `null` value marks a row that documents
 * a dropped portal-only key.
 */
export const TOKEN_TO_EMIT: ReadonlyMap<string, string | null> = new Map(
  LEGACY_CONFIG_MAPPING.filter((row) => row.token !== null).map((row) => [
    row.token as string,
    row.emit,
  ]),
);

/**
 * Token paths the builder owns that are deliberately NOT emitted, because the
 * row covering them declares `emit: null`. The adapter skips these silently
 * instead of reporting a missing mapping.
 */
export const SKIPPED_TOKEN_PATHS: ReadonlySet<string> = new Set(
  LEGACY_CONFIG_MAPPING.filter((row) => row.token !== null && row.emit === null).map(
    (row) => row.token as string,
  ),
);

/** Token paths whose emitted key uses a different name than the portal's. */
export const RENAMED_TOKEN_PATHS: ReadonlySet<string> = new Set(
  LEGACY_CONFIG_MAPPING.filter((row) => row.tier === 'renamed' && row.token !== null).map(
    (row) => row.token as string,
  ),
);
