import { describe, expect, it } from 'vitest';

import { createEmptyDocument } from '../contract/emptyDocument';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import {
  defaultExportFileName,
  EXPORT_FORMAT,
  exportDocument,
  IMPORT_MAX_BYTES,
  parseImport,
} from './exportImport';

describe('exportDocument', () => {
  it('wraps the document in the portal envelope', () => {
    const text = exportDocument(createEmptyDocument());
    const envelope = JSON.parse(text) as Record<string, unknown>;
    expect(envelope.format).toBe(EXPORT_FORMAT);
    expect(envelope.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(typeof envelope.exportedAt).toBe('string');
    expect((envelope as { document?: unknown }).document).toBeDefined();
  });

  it('names the download file with an ISO-ish timestamp', () => {
    expect(defaultExportFileName()).toMatch(/^pos-layout-\d{4}-\d{2}-\d{2}T[\d-]+\.json$/);
  });
});

describe('parseImport', () => {
  it('round-trips an exported envelope', () => {
    const doc = createEmptyDocument();
    const parsed = parseImport(exportDocument(doc));
    expect(parsed.status).toBe('ok');
    if (parsed.status !== 'ok') return;
    expect(parsed.document).toEqual(doc);
    expect(parsed.appliedVersions).toEqual([]);
    expect(parsed.stripped).toEqual([]);
  });

  it('accepts a bare document without an envelope', () => {
    const parsed = parseImport(JSON.stringify(createEmptyDocument()));
    expect(parsed.status).toBe('ok');
  });

  it('rejects an over-large blob before it reaches the parser', () => {
    const result = parseImport('x'.repeat(IMPORT_MAX_BYTES + 1));
    expect(result).toEqual({ status: 'error', reason: 'too-large', issues: [], stripped: [] });
  });

  it('rejects invalid JSON', () => {
    const result = parseImport('{not json');
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.reason).toBe('not-json');
  });

  it('rejects non-object roots', () => {
    for (const root of ['"hello"', '42', '[1, 2]', 'null']) {
      const result = parseImport(root);
      expect(result.status).toBe('error');
      if (result.status === 'error') {
        expect(result.reason).toBe('invalid-document');
      }
    }
  });

  it('rejects an envelope whose inner document is not a layout document', () => {
    const envelope = {
      format: EXPORT_FORMAT,
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      exportedAt: '2026-01-01T00:00:00.000Z',
      document: { nope: true },
    };
    const result = parseImport(JSON.stringify(envelope));
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.reason).toBe('invalid-document');
  });

  it('strips unknown keys and reports their paths', () => {
    const doc = createEmptyDocument() as Record<string, unknown>;
    doc.surprise = 'value';
    const result = parseImport(JSON.stringify(doc));
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.document).not.toHaveProperty('surprise');
    expect(result.stripped.some((path) => path === 'surprise')).toBe(true);
  });

  it('does not let prototype-pollution keys through', () => {
    const doc = createEmptyDocument() as Record<string, unknown>;
    Object.defineProperty(doc, '__proto__', { value: { polluted: true }, enumerable: true });
    const result = parseImport(JSON.stringify(doc));
    expect(result.status).toBe('ok');
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
    if (result.status === 'ok') {
      expect(result.stripped.some((path) => path.includes('__proto__'))).toBe(true);
    }
  });

  it('rejects a future schema version as an invalid document', () => {
    const doc = createEmptyDocument() as Record<string, unknown>;
    doc.schemaVersion = 999;
    const result = parseImport(JSON.stringify(doc));
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.reason).toBe('invalid-document');
  });
});