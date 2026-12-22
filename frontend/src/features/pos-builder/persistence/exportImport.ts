import type { LayoutDocument } from '../contract/layoutDocument';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { parseLayoutDocument, type ParseResult } from '../contract/parse';
import { utf8Bytes } from './storage';

/**
 * Export/import of a layout document as a portable `.json` file.
 *
 * EXPORT envelope. The file is pretty-printed JSON carrying a small header that
 * belongs to THIS portal, so a future version or a different tool can detect it
 * and route it correctly:
 *
 *   { "format": "pos-builder-document", "schemaVersion": 1,
 *     "exportedAt": "<ISO>", "document": { ...LayoutDocument } }
 *
 * IMPORT never trusts the envelope. The `meta` fields are informational only
 * and are NOT used to pick storage keys (the active project's key always
 * comes from the page props). Everything is JSON.parsed, then sent through the
 * ordinary parse + migrate + validate path — the same one that hardens drafts
 * and `configuration.layoutDocument` — so a hostile file cannot reach any
 * code that executes strings or assigns into live state without validation.
 *
 * Prototype-pollution keys (`__proto__`, `constructor`) cannot travel: zod's
 * `.strip()` drops unknown keys and `collectStrippedPaths` reports them, so the
 * user sees "stripped: pages[0].constructor" instead of the file silently or
 * destructively expanding.
 *
 * SIZE CAP. The raw text is measured in UTF-8 bytes BEFORE parsing: a 40 MB
 * JSON blob of `"x":[[...]]` nesting is rejected at the door instead of being
 * handed to the parser.
 */

export const EXPORT_FORMAT = 'pos-builder-document';
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export interface ExportEnvelope {
  readonly format: typeof EXPORT_FORMAT;
  readonly schemaVersion: number;
  readonly exportedAt: string;
  readonly document: LayoutDocument;
}

export function exportDocument(document: LayoutDocument): string {
  const envelope: ExportEnvelope = {
    format: EXPORT_FORMAT,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    document,
  };
  return JSON.stringify(envelope, null, 2);
}

export function defaultExportFileName(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `pos-layout-${stamp}.json`;
}

/** Trigger a browser download for a string. Tested via the returned blob. */
export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export type ImportFailureReason = 'too-large' | 'not-json' | 'invalid-document';

export interface ImportSuccess {
  readonly status: 'ok';
  readonly document: LayoutDocument;
  readonly appliedVersions: number[];
  readonly stripped: readonly string[];
}

export interface ImportFailure {
  readonly status: 'error';
  readonly reason: ImportFailureReason;
  /** Human-readable problem list (schema issues) for the translated dialog. */
  readonly issues: readonly string[];
  readonly stripped: readonly string[];
}

export type ImportResult = ImportSuccess | ImportFailure;

/**
 * Parse + migrate + validate an imported file's text. Never throws, never
 * executes anything other than `JSON.parse`.
 */
export function parseImport(text: string): ImportResult {
  if (utf8Bytes(text) > IMPORT_MAX_BYTES) {
    return { status: 'error', reason: 'too-large', issues: [], stripped: [] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { status: 'error', reason: 'not-json', issues: [], stripped: [] };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { status: 'error', reason: 'invalid-document', issues: [], stripped: [] };
  }

  const unwrapped =
    (raw as { format?: unknown; document?: unknown }).format === EXPORT_FORMAT
      ? (raw as { document?: unknown }).document
      : raw;

  let parsed: ParseResult;
  if (typeof unwrapped === 'object' && unwrapped !== null) {
    parsed = parseLayoutDocument(unwrapped);
  } else {
    parsed = { status: 'error', reason: 'not-an-object', issues: [], stripped: [] };
  }

  if (parsed.status === 'error') {
    return {
      status: 'error',
      reason: 'invalid-document',
      issues: parsed.issues.map((issue) => issue.path.join('.')),
      stripped: parsed.stripped,
    };
  }

  return {
    status: 'ok',
    document: parsed.document,
    appliedVersions: parsed.appliedVersions,
    stripped: parsed.stripped,
  };
}