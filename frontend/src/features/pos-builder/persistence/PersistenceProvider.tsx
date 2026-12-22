import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import '@/i18n/config';
import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useBuilderDispatch, useBuilderState } from '../store/builderContext';
import { currentDocument } from '../store/reducer';
import { parseLayoutDocument } from '../contract/parse';
import { buildLegacyPayload, type LegacyConfiguration } from '../contract/legacyAdapter';
import type { LayoutDocument } from '../contract/layoutDocument';

import { PersistenceContext, type PersistenceApi, type PublishOutcome } from './persistenceContext';
import { DRAFT_DEBOUNCE_MS, clearDraft, saveDraft } from './draft';
import {
  deleteHistorySnapshot,
  listHistory,
  pushHistorySnapshot,
  type HistorySnapshot,
} from './history';
import {
  defaultExportFileName,
  downloadText,
  exportDocument,
  parseImport,
  type ImportResult,
} from './exportImport';
import type { DraftProposal, HydrationNotice } from './hydrate';

/**
 * Mounts the persistence seam inside `BuilderProvider`.
 *
 * This is the ONLY place in the builder that talks to localStorage and to the
 * page's publish callback, so every draft/publish/history/import path is testable
 * through one component and the rest of the tree stays store-only.
 *
 * Deliberately awkward names come from the `react-refresh` export rule: a file
 * exporting a component exports nothing else, so helper hooks live in
 * `persistenceContext.ts` and draft/history logic stays in their own modules.
 */

export interface PersistenceProviderProps {
  readonly projectKey: string;
  /** The legacy flat configuration (with optional `layoutDocument`). */
  readonly configuration: LegacyConfiguration | null;
  /** Called with the merged payload (legacy keys + validated layoutDocument). */
  readonly onPublish?: (configuration: LegacyConfiguration) => void;
  /** Fallback when no onPublish is wired (raw onward save, no config write). */
  readonly onSave?: () => void;
  /** A surviving draft, already parsed by hydration. */
  readonly initialProposal?: DraftProposal | null;
  /** A rejected source, already parsed by hydration. */
  readonly initialNotice?: HydrationNotice | null;
  readonly children: ReactNode;
}

