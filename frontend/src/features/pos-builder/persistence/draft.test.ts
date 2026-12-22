import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { clearDraft, DRAFT_DEBOUNCE_MS, DRAFT_MAX_BYTES, draftSize, loadDraft, saveDraft } from './draft';
import { draftStorageKey } from './storage';

const DOC = {
  schemaVersion: DOCUMENT_SCHEMA_VERSION,
  tokens: {},
  pages: [],
  activePageId: 'page-1',
  defaultBreakpoint: 'desktop',
};

describe('DRAFT_DEBOUNCE_MS', () => {
  it('is the 800ms debounce the provider autosave uses', () => {
    expect(DRAFT_DEBOUNCE_MS).toBe(800);
  });
});

describe('saveDraft / loadDraft', () => {
  beforeEach(() => window.localStorage.clear());

  it('round-trips within one project at the current schema version', () => {
    const result = saveDraft('proj-a', DOC, 1234);
    expect(result).toEqual({ status: 'ok' });
    const draft = loadDraft('proj-a');
    expect(draft?.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(draft?.updatedAt).toBe(1234);
    expect(draft?.document).toEqual(DOC);
  });

  it('keeps projects apart', () => {
    saveDraft('proj-a', DOC);
    expect(loadDraft('proj-b')).toBeNull();
  });

  it('is namespaced by schema version, so a future draft is never read as the current one', () => {
    window.localStorage.setItem(
      draftStorageKey('proj-a', 999),
      JSON.stringify({ schemaVersion: 999, updatedAt: 1, document: DOC }),
    );
    expect(loadDraft('proj-a')).toBeNull();
  });

  it('clears the draft', () => {
    saveDraft('proj-a', DOC);
    clearDraft('proj-a');
    expect(loadDraft('proj-a')).toBeNull();
    expect(window.localStorage.getItem(draftStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION))).toBeNull();
  });

  it('draftSize reports stored bytes for this project only', () => {
    saveDraft('proj-a', DOC);
    expect(draftSize('proj-a')).toBeGreaterThan(0);
    expect(draftSize('proj-b')).toBe(0);
  });

  it('treats malformed JSON as an absent draft', () => {
    window.localStorage.setItem(draftStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION), '{broken');
    expect(loadDraft('proj-a')).toBeNull();
  });

  it('treats a record missing required fields as an absent draft', () => {
    window.localStorage.setItem(
      draftStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION),
      JSON.stringify({ schemaVersion: DOCUMENT_SCHEMA_VERSION }),
    );
    expect(loadDraft('proj-a')).toBeNull();
  });
});

describe('DRAFT_MAX_BYTES cap', () => {
  beforeEach(() => window.localStorage.clear());

  it('refuses a draft whose serialized form exceeds the cap, storing nothing', () => {
    const oversized = { ...DOC, blob: 'x'.repeat(DRAFT_MAX_BYTES + 64) };
    const result = saveDraft('proj-a', oversized, 1);
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.reason).toBe('too-large');
    expect(loadDraft('proj-a')).toBeNull();
  });

  it('stores a logo-sized draft and hoists the URI into the shared bucket', () => {
    const LOGO_URI = 'data:image/png;base64,' + 'A'.repeat(600 * 1024);
    const withLogo = { ...DOC, logo: LOGO_URI };
    const result = saveDraft('proj-a', withLogo, 1);
    expect(result.status).toBe('ok');

    // The draft itself persists ONLY the placeholder, so it stays far under cap.
    const raw = window.localStorage.getItem(draftStorageKey('proj-a', DOCUMENT_SCHEMA_VERSION)) ?? '';
    expect(raw).not.toContain(LOGO_URI);
    expect(raw.length).toBeLessThan(2 * 1024);

    // The log round-trips to the real URI on load.
    expect((loadDraft('proj-a')?.document as { logo: string }).logo).toBe(LOGO_URI);

    // The oversized logo URI appears exactly ONCE across the origin (the bucket).
    const stored = Object.keys(window.localStorage)
      .map((key) => window.localStorage.getItem(key) ?? '')
      .join('\n');
    expect(stored.split(LOGO_URI)).toHaveLength(2);
  });

  it('reports the draft quota reason when storage is full', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      const result = saveDraft('proj-a', { ...DOC, logo: 'data:image/png;base64,aa' }, 1);
      expect(result.status).toBe('error');
      if (result.status === 'error') expect(result.reason).toBe('quota');
    } finally {
      spy.mockRestore();
    }
  });
});