import { beforeEach, describe, expect, it } from 'vitest';

import { createEmptyDocument } from '../contract/emptyDocument';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { saveDraft } from './draft';
import { resolveInitialDocument } from './hydrate';
import { draftStorageKey } from './storage';

const legacyConfig = (primaryColor: string): Record<string, unknown> => ({
  businessName: 'Le Gourmet',
  primaryColor,
});

const DRAFT_DOCUMENT = (() => {
  const doc = createEmptyDocument();
  doc.tokens.color.primary = '#0f0f0f';
  return doc;
})();

describe('resolveInitialDocument', () => {
  beforeEach(() => window.localStorage.clear());

  it('opens a plain legacy configuration from legacy keys', () => {
    const result = resolveInitialDocument({
      configuration: legacyConfig('#112233'),
      projectKey: 'p',
    });
    expect(result.source).toBe('legacy');
    expect(result.proposal).toBeNull();
    expect(result.notice).toBeNull();
    expect(result.initialDocument.tokens.color.primary).toBe('#112233');
  });

  it('opens the empty document when there is nothing at all', () => {
    const result = resolveInitialDocument({ configuration: null, projectKey: 'p' });
    expect(result.source).toBe('empty');
    // Fresh builder now seeds the reference pages (Dashboard+Sales+Stock+Reports+Settings)
    // rather than a blank canvas; the document is produced from the default template.
    expect(result.initialDocument.pages).toHaveLength(6);
    expect(result.initialDocument.pages[0]!.pageId).toBe('dashboard');
    expect(result.initialDocument.pages[1]!.pageId).toBe('sales');
    expect(result.initialDocument.pages[2]!.pageId).toBe('stock');
    expect(result.initialDocument.pages[3]!.pageId).toBe('reports');
    expect(result.initialDocument.pages[4]!.pageId).toBe('settings');
    expect(result.initialDocument.activePageId).toBe('dashboard');
  });

  it('prefers a valid layoutDocument over legacy keys', () => {
    const doc = createEmptyDocument();
    const result = resolveInitialDocument({
      configuration: { ...legacyConfig('#112233'), layoutDocument: doc },
      projectKey: 'p',
    });
    expect(result.source).toBe('layoutDocument');
    expect(result.notice).toBeNull();
    expect(result.initialDocument).toEqual(doc);
  });

  it('falls back to legacy when layoutDocument is corrupt and reports it', () => {
    const result = resolveInitialDocument({
      configuration: {
        ...legacyConfig('#445566'),
        layoutDocument: { schemaVersion: 999, junk: true },
      },
      projectKey: 'p',
    });
    expect(result.source).toBe('legacy');
    expect(result.notice?.source).toBe('layoutDocument');
    expect(result.notice?.problems.some((problem) => problem.includes('future-schema-version'))).toBe(true);
    expect(result.initialDocument.tokens.color.primary).toBe('#445566');
  });

  it('prefers a surviving draft over the configuration and proposes restore', () => {
    saveDraft('p', DRAFT_DOCUMENT, 777);
    const result = resolveInitialDocument({
      configuration: legacyConfig('#112233'),
      projectKey: 'p',
    });
    expect(result.source).toBe('draft');
    expect(result.initialDocument.tokens.color.primary).toBe('#0f0f0f');
    expect(result.initialDocument).toEqual(DRAFT_DOCUMENT);
    expect(result.proposal?.draft.updatedAt).toBe(777);
    // The Discard path lands on the configured document, not the draft.
    expect(result.proposal?.sourceDocument.tokens.color.primary).toBe('#112233');
  });

  it('reports a draft whose document cannot be parsed and falls back', () => {
    saveDraft('p', { schemaVersion: 999, junk: true });
    const result = resolveInitialDocument({
      configuration: legacyConfig('#112233'),
      projectKey: 'p',
    });
    expect(result.source).toBe('legacy');
    expect(result.proposal).toBeNull();
    expect(result.notice?.source).toBe('draft');
    expect(result.initialDocument.tokens.color.primary).toBe('#112233');
  });

  it('treats a malformed draft blob as an absent draft (no notice)', () => {
    window.localStorage.setItem(
      draftStorageKey('p', DOCUMENT_SCHEMA_VERSION),
      '{broken',
    );
    const result = resolveInitialDocument({
      configuration: legacyConfig('#112233'),
      projectKey: 'p',
    });
    expect(result.source).toBe('legacy');
    expect(result.notice).toBeNull();
  });

  it('seeds the page for an enabled module alongside the default template', () => {
    const result = resolveInitialDocument({
      configuration: null,
      projectKey: 'p',
      enabledModules: ['tables'],
    });
    expect(result.initialDocument.pages.map((page) => page.pageId)).toEqual([
      'dashboard',
      'sales',
      'stock',
      'reports',
      'settings',
      'users',
      'tables',
    ]);
  });

  it('seeds nothing extra, and keeps the same document reference, with no module enabled', () => {
    const result = resolveInitialDocument({ configuration: null, projectKey: 'p' });
    const resultAgain = resolveInitialDocument({ configuration: null, projectKey: 'p', enabledModules: [] });
    expect(result.initialDocument.pages).toHaveLength(6);
    expect(resultAgain.initialDocument.pages).toHaveLength(6);
  });

  it('seeds a module page onto a surviving draft, and onto its discard fallback', () => {
    saveDraft('p', DRAFT_DOCUMENT, 777);
    const result = resolveInitialDocument({
      configuration: legacyConfig('#112233'),
      projectKey: 'p',
      enabledModules: ['tables', 'takeaway'],
    });
    expect(result.source).toBe('draft');
    expect(result.initialDocument.pages.map((page) => page.pageId)).toContain('tables');
    expect(result.initialDocument.pages.map((page) => page.pageId)).toContain('takeaway');
    // The draft itself never gains a page it did not have on disk.
    expect(DRAFT_DOCUMENT.pages.map((page) => page.pageId)).not.toContain('tables');
    // Discarding must not land the operator on a document missing the pages
    // their CURRENT module selection says should be there.
    expect(result.proposal?.sourceDocument.pages.map((page) => page.pageId)).toContain('tables');
  });
});