export function PersistenceProvider({
  projectKey,
  configuration,
  onPublish,
  onSave,
  initialProposal = null,
  initialNotice = null,
  children,
}: PersistenceProviderProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const dispatch = useBuilderDispatch();
  const state = useBuilderState();

  // Keep the LATEST document/dirty behind refs so the context value can stay
  // referentially stable for consumers that only need `publish` / `history`.
  const document = currentDocument(state);
  const dirty = state.ui.dirty;
  const documentRef = useRef<LayoutDocument>(document);
  documentRef.current = document;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // The document whose autosave timer is currently queued. Deliberately NOT
  // updated during render: the debounce effect must be able to tell "document
  // changed since I queued" apart from "I already queued this one", and a
  // render-body assignment (like `documentRef` above) would make that
  // comparison always equal.
  const queuedDocumentRef = useRef<LayoutDocument>(document);

  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<readonly HistorySnapshot[]>(
    () => listHistory(projectKey).entries,
  );
  const [importPending, setImportPending] = useState<ImportResult | null>(null);
  const [proposal, setProposal] = useState<DraftProposal | null>(initialProposal);
  const [notice, setNotice] = useState<HydrationNotice | null>(initialNotice);
  const [layoutPending, setLayoutPending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // "Warn once per reason until the next clean write" latch: guards against a
  // toast flood on every autosave tick while storage stays full/oversized.
  const draftWarnedRef = useRef<null | 'quota' | 'private-mode' | 'too-large'>(null);

  /* ------------------------------ autosave ------------------------------ */

  useEffect(() => {
    if (!dirty) {
      return;
    }
    if (queuedDocumentRef.current === document) return;
    queuedDocumentRef.current = document;
    const timer = window.setTimeout(() => {
      const result = saveDraft(projectKey, document);
      if (result.status === 'error') {
        // One translated warning per stuck reason per storage state.
        if (draftWarnedRef.current !== result.reason) {
          draftWarnedRef.current = result.reason;
          const message =
            result.reason === 'too-large'
              ? t('persistence.draftTooLarge')
              : t('persistence.draftQuota');
          toast(message, { id: 'pb-draft-persist' });
        }
      } else {
        draftWarnedRef.current = null;
      }
    }, DRAFT_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [document, dirty, projectKey, t]);

  /* --------------------------- unsaved warning --------------------------- */

  useEffect(() => {
    if (!dirtyRef.current) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  /* -------------------------------- publish ------------------------------ */

  const publish = useCallback(async (): Promise<PublishOutcome> => {
    const doc = documentRef.current;
    setSaving(true);
    try {
      const validated = parseLayoutDocument(doc);
      if (validated.status === 'error') {
        toast(t('persistence.publishRefused'), { id: 'pb-publish' });
        return { status: 'error', issues: validated.stripped };
      }

      const base = configuration ?? {};
      const built = buildLegacyPayload(validated.document.tokens, { ...base });
      if (built.status === 'error') {
        toast(t('persistence.publishRefused'), { id: 'pb-publish' });
        return { status: 'error', issues: built.issues };
      }

      const payload: LegacyConfiguration = {
        ...built.configuration,
        layoutDocument: validated.document,
      };

      if (onPublish) onPublish(payload);
      else if (onSave) onSave();

      dispatch({ type: 'save/markClean' });
      clearDraft(projectKey);

      const pushed = pushHistorySnapshot(projectKey, validated.document, Date.now());
      if (pushed.status === 'ok') {
        setHistory(pushed.entries);
      } else {
        // Keep working in memory: the batch could not be written (origin full /
        // private mode / oversized), but the version WAS published, so the
        // operator restores it this session. It is superseded by the next
        // successful push. Warn once per publish, not per dialog open.
        setHistory(pushed.candidate);
        toast(t('persistence.historyQuota'), { id: 'pb-history-quota' });
      }

      setLayoutPending(true);
      toast.success(t('persistence.publishSuccess'));
      return {
        status: 'ok',
        emitted: built.emitted,
        skipped: built.skipped,
        repaired: built.repaired,
        lostToQuota: pushed.status === 'error',
      };
    } finally {
      setSaving(false);
    }
  }, [configuration, dispatch, onPublish, onSave, projectKey, t]);

  /* ------------------------------- history ------------------------------ */

  const restoreHistory = useCallback(
    (id: string) => {
      const snapshot = history.find((entry) => entry.id === id);
      if (!snapshot) return;
      const parsed = parseLayoutDocument(snapshot.document);
      if (parsed.status === 'error') {
        toast.error(t('persistence.historyCorrupt'));
        return;
      }
      dispatch({ type: 'document/replace', document: parsed.document });
      toast.success(t('persistence.historyRestored'));
    },
    [dispatch, history, t],
  );

  const deleteHistory = useCallback(
    (id: string) => {
      setHistory(deleteHistorySnapshot(projectKey, id).entries);
    },
    [projectKey],
  );

  /* ---------------------------- export / import -------------------------- */

  const exportDownload = useCallback(() => {
    downloadText(defaultExportFileName(), exportDocument(documentRef.current));
  }, []);

  const importStart = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback((file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => toast(t('persistence.importReadError'), { id: 'pb-import' });
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setImportPending(parseImport(text));
    };
    reader.readAsText(file);
  }, [t]);

  const confirmImport = useCallback(() => {
    if (importPending?.status === 'ok') {
      dispatch({ type: 'document/replace', document: importPending.document });
      toast.success(t('persistence.importApplied'));
    }
    setImportPending(null);
  }, [dispatch, importPending, t]);

  const cancelImport = useCallback(() => setImportPending(null), []);

  /* ------------------------------ draft flow ----------------------------- */

  const restoreDraft = useCallback(() => {
    setProposal(null);
  }, []);

  const discardDraft = useCallback(() => {
    if (proposal) {
      dispatch({ type: 'document/replace', document: proposal.sourceDocument });
    }
    clearDraft(projectKey);
    setProposal(null);
  }, [dispatch, proposal, projectKey]);

  const dismissNotice = useCallback(() => setNotice(null), []);
  const dismissLayoutPending = useCallback(() => setLayoutPending(false), []);

  const downloadBrokenDocument = useCallback(() => {
    const layoutDocument = configuration?.layoutDocument;
    if (layoutDocument === undefined) return;
    const text =
      typeof layoutDocument === 'string'
        ? layoutDocument
        : JSON.stringify(layoutDocument, null, 2);
    downloadText('broken-layoutDocument.json', text);
  }, [configuration]);

  const historyTotalBytes = history.reduce((sum, entry) => sum + entry.bytes, 0);

  const api = useMemo<PersistenceApi>(
    () => ({
      projectKey,
      ready: true,
      saving,
      publish,
      history,
      historyTotalBytes,
      restoreHistory,
      deleteHistory,
      exportDownload,
      importStart,
      importPending,
      confirmImport,
      cancelImport,
      draftProposal: proposal,
      restoreDraft,
      discardDraft,
      notice,
      dismissNotice,
      downloadBrokenDocument,
      layoutPending,
      dismissLayoutPending,
    }),
    [
      projectKey,
      saving,
      publish,
      history,
      historyTotalBytes,
      restoreHistory,
      deleteHistory,
      exportDownload,
      importStart,
      importPending,
      confirmImport,
      cancelImport,
      proposal,
      restoreDraft,
      discardDraft,
      notice,
      dismissNotice,
      downloadBrokenDocument,
      layoutPending,
      dismissLayoutPending,
    ],
  );

  return (
    <PersistenceContext.Provider value={api}>
      {children}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          handleFileChange(file);
        }}
      />
    </PersistenceContext.Provider>
  );
}