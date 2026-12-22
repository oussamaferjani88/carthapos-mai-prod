import '@/i18n/config';

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEmptyDocument } from '../contract/emptyDocument';
import type { LayoutDocument } from '../contract/layoutDocument';
import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { useBuilderDocument, useBuilderDispatch } from '../store/builderContext';
import { BuilderProvider } from '../store/BuilderProvider';
import { DRAFT_DEBOUNCE_MS } from './draft';
import type { DraftProposal } from './hydrate';
import { PersistenceProvider } from './PersistenceProvider';
import { usePersistence, type PersistenceApi, type PublishOutcome } from './persistenceContext';
import { draftStorageKey, historyStorageKey } from './storage';

afterEach(() => cleanup());

function docWithPrimary(primary: string): LayoutDocument {
  const doc = createEmptyDocument();
  doc.tokens.color.primary = primary;
  return doc;
}

interface SeamOptions {
  readonly projectKey?: string;
  readonly configuration?: Record<string, unknown> | null;
  readonly document?: LayoutDocument;
  readonly oversizedDocument?: LayoutDocument;
  readonly initialProposal?: DraftProposal | null;
  readonly onPublish?: (payload: Record<string, unknown>) => void;
  readonly onSave?: () => void;
}

function Harness({ apiRef, oversized }: { apiRef: { current: PersistenceApi | null }; oversized?: LayoutDocument }) {
  const api = usePersistence();
  const document = useBuilderDocument();
  const dispatch = useBuilderDispatch();
  apiRef.current = api;
  return (
    <div>
      <span data-testid="ready">{api?.ready ? 'ready' : 'nil'}</span>
      <span data-testid="color">{document.tokens?.color?.primary ?? ''}</span>
      <button
        data-testid="replace"
        onClick={() => dispatch({ type: 'document/replace', document: docWithPrimary('#ff0000') })}
      />
      {oversized ? (
        <button
          data-testid="oversize"
          onClick={() => dispatch({ type: 'document/replace', document: oversized })}
        />
      ) : null}
    </div>
  );
}

function renderSeam(options: SeamOptions = {}): { current: PersistenceApi | null } {
  const ref: { current: PersistenceApi | null } = { current: null };
  render(
    <BuilderProvider document={options.document ?? createEmptyDocument()}>
      <PersistenceProvider
        projectKey={options.projectKey ?? 'p'}
        configuration={options.configuration ?? null}
        onPublish={options.onPublish}
        onSave={options.onSave}
        initialProposal={options.initialProposal ?? null}
        initialNotice={null}
      >
        <Harness apiRef={ref} oversized={options.oversizedDocument} />
      </PersistenceProvider>
    </BuilderProvider>,
  );
  return ref;
}

async function flushAutosave(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, DRAFT_DEBOUNCE_MS + 100));
  });
}

