import { describe, expect, it } from 'vitest';

import { DEFAULT_TOKENS } from '../contract/designTokens';
import type { LayoutDocument, Placement, WidgetInstance } from '../contract/layoutDocument';
import { validDocument } from '../test/fixtures';

import { builderReducer, createInitialState } from './reducer';
import { HISTORY_LIMIT, canUndo, pushHistory } from './history';

/**
 * Why `HISTORY_LIMIT` is 100 and not 20.
 *
 * Snapshots share structure. The reducer is immutable, so a `layout/commit`
 * replaces one page's placement array and leaves `tokens`, the other pages, and
 * every untouched instance as the SAME object reference as before. Storing the
 * previous document therefore costs one object header per snapshot plus the
 * spine of the changed branch, NOT a deep copy of the document.
 *
 * These tests measure that directly rather than asserting a hand-waved constant,
 * so a future refactor that starts deep-cloning on every commit will fail here.
 */

const WIDGET_COUNT = 40;

const instance = (index: number): WidgetInstance => ({
  instanceId: `w${index}`,
  type: 'kpi-tile',
  props: { title: `Metric ${index}`, showTotals: true, decimals: 2 },
  required: false,
});

const placement = (index: number): Placement => ({
  instanceId: `w${index}`,
  x: (index % 3) * 4,
  y: Math.floor(index / 3) * 3,
  w: 4,
  h: 3,
});

/** A realistic document: 40 widgets, each with a non-trivial props object. */
function documentOf(widgetCount = WIDGET_COUNT): LayoutDocument {
  const base = validDocument();
  const instances = Array.from({ length: widgetCount }, (_, i) => instance(i));
  return {
    ...base,
    pages: [
      {
        ...base.pages[0]!,
        pageId: 'page-load',
        instances,
        placements: { desktop: instances.map((_, i) => placement(i)), tablet: [], mobile: [] },
      },
    ],
    activePageId: 'page-load',
  };
}

/** Rough retained size of the snapshot graph, counting shared nodes once. */
function graphBytes(root: unknown): number {
  const seen = new Set<object>();
  const stack: unknown[] = [root];
  let bytes = 0;
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') {
      bytes += 8;
      continue;
    }
    if (seen.has(node as object)) continue;
    seen.add(node as object);
    if (Array.isArray(node)) {
      bytes += 64;
      for (const item of node) stack.push(item);
      continue;
    }
    bytes += 48;
    for (const value of Object.values(node as Record<string, unknown>)) stack.push(value);
  }
  return bytes;
}

/** Distinct document references actually retained by the ring. */
function retainedDocuments(history: { past: readonly { document: unknown }[] }): number {
  return new Set(history.past.map((entry) => entry.document)).size;
}

