import type { DesignTokens } from './designTokens';
import {
  EMITTED_CONFIG_KEYS,
  RENAMED_TOKEN_PATHS,
  SKIPPED_TOKEN_PATHS,
  TOKEN_TO_EMIT,
  isNeverEmittedKey,
} from './legacyMappingSets';

/**
 * Tokens -> the flat `configuration` object the generator reads.
 *
 * MERGE, NEVER REPLACE. The result starts from `existing` so that portal keys
 * the builder does not model (`sales.*`, `components.*`, editor state, and any
 * key a future portal version adds) survive a round-trip untouched. Replacing
 * the object would silently delete a client's data every time they published
 * from the builder.
 *
 * Only keys that appear in `EMITTED_CONFIG_KEYS` are ever written, and only the
 * POS spelling of each. `isNeverEmittedKey` is a second, independent guard.
 */

/** Flat configuration as the generator consumes it. */
export type LegacyConfiguration = Record<string, unknown>;

export interface BuildPayloadOk {
  readonly status: 'ok';
  /** The merged configuration to hand to the existing save handler. */
  readonly configuration: LegacyConfiguration;
  /** Keys this publish actually wrote, sorted. Shown in the Phase 7 report. */
  readonly emitted: readonly string[];
  /**
   * Keys the builder deliberately does not write because no POS consumer
   * exists. Surfaced so the user is not left wondering why a setting they can
   * see in the portal has no effect.
   */
  readonly skipped: readonly string[];
  /** Renamed keys that were previously inert. Reported in Phase 7. */
  readonly repaired: readonly string[];
}

export interface BuildPayloadError {
  readonly status: 'error';
  readonly issues: readonly string[];
}

export type BuildPayloadResult = BuildPayloadOk | BuildPayloadError;

function writePath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split('.');
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i] as string;
    const next = cursor[segment];
    if (next === null || typeof next !== 'object' || Array.isArray(next)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }
  cursor[segments[segments.length - 1] as string] = value;
}

/**
 * Flattens tokens into `tokenPath -> value`, skipping `undefined` so an absent
 * value leaves the existing configuration alone instead of writing `undefined`.
 */
export function flattenTokens(tokens: DesignTokens): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  const walk = (node: unknown, prefix: string): void => {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      if (prefix) flat[prefix] = node;
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      walk(value, prefix ? `${prefix}.${key}` : key);
    }
  };
  walk(tokens, '');
  return flat;
}

export function buildLegacyPayload(
  tokens: DesignTokens,
  existing: LegacyConfiguration = {},
): BuildPayloadResult {
  const issues: string[] = [];

  const flat = flattenTokens(tokens);

  const emittedSet = new Set<string>(EMITTED_CONFIG_KEYS);
  const configuration: LegacyConfiguration = { ...existing };
  const emitted: string[] = [];
  const skipped: string[] = [];
  const repaired: string[] = [];

  for (const [tokenPath, value] of Object.entries(flat)) {
    if (value === undefined) continue;

    // Find the row that owns this token. The map is static to keep this pure.
    if (!TOKEN_TO_EMIT.has(tokenPath)) {
      // A token the table does not mention at all is a real bug: either the
      // schema grew a token without a mapping row, or a row lost its token.
      issues.push(`no mapping row for token ${tokenPath}`);
      continue;
    }
    // An explicitly dropped row (`emit: null`) is intentional, not an error.
    if (SKIPPED_TOKEN_PATHS.has(tokenPath)) {
      skipped.push(tokenPath);
      continue;
    }
    const row = TOKEN_TO_EMIT.get(tokenPath) as string;
    if (isNeverEmittedKey(row)) {
      skipped.push(row);
      continue;
    }
    if (!emittedSet.has(row)) {
      skipped.push(row);
      continue;
    }
    writePath(configuration, row, value);
    emitted.push(row);
    if (RENAMED_TOKEN_PATHS.has(tokenPath)) repaired.push(row);
  }

  // Anything in `existing` that no consumer reads is reported as skipped, so the
  // Phase 7 report can explain it without the adapter dropping it.
  for (const key of Object.keys(existing)) {
    if (!emitted.includes(key) && isNeverEmittedKey(key)) skipped.push(key);
  }

  if (issues.length > 0) return { status: 'error', issues };

  return {
    status: 'ok',
    configuration,
    emitted: [...new Set(emitted)].sort(),
    skipped: [...new Set(skipped)].sort(),
    repaired: [...new Set(repaired)].sort(),
  };
}
