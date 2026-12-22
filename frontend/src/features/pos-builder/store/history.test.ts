import { describe, expect, it } from 'vitest';

import {
  canRedo,
  canUndo,
  createHistory,
  HISTORY_LIMIT,
  pushHistory,
  redoHistory,
  redoLabel,
  undoHistory,
  undoLabel,
} from './history';

/** Minimal stand-in for a document; the ring never inspects its contents. */
const doc = (n: number) => ({ n });

describe('createHistory', () => {
  it('starts with no past, no future, and the document present', () => {
    const history = createHistory(doc(0));
    expect(history.present).toEqual({ n: 0 });
    expect(history.past).toEqual([]);
    expect(history.future).toEqual([]);
  });

  it('reports nothing to undo or redo', () => {
    const history = createHistory(doc(0));
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(undoLabel(history)).toBeNull();
    expect(redoLabel(history)).toBeNull();
  });
});

describe('pushHistory', () => {
  it('records the PREVIOUS document, so undo restores what was there', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'edit');
    expect(step.changed).toBe(true);
    expect(step.history.present).toEqual({ n: 1 });
    expect(step.history.past).toHaveLength(1);
    expect(step.history.past[0]!.document).toEqual({ n: 0 });
  });

  it('stores the action label for the undo affordance', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'move:desktop');
    expect(undoLabel(step.history)).toBe('move:desktop');
  });

  it('assigns monotonically increasing sequence numbers', () => {
    let history = createHistory(doc(0));
    for (let i = 1; i <= 3; i += 1) {
      history = pushHistory(history, doc(i - 1), doc(i), `edit${i}`).history;
    }
    expect(history.past.map((entry) => entry.seq)).toEqual([1, 2, 3]);
  });

  it(`retains exactly ${HISTORY_LIMIT} snapshots, dropping the oldest`, () => {
    let history = createHistory(doc(0));
    const extra = 5;
    for (let i = 1; i <= HISTORY_LIMIT + extra; i += 1) {
      history = pushHistory(history, doc(i - 1), doc(i), `edit${i}`).history;
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    // Edit i records doc(i-1), so 105 edits record doc(0)..doc(104). Keeping
    // the newest 100 leaves doc(5)..doc(104).
    expect(history.past[0]!.document).toEqual({ n: extra });
    expect(history.past[HISTORY_LIMIT - 1]!.document).toEqual({ n: HISTORY_LIMIT + extra - 1 });
    expect(history.present).toEqual({ n: HISTORY_LIMIT + extra });
  });

  it('keeps the ring bounded no matter how many edits arrive', () => {
    let history = createHistory(doc(0));
    for (let i = 1; i <= 500; i += 1) {
      history = pushHistory(history, doc(i - 1), doc(i), 'edit').history;
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect(history.future).toHaveLength(0);
  });

  it('discards the redo branch on a new edit', () => {
    let history = createHistory(doc(0));
    history = pushHistory(history, doc(0), doc(1), 'a').history;
    history = pushHistory(history, doc(1), doc(2), 'b').history;
    history = undoHistory(history).history;
    expect(canRedo(history)).toBe(true);
    history = pushHistory(history, doc(2), doc(3), 'c').history;
    expect(canRedo(history)).toBe(false);
    expect(history.future).toEqual([]);
  });
});

describe('undoHistory', () => {
  it('restores the previous document', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'a');
    const undone = undoHistory(step.history);
    expect(undone.changed).toBe(true);
    expect(undone.history.present).toEqual({ n: 0 });
  });

  it('moves the undone step onto the redo branch', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'a');
    const undone = undoHistory(step.history);
    expect(redoLabel(undone.history)).toBe('a');
    expect(canRedo(undone.history)).toBe(true);
  });

  it('refuses when there is nothing to undo, without changing state', () => {
    const history = createHistory(doc(0));
    const undone = undoHistory(history);
    expect(undone.changed).toBe(false);
    expect(undone.history).toBe(history);
  });

  it('unwinds a whole run of edits in order', () => {
    let history = createHistory(doc(0));
    for (const n of [1, 2, 3]) {
      history = pushHistory(history, doc(n - 1), doc(n), `e${n}`).history;
    }
    history = undoHistory(history).history;
    history = undoHistory(history).history;
    history = undoHistory(history).history;
    expect(history.present).toEqual({ n: 0 });
    expect(canUndo(history)).toBe(false);
    expect(history.future).toHaveLength(3);
  });

  it('stops at the oldest retained snapshot under a full ring', () => {
    let history = createHistory(doc(0));
    // 23 edits record doc(0)..doc(22); the newest 20 are doc(3)..doc(22).
    const extra = 3;
    for (let i = 1; i <= HISTORY_LIMIT + extra; i += 1) {
      history = pushHistory(history, doc(i - 1), doc(i), 'e').history;
    }
    for (let i = 0; i < HISTORY_LIMIT; i += 1) {
      expect(undoHistory(history).changed).toBe(true);
      history = undoHistory(history).history;
    }
    // Oldest retained snapshot is doc(extra), so a full unwind lands there.
    expect(history.present).toEqual({ n: extra });
    expect(undoHistory(history).changed).toBe(false);
  });
});

describe('redoHistory', () => {
  it('reapplies the undone document', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'a');
    const undone = undoHistory(step.history);
    const redone = redoHistory(undone.history);
    expect(redone.changed).toBe(true);
    expect(redone.history.present).toEqual({ n: 1 });
  });

  it('consumes the redo branch', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'a');
    const redone = redoHistory(undoHistory(step.history).history);
    expect(canRedo(redone.history)).toBe(false);
    expect(redone.history.future).toEqual([]);
  });

  it('refuses when there is nothing to redo, without changing state', () => {
    const history = createHistory(doc(0));
    const redone = redoHistory(history);
    expect(redone.changed).toBe(false);
    expect(redone.history).toBe(history);
  });

  it('round-trips undo then redo back to the same present', () => {
    const step = pushHistory(createHistory(doc(0)), doc(0), doc(1), 'a');
    const back = redoHistory(undoHistory(step.history).history).history;
    expect(back.present).toEqual({ n: 1 });
    expect(back.past).toHaveLength(1);
  });

  it('redoes a multi-step sequence in order', () => {
    let history = createHistory(doc(0));
    for (const n of [1, 2, 3]) {
      history = pushHistory(history, doc(n - 1), doc(n), `e${n}`).history;
    }
    for (let i = 0; i < 3; i += 1) history = undoHistory(history).history;
    for (const expected of [1, 2, 3]) {
      history = redoHistory(history).history;
      expect(history.present).toEqual({ n: expected });
    }
  });
});
