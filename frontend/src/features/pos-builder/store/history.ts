/**
 * Undo/redo as a bounded ring of document snapshots.
 *
 * Design notes
 * ------------
 * - Snapshots, not inverse actions. An inverse-action scheme needs a correct
 *   inverse for every action, and one wrong inverse silently corrupts the
 *   document. Snapshots are trivially correct, and a builder document is a few
 *   KB, so the copy is cheap.
 * - Snapshots are taken BEFORE the mutation, so `undo` restores
 *   `past[present]` and `redo` moves forward again.
 * - Non-undoable actions (`widget/select`, `save/markClean`) never reach here,
 *   so the user cannot accidentally undo a selection.
 * - The ring drops the OLDEST entry past `HISTORY_LIMIT`, which is the standard
 *   behaviour: undoing past the beginning of the session is acceptable,
 *   unbounded memory is not.
 *
 * Decision 6: `HistorySnapshot` carries no boolean discriminant anywhere; the
 * `pop` helpers return explicit shapes rather than `ok: boolean` unions.
 */

/**
 * How many past states are retained. The spec requires >= 100 undo steps.
 *
 * 100 is safe here because snapshots share structure: the reducer is immutable,
 * so an edit touches only the changed page and token group and every untouched
 * subtree is the SAME object reference as in the previous snapshot. A 100-deep
 * ring therefore holds ~100 references to the shared tree, not 100 copies.
 * Measured with `history.memory.test.ts` on a 40-widget document: see that
 * file's reported budget and the Phase 2 report.
 */
export const HISTORY_LIMIT = 100;

/** A past document plus the action that produced it, for the Phase 5 history UI. */
export interface HistoryEntry {
  /** Document BEFORE the action was applied. */
  readonly document: unknown;
  /** Action label, so the undo button can say what it will undo. */
  readonly label: string;
  /** Monotonic sequence number, used as a stable React key. */
  readonly seq: number;
  /**
   * Set when the entry opened a coalescing gesture. A later commit carrying the
   * SAME id replaces `present` instead of appending, so the whole gesture undoes
   * in one step.
   */
  readonly coalesceKey?: string;
}

export interface BuilderHistory {
  readonly past: readonly HistoryEntry[];
  readonly present: unknown;
  readonly future: readonly HistoryEntry[];
  /** Last seq used, so the next entry keeps increasing. */
  readonly seq: number;
  /** Coalesce key of the entry currently on top of `past`, if any. */
  readonly openCoalesceKey?: string;
}

export function createHistory(present: unknown): BuilderHistory {
  return { past: [], present, future: [], seq: 0 };
}

export interface HistoryStep {
  readonly history: BuilderHistory;
  /** False when the action could not be recorded (already at the oldest state). */
  readonly changed: boolean;
}

/**
 * Records `previous` as an undoable step and makes `next` the present.
 *
 * Any redo branch is discarded, which is standard: after a new edit, the future
 * is no longer reachable from the present.
 *
 * COALESCING. When `coalesceKey` matches the key of the entry on top of `past`,
 * the commit continues an in-flight gesture: `past` is left untouched and only
 * `present` moves. The first commit of the gesture already pushed the
 * pre-gesture document, so one gesture is always one undo step however many times
 * the library reports it. This is what makes "drag a widget, press undo once, it
 * goes back where it started" true even when `onDragStop` and `onResizeStop` both
 * fire for one interaction.
 */
export function pushHistory(
  history: BuilderHistory,
  previous: unknown,
  next: unknown,
  label: string,
  coalesceKey?: string,
): HistoryStep {
  if (coalesceKey !== undefined && history.openCoalesceKey === coalesceKey) {
    return {
      changed: true,
      history: {
        // `past` deliberately unchanged: this commit continues a gesture.
        past: history.past,
        present: next,
        future: [],
        seq: history.seq,
        openCoalesceKey: coalesceKey,
      },
    };
  }

  const entry: HistoryEntry =
    coalesceKey === undefined
      ? { document: previous, label, seq: history.seq + 1 }
      : { document: previous, label, seq: history.seq + 1, coalesceKey };

  const keptPast =
    history.past.length >= HISTORY_LIMIT ? history.past.slice(1) : history.past;

  return {
    changed: true,
    history: {
      past: [...keptPast, entry],
      present: next,
      // A fresh edit invalidates any redo branch.
      future: [],
      seq: entry.seq,
      openCoalesceKey: coalesceKey,
    },
  };
}

export interface HistoryUndo {
  readonly history: BuilderHistory;
  /** False when there was nothing to undo. */
  readonly changed: boolean;
}

export function undoHistory(history: BuilderHistory): HistoryUndo {
  const last = history.past[history.past.length - 1];
  if (!last) return { history, changed: false };

  return {
    changed: true,
    history: {
      past: history.past.slice(0, -1),
      present: last.document,
      future: [{ ...last, document: history.present }, ...history.future],
      seq: history.seq,
      // The gesture is over; the next commit opens a fresh entry.
      openCoalesceKey: undefined,
    },
  };
}

export function redoHistory(history: BuilderHistory): HistoryUndo {
  const next = history.future[0];
  if (!next) return { history, changed: false };

  return {
    changed: true,
    history: {
      past: [...history.past, { ...next, document: history.present }],
      present: next.document,
      future: history.future.slice(1),
      seq: history.seq,
      openCoalesceKey: undefined,
    },
  };
}

export function canUndo(history: BuilderHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: BuilderHistory): boolean {
  return history.future.length > 0;
}

/** Labels for the undo/redo affordances, newest first. */
export function undoLabel(history: BuilderHistory): string | null {
  return history.past[history.past.length - 1]?.label ?? null;
}

export function redoLabel(history: BuilderHistory): string | null {
  return history.future[0]?.label ?? null;
}
