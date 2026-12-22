import { ZodError, type ZodIssue, type ZodType } from 'zod';

import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import { layoutDocumentSchema, type LayoutDocument } from './layoutDocument';
import { migrate, MIGRATIONS } from './migrations';
import type { DesignTokens } from './designTokens';

/**
 * Safe entry point for anything that can produce a corrupt document: local
 * drafts, imported `.json` files, and `configuration.layoutDocument` coming back
 * from the API.
 *
 * Never throws. Callers get either a valid document or an explicit reason to
 * fall back to defaults.
 *
 * DISCRIMINANT (decision 6, kept from Phase 1): the union is discriminated by a
 * *string* literal (`status: 'ok' | 'error'`), never a boolean. The project's
 * global `tsconfig.app.json` runs with `strictNullChecks: false`, where
 * TypeScript cannot narrow a `true | false` boolean discriminant, so `if
 * (r.ok)` would leave `r` un-narrowed. A string discriminant narrows correctly
 * under both configs. Every new result type in the builder follows this rule.
 */

export type ParseFailureReason =
  | 'not-an-object'
  | 'missing-schema-version'
  | 'future-schema-version'
  | 'unmigratable-schema-version'
  | 'migration-failed-validation'
  | 'validation-failed';

export interface ParseSuccess {
  status: 'ok';
  document: LayoutDocument;
  /** Versions applied by the migration chain. Empty for an already-current document. */
  appliedVersions: number[];
  /**
   * Dotted paths that were present in the input but are not part of the
   * schema, and were therefore dropped (decision 4). Phase 7 shows this list to
   * the user instead of discarding it silently. Sorted and de-duplicated.
   *
   * Examples: `customCSS`, `tokens.motion.cardStyle`, `pages[0].legacyColumn`.
   */
  stripped: string[];
}

export interface ParseFailure {
  status: 'error';
  reason: ParseFailureReason;
  issues: ZodIssue[];
  /** Same contract as `ParseSuccess.stripped`, so the UI can report both. */
  stripped: string[];
}

export type ParseResult = ParseSuccess | ParseFailure;

/**
 * Collects the paths that zod stripped away.
 *
 * zod's default `.strip()` mode removes unknown keys silently, so the only way
 * to learn what was dropped is to diff the raw input against the parsed output.
 * Anything in `input` that is absent from `output` at the same path was either
 * stripped or defaulted; arrays are walked index-wise so
 * `pages[1].legacyColumn` is reported precisely.
 */
export function collectStrippedPaths(input: unknown, output: unknown, prefix = ''): string[] {
  const found: string[] = [];

  const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  if (Array.isArray(input) && Array.isArray(output)) {
    const length = Math.max(input.length, output.length);
    for (let index = 0; index < length; index += 1) {
      const path = `${prefix}[${index}]`;
      if (index >= output.length) {
        // Element vanished entirely; report the element itself.
        found.push(path);
        continue;
      }
      found.push(...collectStrippedPaths(input[index], output[index], path));
    }
    return found;
  }

  if (isPlainObject(input) && isPlainObject(output)) {
    for (const key of Object.keys(input)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (!Object.prototype.hasOwnProperty.call(output, key)) {
        found.push(path);
        continue;
      }
      found.push(...collectStrippedPaths(input[key], output[key], path));
    }
    return found;
  }

  return found;
}

function toIssues(error: unknown): ZodIssue[] {
  if (error instanceof ZodError) return error.issues;
  return [];
}

/** Sorts and de-duplicates so the reported list is stable across runs. */
function normalize(paths: string[]): string[] {
  return [...new Set(paths)].sort();
}

/**
 * Validate and, if needed, migrate a layout document.
 *
 * A document already at `DOCUMENT_SCHEMA_VERSION` is parsed directly. Anything
 * older goes through `migrate()`.
 */
export function parseLayoutDocument(input: unknown): ParseResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { status: 'error', reason: 'not-an-object', issues: [], stripped: [] };
  }

  const version = (input as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { status: 'error', reason: 'missing-schema-version', issues: [], stripped: [] };
  }

  if (version > DOCUMENT_SCHEMA_VERSION) {
    return { status: 'error', reason: 'future-schema-version', issues: [], stripped: [] };
  }

  if (version === DOCUMENT_SCHEMA_VERSION) {
    const direct = layoutDocumentSchema.safeParse(input);
    if (direct.success) {
      return {
        status: 'ok',
        document: direct.data,
        appliedVersions: [],
        stripped: normalize(collectStrippedPaths(input, direct.data)),
      };
    }
    return {
      status: 'error',
      reason: 'validation-failed',
      issues: toIssues(direct.error),
      // On failure there is no partial output to diff, so report the issue
      // paths instead: they name the keys that could not be accepted.
      stripped: normalize(toIssues(direct.error).map((issue) => issue.path.join('.'))),
    };
  }

  if (!Object.prototype.hasOwnProperty.call(MIGRATIONS, version)) {
    return { status: 'error', reason: 'unmigratable-schema-version', issues: [], stripped: [] };
  }

  const migrated = migrate(input);
  if (!migrated) {
    return {
      status: 'error',
      reason: 'migration-failed-validation',
      issues: [],
      stripped: normalize(collectStrippedPaths(input, input)),
    };
  }

  return {
    status: 'ok',
    document: migrated.document,
    appliedVersions: migrated.appliedVersions,
    stripped: normalize(collectStrippedPaths(input, migrated.document)),
  };
}

export type WidgetPropsResult =
  | { status: 'ok'; props: Record<string, unknown>; stripped: string[] }
  | { status: 'error'; issues: ZodIssue[]; stripped: string[] };

/**
 * Validate a widget instance's props against its definition's prop schema.
 * Returns the coerced props, or the issues to show in the inspector.
 */
export function parseWidgetProps(
  propsSchema: ZodType<unknown>,
  props: unknown,
): WidgetPropsResult {
  const input = props ?? {};
  const parsed = propsSchema.safeParse(input);
  if (parsed.success) {
    return {
      status: 'ok',
      props: parsed.data as Record<string, unknown>,
      stripped: normalize(collectStrippedPaths(input, parsed.data)),
    };
  }
  return {
    status: 'error',
    issues: toIssues(parsed.error),
    stripped: normalize(toIssues(parsed.error).map((issue) => issue.path.join('.'))),
  };
}

export type { DesignTokens };