describe('PersistenceProvider', () => {
  beforeEach(() => window.localStorage.clear());

  it('exposes a ready seam', () => {
    const ref = renderSeam();
    expect(ref.current?.ready).toBe(true);
    expect(ref.current?.projectKey).toBe('p');
    expect(screen.getByTestId('ready').textContent).toBe('ready');
  });

  describe('publish', () => {
    it('calls onPublish with the merged payload and a validated layoutDocument', async () => {
      const onPublish = vi.fn();
      const ref = renderSeam({
        document: docWithPrimary('#112233'),
        configuration: { sales: { vatRate: 20 } },
        onPublish,
      });

      const outcome: PublishOutcome | null = await act(async () => ref.current?.publish() ?? null);

      expect(outcome?.status).toBe('ok');
      expect(outcome?.emitted?.includes('primaryColor')).toBe(true);
      expect(onPublish).toHaveBeenCalledTimes(1);
      const payload = onPublish.mock.calls[0]?.[0] as Record<string, unknown>;
      // Keys the builder does not model survive untouched: merge, never replace.
      expect(payload.sales).toEqual({ vatRate: 20 });
      expect(payload.primaryColor).toBe('#112233');
      const layoutDocument = payload.layoutDocument as LayoutDocument;
      expect(layoutDocument.tokens.color.primary).toBe('#112233');
    });

    it('falls back to onSave when no onPublish is wired', async () => {
      const onSave = vi.fn();
      const ref = renderSeam({ document: docWithPrimary('#112233'), onSave });
      await act(async () => {
        await ref.current?.publish();
      });
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('clears the draft, snapshots history, and reports layoutPending', async () => {
      const onPublish = vi.fn();
      const ref = renderSeam({ document: docWithPrimary('#112233'), onPublish, projectKey: 'p' });
      window.localStorage.setItem(
        draftStorageKey('p', DOCUMENT_SCHEMA_VERSION),
        JSON.stringify({
          schemaVersion: DOCUMENT_SCHEMA_VERSION,
          updatedAt: 1,
          document: createEmptyDocument(),
        }),
      );

      await act(async () => {
        await ref.current?.publish();
      });

      expect(window.localStorage.getItem(draftStorageKey('p', DOCUMENT_SCHEMA_VERSION))).toBeNull();
      const rawHistory = JSON.parse(
        window.localStorage.getItem(historyStorageKey('p', DOCUMENT_SCHEMA_VERSION)) ?? 'null',
      ) as { entries: unknown[] };
      expect(rawHistory.entries).toHaveLength(1);
      expect(ref.current?.history).toHaveLength(1);
      expect(ref.current?.layoutPending).toBe(true);
    });

    it('refuses and does nothing when the document cannot be parsed', async () => {
      const onPublish = vi.fn();
      const ref = renderSeam({
        document: { schemaVersion: 999, junk: true } as unknown as LayoutDocument,
        configuration: { businessName: 'X' },
        onPublish,
      });

      const outcome: PublishOutcome | null = await act(async () => ref.current?.publish() ?? null);

      expect(outcome?.status).toBe('error');
      expect(onPublish).not.toHaveBeenCalled();
      expect(ref.current?.history).toHaveLength(0);
      expect(ref.current?.layoutPending).toBe(false);
    });
  });

  describe('draft autosave', () => {
    it('writes a draft after the debounce, not eagerly on the edit', async () => {
      const ref = renderSeam({ document: docWithPrimary('#112233'), projectKey: 'p' });
      const key = draftStorageKey('p', DOCUMENT_SCHEMA_VERSION);
      expect(window.localStorage.getItem(key)).toBeNull();

      act(() => {
        screen.getByTestId('replace').click();
      });
      // The edit itself is NOT a write: the draft only follows the debounce.
      expect(window.localStorage.getItem(key)).toBeNull();

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, DRAFT_DEBOUNCE_MS + 100));
      });

      const raw = window.localStorage.getItem(key);
      expect(raw).not.toBeNull();
      if (raw) {
        const record = JSON.parse(raw) as { document: LayoutDocument };
        expect(record.document.tokens.color.primary).toBe('#ff0000');
      }
      expect(ref.current?.history).toHaveLength(0);
    });
  });

  describe('draft proposal flow', () => {
    it('discarding replaces the document and clears the draft', () => {
      const sourceDocument = docWithPrimary('#123abc');
      const proposal: DraftProposal = {
        draft: { schemaVersion: DOCUMENT_SCHEMA_VERSION, projectKey: 'p', updatedAt: 1, document: {} },
        sourceDocument,
      };
      window.localStorage.setItem(
        draftStorageKey('p', DOCUMENT_SCHEMA_VERSION),
        JSON.stringify({ schemaVersion: DOCUMENT_SCHEMA_VERSION, updatedAt: 1, document: {} }),
      );
      const ref = renderSeam({
        document: docWithPrimary('#000000'),
        projectKey: 'p',
        initialProposal: proposal,
      });

      expect(ref.current?.draftProposal).not.toBeNull();
      act(() => {
        ref.current?.discardDraft();
      });

      expect(ref.current?.draftProposal).toBeNull();
      expect(window.localStorage.getItem(draftStorageKey('p', DOCUMENT_SCHEMA_VERSION))).toBeNull();
      expect(screen.getByTestId('color').textContent).toBe('#123abc');
    });
  });

  describe('history', () => {
    it('restores a snapshot as one document replace', async () => {
      const onPublish = vi.fn();
      const ref = renderSeam({ document: docWithPrimary('#112233'), projectKey: 'p', onPublish });

      await act(async () => {
        await ref.current?.publish();
      });
      const snapshotId = ref.current?.history[0]?.id;
      expect(snapshotId).toBeTruthy();

      act(() => {
        screen.getByTestId('replace').click();
      });
      expect(screen.getByTestId('color').textContent).toBe('#ff0000');

      act(() => {
        ref.current?.restoreHistory(snapshotId as string);
      });
      expect(screen.getByTestId('color').textContent).toBe('#112233');
    });

    it('keeps the just-published version available in memory when storage is full', async () => {
      const onPublish = vi.fn();
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (key.startsWith('pb:history:')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        return Storage.prototype.setItem.call(this, key, value);
      });
      try {
        const ref = renderSeam({ document: docWithPrimary('#112233'), projectKey: 'p', onPublish });

        const outcome: PublishOutcome | null = await act(async () => ref.current?.publish() ?? null);

        expect(outcome?.status).toBe('ok');
        expect(outcome?.lostToQuota).toBe(true);
        // The version stays restorable THIS session, even though nothing stored.
        expect(ref.current?.history).toHaveLength(1);
        const id = ref.current?.history[0]?.id as string;
        act(() => {
          ref.current?.restoreHistory(id);
        });
        expect(screen.getByTestId('color').textContent).toBe('#112233');
        // Nothing made it to storage: a later browse finds an empty archive.
        expect(window.localStorage.getItem(historyStorageKey('p', DOCUMENT_SCHEMA_VERSION))).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('storage-full / oversized fallbacks', () => {
    it('keeps edits in memory and warns when the draft write hits a full origin', async () => {
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (key.startsWith('pb:draft:')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        return Storage.prototype.setItem.call(this, key, value);
      });
      try {
        const ref = renderSeam({ projectKey: 'p', document: docWithPrimary('#112233') });
        const key = draftStorageKey('p', DOCUMENT_SCHEMA_VERSION);

        act(() => {
          screen.getByTestId('replace').click();
        });
        await flushAutosave();

        // Nothing was persisted, but the seam keeps serving the in-memory edit.
        expect(window.localStorage.getItem(key)).toBeNull();
        expect(screen.getByTestId('color').textContent).toBe('#ff0000');
        expect(ref.current?.ready).toBe(true);
      } finally {
        spy.mockRestore();
      }
    });

    it('keeps the document in memory when the draft is refused as oversized', async () => {
      // The cap itself lives in draft.ts (DRAFT_MAX_BYTES) and is exercised
      // precisely in draft.test.ts. Here we prove the SEAM survives a refusal:
      // a dirty oversized document stays editable and the provider stays ready.
      const oversized = (() => {
        const doc = docWithPrimary('#ff0000') as unknown as Record<string, unknown>;
        doc.junk = 'x'.repeat(4 * 1024 * 1024 + 64);
        return doc as unknown as LayoutDocument;
      })();
      const ref = renderSeam({ projectKey: 'p', document: docWithPrimary('#112233'), oversizedDocument: oversized });

      act(() => {
        screen.getByTestId('oversize').click();
      });
      await flushAutosave();

      expect(screen.getByTestId('color').textContent).toBe('#ff0000');
      expect(ref.current?.ready).toBe(true);
      // Nothing oversized was persisted; the draft remains the earlier fit state.
      const raw = window.localStorage.getItem(draftStorageKey('p', DOCUMENT_SCHEMA_VERSION));
      expect(raw).toBeNull();
    });
  });

  describe('unsaved-changes warning', () => {
    it('registers beforeunload only while the document is dirty', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');
      try {
        const ref = renderSeam({ document: docWithPrimary('#112233'), projectKey: 'p' });
        const beforeunloadAdds = () =>
          addSpy.mock.calls.filter((call) => call[0] === 'beforeunload').length;
        const beforeunloadRemoves = () =>
          removeSpy.mock.calls.filter((call) => call[0] === 'beforeunload').length;

        expect(beforeunloadAdds()).toBe(0);

        act(() => {
          screen.getByTestId('replace').click();
        });
        expect(beforeunloadAdds()).toBe(1);

        await act(async () => {
          await ref.current?.publish();
        });
        expect(beforeunloadAdds()).toBe(1);
        expect(beforeunloadRemoves()).toBe(1);
      } finally {
        addSpy.mockRestore();
        removeSpy.mockRestore();
      }
    });
  });
});