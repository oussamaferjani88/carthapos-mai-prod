import { createContext, useContext } from 'react';

import type { HistorySnapshot } from './history';
import type { DraftProposal, HydrationNotice } from './hydrate';
import type { ImportResult } from './exportImport';

/**
 * Persistence API the builder UI (topbar, dialogs, save flow) talks to.
 *
 * State and dispatch are deliberately NOT here: this context carries only the
 * persistence seam (draft, publish, history, export/import, notices), so a
 * component that opens the history dialog does not re-render on every keystroke
 * the way it would if it read the document context directly.
 */

export interface PublishOutcome {
  readonly status: 'ok' | 'error';
  /** Human-readable problems when publish refused (validation / mapping). */
  readonly issues?: readonly string[];
  /** Keys the publish actually wrote (see `buildLegacyPayload`). */
  readonly emitted?: readonly string[];
  readonly skipped?: readonly string[];
  readonly repaired?: readonly string[];
  /** True when the history write hit the storage quota (draft already failed). */
  readonly lostToQuota?: boolean;
}

export interface PersistenceApi {
  readonly projectKey: string;
  /** True once the seam is mounted and safe to use. */
  readonly ready: boolean;
  readonly saving: boolean;
  /** Validate -> build payload -> emit + mark clean + snapshot history. */
  readonly publish: () => Promise<PublishOutcome>;

  readonly history: readonly HistorySnapshot[];
  readonly historyTotalBytes: number;
  /** Restore a snapshot: one undoable `document/replace`. */
  readonly restoreHistory: (id: string) => void;
  readonly deleteHistory: (id: string) => void;

  readonly exportDownload: () => void;
  /** Opens the hidden file picker. */
  readonly importStart: () => void;
  /** The parse result awaiting confirmation, or null when idle. */
  readonly importPending: ImportResult | null;
  /** Replace the document with the pending import (one undo step). */
  readonly confirmImport: () => void;
  readonly cancelImport: () => void;

  /** A surviving draft to offer, else null. */
  readonly draftProposal: DraftProposal | null;
  readonly restoreDraft: () => void;
  readonly discardDraft: () => void;

  /** A rejected source (corrupt document/draft) awaiting acknowledgment. */
  readonly notice: HydrationNotice | null;
  readonly dismissNotice: () => void;
  /** Download the RAW submitted value (kept untouched) for forensics. */
  readonly downloadBrokenDocument: () => void;

  /** Publish succeeded but layout delivery is pending the backend (see docs). */
  readonly layoutPending: boolean;
  readonly dismissLayoutPending: () => void;
}

export const PersistenceContext = createContext<PersistenceApi | null>(null);

/** The persistence seam, or `null` when the UI renders outside the provider. */
export function usePersistence(): PersistenceApi | null {
  return useContext(PersistenceContext);
}