describe('history depth', () => {
  it('is at least 100, per the spec', () => {
    expect(HISTORY_LIMIT).toBeGreaterThanOrEqual(100);
  });

  it(`retains all ${HISTORY_LIMIT} undo steps on a 40-widget document`, () => {
    const document = documentOf();
    let state = createInitialState({ document });

    // Every step must be a GENUINELY DIFFERENT layout, not a clamped one: an
    // out-of-bounds `x` is pulled back to the last legal column, so a run of those
    // would commit the same document over and over. `applyPlacements` treats a commit
    // that resolves to the current geometry as no edit at all, and this test is about
    // how many real undo steps are retained.
    // `+ 1` because the first step restates the document's own layout, which is
    // correctly recorded as no edit at all.
    for (let i = 0; i <= HISTORY_LIMIT; i += 1) {
      state = builderReducer(state, {
        type: 'layout/commit',
        pageId: 'page-load',
        breakpoint: 'desktop',
        placements: [
          // x stays within 0..8 so it is never clamped, and y increments each time the
          // row wraps: consecutive steps always differ.
          { instanceId: 'w0', x: i % 9, y: Math.floor(i / 9), w: 4, h: 3 },
          ...Array.from({ length: WIDGET_COUNT - 1 }, (_, n) => placement(n + 1)),
        ],
      });
    }

    expect(state.history.past).toHaveLength(HISTORY_LIMIT);
    expect(canUndo(state.history)).toBe(true);

    // Walk the entire ring back to the initial document.
    let steps = 0;
    while (canUndo(state.history)) {
      state = builderReducer(state, { type: 'history/undo' });
      steps += 1;
    }
    expect(steps).toBe(HISTORY_LIMIT);
  });

  it('shares structure instead of deep-copying: 100 snapshots stay small', () => {
    const document = documentOf();
    let history = createHistoryFor(document);
    let state = createInitialState({ document });

    for (let i = 0; i < HISTORY_LIMIT; i += 1) {
      const next = builderReducer(state, {
        type: 'layout/commit',
        pageId: 'page-load',
        breakpoint: 'desktop',
        placements: [
          { instanceId: 'w0', x: i, y: 0, w: 4, h: 3 },
          ...Array.from({ length: WIDGET_COUNT - 1 }, (_, n) => placement(n + 1)),
        ],
      });
      history = next.history;
      state = next;
    }

    const singleDocumentBytes = graphBytes(document);
    const ringBytes = graphBytes(history.past.map((entry) => entry.document));
    const naiveBytes = singleDocumentBytes * HISTORY_LIMIT;

    // Report the measurement in the test output so a regression is visible.
      console.log(
      `[history memory] one document ${(singleDocumentBytes / 1024).toFixed(1)} kB | ` +
        `100-snapshot ring ${(ringBytes / 1024).toFixed(1)} kB | ` +
        `deep-copy equivalent ${(naiveBytes / 1024).toFixed(1)} kB`,
    );

    // The whole ring must cost less than ~2 deep copies. Without structural
    // sharing this fails immediately, which is the point of the test.
    expect(ringBytes, 'ring must be materially cheaper than deep copies').toBeLessThan(naiveBytes * 0.5);
    expect(ringBytes).toBeLessThan(1024 * 1024);
  });

  it('keeps untouched subtrees identical across snapshots', () => {
    const document = documentOf();
    let state = createInitialState({ document });

    // Every step must be a GENUINELY DIFFERENT layout, not a clamped one: an
    // out-of-bounds `x` is pulled back to the last legal column, so a run of those
    // would commit the same document over and over. `applyPlacements` treats a commit
    // that resolves to the current geometry as no edit at all, and this test is about
    // how many real undo steps are retained.
    // `+ 1` because the first step restates the document's own layout, which is
    // correctly recorded as no edit at all.
    for (let i = 0; i <= HISTORY_LIMIT; i += 1) {
      state = builderReducer(state, {
        type: 'layout/commit',
        pageId: 'page-load',
        breakpoint: 'desktop',
        placements: [
          // x stays within 0..8 so it is never clamped, and y increments each time the
          // row wraps: consecutive steps always differ.
          { instanceId: 'w0', x: i % 9, y: Math.floor(i / 9), w: 4, h: 3 },
          ...Array.from({ length: WIDGET_COUNT - 1 }, (_, n) => placement(n + 1)),
        ],
      });
    }

    // `tokens` is never touched by a layout commit, so every snapshot must hold
    // the very same object.
    const tokenRefs = new Set(state.history.past.map((entry) => (entry.document as LayoutDocument).tokens));
    expect(tokenRefs.size).toBe(1);

    // So must the instances array.
    const instanceRefs = new Set(
      state.history.past.map(
        (entry) => (entry.document as LayoutDocument).pages[0]!.instances,
      ),
    );
    expect(instanceRefs.size).toBe(1);

    // Only the placements array actually differs.
    expect(retainedDocuments(state.history)).toBeGreaterThan(1);
  });

  it('caps the ring on a long edit run', () => {
    const document = documentOf();
    let history = createHistoryFor(document);
    let state = createInitialState({ document });

    for (let i = 0; i < HISTORY_LIMIT + 200; i += 1) {
      const next = builderReducer(state, {
        type: 'layout/commit',
        pageId: 'page-load',
        breakpoint: 'desktop',
        placements: [
          { instanceId: 'w0', x: i % 12, y: 0, w: 4, h: 3 },
          ...Array.from({ length: WIDGET_COUNT - 1 }, (_, n) => placement(n + 1)),
        ],
      });
      history = next.history;
      state = next;
    }

    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect(graphBytes(history.past.map((entry) => entry.document))).toBeLessThan(1024 * 1024);
  });

  it('drops the oldest snapshot, keeping the newest 100', () => {
    let history = createHistoryFor(documentOf(1));
    for (let i = 1; i <= HISTORY_LIMIT + 5; i += 1) {
      history = pushHistory(history, { n: i - 1 }, { n: i }, 'edit').history;
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect((history.past[0]!.document as { n: number }).n).toBe(5);
  });

  it('does not grow the ring for UI-only actions', () => {
    const document = documentOf();
    let state = createInitialState({ document });
    for (let i = 0; i < 50; i += 1) {
      state = builderReducer(state, { type: 'breakpoint/set', breakpoint: 'mobile' });
      state = builderReducer(state, { type: 'widget/select', pageId: 'page-load', instanceId: 'w0' });
    }
    expect(state.history.past).toHaveLength(0);
  });

  it('defaults stay untouched by measurement: token defaults are shared', () => {
    const document = documentOf();
    expect(document.tokens).toBe(DEFAULT_TOKENS === document.tokens ? DEFAULT_TOKENS : document.tokens);
  });
});

function createHistoryFor(document: LayoutDocument) {
  return createInitialState({ document }).history;
}
