import { describe, expect, it } from 'vitest';

import { DEFAULT_TOKENS, type DesignTokens } from '../contract/designTokens';
import type { LayoutDocument, Placement, WidgetInstance } from '../contract/layoutDocument';
import { layoutDocumentSchema } from '../contract/layoutDocument';
import { VALID_TOKENS, validDocument } from '../test/fixtures';

import type { BuilderAction } from './actions';
import { canRedo, canUndo, HISTORY_LIMIT } from './history';
import { builderReducer, createInitialState, currentDocument, type BuilderState } from './reducer';
import { effectiveTokensFor } from './selectors';

/** The fixture's single page id, so the tests do not hard-code it. */
const PAGE_ID = validDocument().pages[0]!.pageId;

const widget = (instanceId: string, extra: Partial<WidgetInstance> = {}): WidgetInstance => ({
  instanceId,
  // `kpi-tile` and `props` are both required by the schema, so a helper that
  // omits them would produce a document the schema rejects.
  type: 'kpi-tile',
  props: {},
  required: false,
  ...extra,
});

const place = (over: Partial<Placement> = {}): Placement => ({
  instanceId: 'w1',
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  ...over,
});

/** Initial state whose single page already carries the given instances. */
function stateWith(
  instances: WidgetInstance[],
  extra: Partial<{ enabledModules: string[] }> = {},
): BuilderState {
  const base = validDocument();
  const document: LayoutDocument = {
    ...base,
    pages: [
      {
        ...base.pages[0]!,
        instances,
        placements: { desktop: [], tablet: [], mobile: [] },
      },
    ],
  };
  return createInitialState({ document, enabledModules: extra.enabledModules ?? [] });
}

const dispatch = (state: BuilderState, ...actions: BuilderAction[]) =>
  actions.reduce(builderReducer, state);

const doc = (state: BuilderState): LayoutDocument => currentDocument(state);
const page = (state: BuilderState) => doc(state).pages[0]!;

describe('createInitialState', () => {
  it('hydrates the document and marks nothing dirty', () => {
    const state = createInitialState({ document: validDocument() });
    expect(doc(state).schemaVersion).toBe(1);
    expect(state.ui.dirty).toBe(false);
    expect(state.ui.selectedInstanceId).toBeNull();
    expect(canUndo(state.history)).toBe(false);
  });

  it('takes the document default breakpoint', () => {
    const state = createInitialState({ document: validDocument() });
    expect(state.ui.breakpoint).toBe(validDocument().defaultBreakpoint);
  });

  it('lets the caller override the breakpoint', () => {
    const state = createInitialState({ document: validDocument(), breakpoint: 'mobile' });
    expect(state.ui.breakpoint).toBe('mobile');
  });

  it('records no history for the initial hydration', () => {
    expect(createInitialState({ document: validDocument() }).history.past).toEqual([]);
  });
});

describe('tokens/set', () => {
  it('replaces one token group', () => {
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } },
    );
    expect(doc(state).tokens.color.primary).toBe('#000000');
  });

  it('leaves the other token groups alone', () => {
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } },
    );
    expect(doc(state).tokens.typography.fontFamily).toBe(DEFAULT_TOKENS.typography.fontFamily);
  });

  it('marks the document dirty', () => {
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } },
    );
    expect(state.ui.dirty).toBe(true);
  });

  it('is undoable', () => {
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } },
    );
    expect(canUndo(state.history)).toBe(true);
    expect(doc(dispatch(state, { type: 'history/undo' })).tokens.color.primary).toBe(
      validDocument().tokens.color.primary,
    );
  });

  it('coalesces a gestureId burst into ONE history entry', () => {
    // A Theme/Brand panel typing burst or colour-picker drag shares one gesture
    // id across its dispatches (reducer `gestureOf`), so undoing once returns to
    // the pre-gesture palette, not to every keystroke of the drag.
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#111111' }, gestureId: 'g1' },
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#222222' }, gestureId: 'g1' },
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#BBBBBB' }, gestureId: 'g1' },
    );
    expect(doc(state).tokens.color.primary).toBe('#BBBBBB');
    // One entry: past is 1, and undoing lands directly on the original palette.
    expect(state.history.past.length).toBe(1);
    const undone = dispatch(state, { type: 'history/undo' });
    expect(doc(undone).tokens.color.primary).toBe(validDocument().tokens.color.primary);
  });

  it('coalesces a preset applied across several groups into ONE history entry', () => {
    // Preset apply = same gesture id on `color` + `shape` + `motion` + `shell`.
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#FF0000' }, gestureId: 'preset' },
      { type: 'tokens/set', group: 'shape', values: { borderRadius: 'full' }, gestureId: 'preset' },
      { type: 'tokens/set', group: 'shell', values: { ...DEFAULT_TOKENS.shell, spacingScale: 1.5 }, gestureId: 'preset' },
    );
    expect(state.history.past.length).toBe(1);
    const undone = dispatch(state, { type: 'history/undo' });
    expect(doc(undone).tokens.shape.borderRadius).toBe(validDocument().tokens.shape.borderRadius);
    // Coalescing has no effect on a fresh gesture id: a NEW gesture opens a 2nd entry.
    const again = dispatch(state, {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#00FF00' },
      gestureId: 'preset-2',
    });
    expect(again.history.past.length).toBe(2);
  });
});

describe('ui/setPreviewMode', () => {
  it('switches the frame palette, UI-only: not undoable, not dirty', () => {
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'ui/setPreviewMode', mode: 'dark' },
    );
    expect(state.ui.previewMode).toBe('dark');
    expect(state.ui.dirty).toBe(false);
    expect(canUndo(state.history)).toBe(false);
    expect(doc(state).tokens).toEqual(validDocument().tokens);
  });

  it('ignores a no-op switch', () => {
    const base = createInitialState({ document: validDocument() });
    const next = dispatch(base, { type: 'ui/setPreviewMode', mode: 'light' });
    expect(next).toBe(base);
  });
});

describe('ui/setPreviewTokens', () => {
  it('previews tokens on the canvas without writing, dirtying or undoing', () => {
    const preview: DesignTokens = {
      ...VALID_TOKENS,
      color: { ...VALID_TOKENS.color, primary: '#FF00FF' },
    };
    const state = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'ui/setPreviewTokens', tokens: preview },
    );
    expect(effectiveTokensFor(state).color.primary).toBe('#FF00FF');
    expect(state.ui.dirty).toBe(false);
    expect(canUndo(state.history)).toBe(false);
    expect(doc(state).tokens.color.primary).toBe(validDocument().tokens.color.primary);
  });

  it('clears back to the authored tokens when set to null', () => {
    const pre = dispatch(
      createInitialState({ document: validDocument() }),
      { type: 'ui/setPreviewTokens', tokens: { ...VALID_TOKENS, color: { ...VALID_TOKENS.color, primary: '#FF00FF' } } },
    );
    const clear = dispatch(pre, { type: 'ui/setPreviewTokens', tokens: null });
    expect(effectiveTokensFor(clear).color.primary).toBe(validDocument().tokens.color.primary);
    expect(clear.ui.previewTokens).toBeNull();
  });
});

describe('page/activate', () => {
  it('switches the active page', () => {
    const base = validDocument();
    const document: LayoutDocument = {
      ...base,
      pages: [base.pages[0]!, { ...base.pages[0]!, pageId: 'p2', name: 'Bar' }],
    };
    const state = dispatch(createInitialState({ document }), {
      type: 'page/activate',
      pageId: 'p2',
    });
    expect(doc(state).activePageId).toBe('p2');
  });

  it('ignores an unknown page id', () => {
    const state = createInitialState({ document: validDocument() });
    const next = dispatch(state, { type: 'page/activate', pageId: 'nope' });
    expect(next).toBe(state);
  });

  it('is undoable', () => {
    const base = validDocument();
    const document: LayoutDocument = {
      ...base,
      pages: [base.pages[0]!, { ...base.pages[0]!, pageId: 'p2' }],
    };
    const next = dispatch(createInitialState({ document }), { type: 'page/activate', pageId: 'p2' });
    expect(doc(dispatch(next, { type: 'history/undo' })).activePageId).toBe(base.activePageId);
  });
});

describe('page/upsert', () => {
  const base = validDocument();

  it('appends a new page', () => {
    const state = dispatch(createInitialState({ document: base }), {
      type: 'page/upsert',
      page: { ...base.pages[0]!, pageId: 'p2', name: 'Bar' },
    });
    expect(doc(state).pages).toHaveLength(2);
  });

  it('updates an existing page in place, keeping its order', () => {
    const document: LayoutDocument = {
      ...base,
      pages: [base.pages[0]!, { ...base.pages[0]!, pageId: 'p2', name: 'Bar' }],
    };
    const state = dispatch(createInitialState({ document }), {
      type: 'page/upsert',
      page: { ...base.pages[0]!, pageId: 'p2', name: 'Renamed' },
    });
    expect(doc(state).pages).toHaveLength(2);
    expect(doc(state).pages[1]!.name).toBe('Renamed');
  });
});

describe('page/remove', () => {
  it('removes the page', () => {
    const base = validDocument();
    const document: LayoutDocument = {
      ...base,
      pages: [base.pages[0]!, { ...base.pages[0]!, pageId: 'p2' }],
    };
    const state = dispatch(createInitialState({ document }), {
      type: 'page/remove',
      pageId: 'p2',
    });
    expect(doc(state).pages.map((p) => p.pageId)).toEqual([base.pages[0]!.pageId]);
  });

  it('refuses to delete the last page, because the schema requires one', () => {
    const state = createInitialState({ document: validDocument() });
    const next = dispatch(state, { type: 'page/remove', pageId: validDocument().pages[0]!.pageId });
    expect(next).toBe(state);
    expect(doc(next).pages).toHaveLength(1);
  });

  it('re-points activePageId when the active page is deleted', () => {
    const base = validDocument();
    const document: LayoutDocument = {
      ...base,
      pages: [base.pages[0]!, { ...base.pages[0]!, pageId: 'p2' }],
      activePageId: 'p2',
    };
    const state = dispatch(createInitialState({ document }), { type: 'page/remove', pageId: 'p2' });
    expect(doc(state).activePageId).toBe(base.pages[0]!.pageId);
    expect(doc(state).activePageId).not.toBe('p2');
  });
});

describe('widget/add', () => {
  it('adds an instance', () => {
    const state = dispatch(stateWith([]), {
      type: 'widget/add',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      instance: widget('w1'),
    });
    expect(page(state).instances).toHaveLength(1);
  });

  it('ignores an unknown page', () => {
    const state = stateWith([]);
    expect(dispatch(state, { type: 'widget/add', pageId: 'ghost-page', breakpoint: 'desktop', instance: widget('w1') })).toBe(state);
  });

  it('refuses a duplicate instance id rather than corrupting the document', () => {
    const state = stateWith([widget('w1')]);
    const next = dispatch(state, {
      type: 'widget/add',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      instance: widget('w1'),
    });
    expect(next).toBe(state);
    expect(page(next).instances).toHaveLength(1);
  });

  it('is undoable', () => {
    const added = dispatch(stateWith([]), {
      type: 'widget/add',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      instance: widget('w1'),
    });
    expect(page(dispatch(added, { type: 'history/undo' })).instances).toHaveLength(0);
  });
});

describe('widget/updateProps', () => {
  it('replaces the props of the named instance only', () => {
    const state = dispatch(
      stateWith([widget('w1', { props: { showTotals: false } }), widget('w2', { props: { showTotals: true } })]),
      { type: 'widget/updateProps', pageId: PAGE_ID, instanceId: 'w1', props: { showTotals: true } },
    );
    expect(page(state).instances[0]!.props).toEqual({ showTotals: true });
    expect(page(state).instances[1]!.props).toEqual({ showTotals: true });
  });

  it('ignores an unknown instance', () => {
    const state = stateWith([widget('w1')]);
    expect(
      dispatch(state, { type: 'widget/updateProps', pageId: PAGE_ID, instanceId: 'ghost', props: {} }),
    ).toBe(state);
  });
});

describe('widget/remove', () => {
  it('removes the instance and its placements at every breakpoint', () => {
    const state = dispatch(stateWith([widget('w1'), widget('w2')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' }), place({ instanceId: 'w2', x: 6 })],
    });
    expect(page(state).placements.desktop).toHaveLength(2);

    const removed = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w1' });
    expect(page(removed).instances.map((i) => i.instanceId)).toEqual(['w2']);
    expect(page(removed).placements.desktop.map((p) => p.instanceId)).toEqual(['w2']);
  });

  it('refuses to delete a required widget and says why', () => {
    const state = stateWith([widget('nav', { required: true })]);
    const next = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'nav' });
    // The document is untouched, but the refusal is REPORTED: a silent no-op would
    // leave the operator pressing Delete and concluding the app is broken.
    expect(page(next).instances).toHaveLength(1);
    expect(next.lastProblems[0]!.code).toBe('delete-required');
    expect(next.history.past).toHaveLength(0);
  });

  it('clears a dangling selection', () => {
    const state = dispatch(
      stateWith([widget('w1')]),
      { type: 'widget/select', pageId: PAGE_ID, instanceId: 'w1' },
    );
    expect(state.ui.selectedInstanceId).toBe('w1');
    const removed = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w1' });
    expect(removed.ui.selectedInstanceId).toBeNull();
  });

  it('leaves an unrelated selection alone', () => {
    const state = dispatch(
      stateWith([widget('w1'), widget('w2')]),
      { type: 'widget/select', pageId: PAGE_ID, instanceId: 'w2' },
    );
    expect(dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w1' }).ui.selectedInstanceId).toBe('w2');
  });

  it('keeps the document schema-valid after a delete', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' })],
    });
    const removed = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w1' });
    expect(layoutDocumentSchema.safeParse(doc(removed)).success).toBe(true);
  });

  it('undoes a gesture-shared multi-delete in one step', () => {
    // The keyboard shortcut dispatches one `widget/remove` per selected widget with
    // a SHARED gesture id. Without the id each removal would push its own history
    // entry, so one Delete keypress on three widgets would need three undos and the
    // widgets would reappear one at a time.
    let state = stateWith([widget('w1'), widget('w2'), widget('w3')]);
    state = dispatch(state, {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' }), place({ instanceId: 'w2', x: 4 }), place({ instanceId: 'w3', x: 8 })],
    });

    const beforeDeletes = state.history.past.length;
    for (const instanceId of ['w3', 'w2', 'w1']) {
      state = dispatch(state, {
        type: 'widget/remove',
        pageId: PAGE_ID,
        instanceId,
        gestureId: 'g-multi-delete',
      });
    }
    expect(page(state).instances).toHaveLength(0);
    // ONE entry for three removals, not three.
    expect(state.history.past).toHaveLength(beforeDeletes + 1);

    const undone = dispatch(state, { type: 'history/undo' });
    expect(page(undone).instances.map((i) => i.instanceId)).toEqual(['w1', 'w2', 'w3']);
    expect(page(undone).placements.desktop).toHaveLength(3);
  });

  it('undoes two separate deletes one at a time', () => {
    // The counter-test: gesture coalescing must not make every delete in the session
    // part of one group. Two deletes with DIFFERENT ids are two undo steps.
    let state = stateWith([widget('w1'), widget('w2')]);
    state = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w1', gestureId: 'g-1' });
    state = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w2', gestureId: 'g-2' });
    expect(state.history.past).toHaveLength(2);

    // Undo unwinds in reverse order of application, so the first undo brings back
    // the widget removed LAST.
    const once = dispatch(state, { type: 'history/undo' });
    expect(page(once).instances.map((i) => i.instanceId)).toEqual(['w2']);
    const twice = dispatch(once, { type: 'history/undo' });
    expect(page(twice).instances.map((i) => i.instanceId)).toEqual(['w1', 'w2']);
  });
});

describe('layout/commit', () => {
  it('writes placements for the breakpoint', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' })],
    });
    expect(page(state).placements.desktop).toHaveLength(1);
  });

  it('leaves the other breakpoints untouched, so they are independent', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1', x: 2 })],
    });
    expect(page(state).placements.mobile).toEqual([]);
    expect(page(state).placements.desktop[0]!.x).toBe(2);
  });

  it('clamps an overhanging placement instead of refusing it', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1', x: 11, w: 4 })],
    });
    expect(page(state).placements.desktop[0]!.x).toBe(8);
  });

  it('refuses the whole commit when a placement is invalid', () => {
    const state = dispatch(stateWith([widget('w1'), widget('w2')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' }), place({ instanceId: 'ghost' })],
    });
    expect(page(state).placements.desktop).toEqual([]);
  });

  it('reports the guardrail problem message', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'ghost' })],
    });
    expect(state.lastProblems.length).toBeGreaterThan(0);
    expect(state.lastProblems[0]!.code).toBe('not-on-breakpoint');
    expect(state.lastProblems[0]!.message).toMatch(/ghost/);
  });

  it('does not push history for a refused commit', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'ghost' })],
    });
    expect(canUndo(state.history)).toBe(false);
  });

  it('clears the previous problems after a successful commit', () => {
    const failed = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'ghost' })],
    });
    const fixed = dispatch(failed, {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'w1' })],
    });
    expect(fixed.lastProblems).toEqual([]);
  });

  it('suspends an instance whose module is not licensed, without deleting it', () => {
    const state = dispatch(
      stateWith(
        [
          widget('w1', { requiresModule: ['kitchen'] }),
          widget('w2', { requiresModule: ['tables'] }),
        ],
        { enabledModules: ['kitchen'] },
      ),
      {
        type: 'layout/commit',
        pageId: PAGE_ID,
        breakpoint: 'desktop',
        placements: [place({ instanceId: 'w1' }), place({ instanceId: 'w2', x: 6 })],
      },
    );
    expect(page(state).instances.map((i) => i.suspended)).toEqual([undefined, true]);
  });

  it('keeps an instance unsuspended when its module is licensed', () => {
    const state = dispatch(
      stateWith([widget('w1', { requiresModule: ['kitchen'] })], { enabledModules: ['kitchen'] }),
      {
        type: 'layout/commit',
        pageId: PAGE_ID,
        breakpoint: 'desktop',
        placements: [place({ instanceId: 'w1' })],
      },
    );
    expect(page(state).instances[0]!.suspended).toBeUndefined();
  });
});

describe('breakpoint/set', () => {
  it('changes the previewed breakpoint', () => {
    const state = dispatch(createInitialState({ document: validDocument() }), {
      type: 'breakpoint/set',
      breakpoint: 'mobile',
    });
    expect(state.ui.breakpoint).toBe('mobile');
  });

  it('is NOT undoable: it would burn a history slot on a no-op snapshot', () => {
    const state = dispatch(createInitialState({ document: validDocument() }), {
      type: 'breakpoint/set',
      breakpoint: 'mobile',
    });
    expect(canUndo(state.history)).toBe(false);
    expect(state.history.past).toEqual([]);
  });

  it('returns the same state when the breakpoint is unchanged', () => {
    const state = createInitialState({ document: validDocument(), breakpoint: 'mobile' });
    expect(dispatch(state, { type: 'breakpoint/set', breakpoint: 'mobile' })).toBe(state);
  });
});

describe('widget/select', () => {
  it('selects an instance', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'widget/select',
      pageId: PAGE_ID,
      instanceId: 'w1',
    });
    expect(state.ui.selectedInstanceId).toBe('w1');
  });

  it('clears the selection with a null id', () => {
    const state = dispatch(
      stateWith([widget('w1')]),
      { type: 'widget/select', pageId: PAGE_ID, instanceId: 'w1' },
      { type: 'widget/select', pageId: PAGE_ID, instanceId: null },
    );
    expect(state.ui.selectedInstanceId).toBeNull();
  });

  it('is NOT undoable', () => {
    const state = dispatch(stateWith([widget('w1')]), {
      type: 'widget/select',
      pageId: PAGE_ID,
      instanceId: 'w1',
    });
    expect(canUndo(state.history)).toBe(false);
  });
});

describe('save/markClean', () => {
  it('clears the dirty flag', () => {
    const dirty = dispatch(createInitialState({ document: validDocument() }), {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#000000' },
    });
    expect(dirty.ui.dirty).toBe(true);
    expect(dispatch(dirty, { type: 'save/markClean' }).ui.dirty).toBe(false);
  });

  it('does not touch history, so undo still works after a save', () => {
    const dirty = dispatch(createInitialState({ document: validDocument() }), {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#000000' },
    });
    const saved = dispatch(dirty, { type: 'save/markClean' });
    expect(canUndo(saved.history)).toBe(true);
    expect(doc(dispatch(saved, { type: 'history/undo' })).tokens.color.primary).toBe(
      validDocument().tokens.color.primary,
    );
  });
});

describe('history/undo and history/redo', () => {
  it('undoes and redoes a token edit', () => {
    const edited = dispatch(createInitialState({ document: validDocument() }), {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#000000' },
    });
    expect(doc(dispatch(edited, { type: 'history/undo' })).tokens.color.primary).toBe(
      validDocument().tokens.color.primary,
    );
    expect(doc(dispatch(dispatch(edited, { type: 'history/undo' }), { type: 'history/redo' })).tokens.color.primary).toBe(
      '#000000',
    );
  });

  it('is a no-op with nothing to undo, returning the same state', () => {
    const state = createInitialState({ document: validDocument() });
    expect(dispatch(state, { type: 'history/undo' })).toBe(state);
    expect(dispatch(state, { type: 'history/redo' })).toBe(state);
  });

  it('caps a long edit run at the ring limit', () => {
    let state = createInitialState({ document: validDocument() });
    // HISTORY_LIMIT + 40 edits, so the ring must saturate and drop the oldest.
    for (let i = 0; i < HISTORY_LIMIT + 40; i += 1) {
      state = dispatch(state, {
        type: 'tokens/set',
        group: 'color',
        values: { ...DEFAULT_TOKENS.color, primary: `#00000${i % 10}` },
      });
    }
    expect(state.history.past).toHaveLength(HISTORY_LIMIT);
  });

  it('drops the redo branch after a new edit', () => {
    const first = dispatch(createInitialState({ document: validDocument() }), {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#aaaaaa' },
    });
    const undone = dispatch(first, { type: 'history/undo' });
    expect(canRedo(undone.history)).toBe(true);
    const reEdited = dispatch(undone, {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#bbbbbb' },
    });
    expect(canRedo(reEdited.history)).toBe(false);
  });

  it('keeps a guardrail problem visible, because a refused commit pushed no history', () => {
    const failed = dispatch(stateWith([widget('w1')]), {
      type: 'layout/commit',
      pageId: PAGE_ID,
      breakpoint: 'desktop',
      placements: [place({ instanceId: 'ghost' })],
    });
    expect(failed.lastProblems.length).toBeGreaterThan(0);
    // Undo is a no-op here, so the message must survive; otherwise the user is
    // left with a silently rejected drag and no explanation.
    expect(dispatch(failed, { type: 'history/undo' }).lastProblems).toHaveLength(
      failed.lastProblems.length,
    );
  });
});

describe('document/replace', () => {
  it('swaps the whole document', () => {
    const replacement = validDocument();
    const state = dispatch(createInitialState({ document: validDocument() }), {
      type: 'document/replace',
      document: { ...replacement, activePageId: 'other' },
    });
    expect(doc(state).activePageId).toBe('other');
  });

  it('is undoable, so an import can be reverted', () => {
    const state = dispatch(createInitialState({ document: validDocument() }), {
      type: 'document/replace',
      document: { ...validDocument(), activePageId: 'other' },
    });
    expect(doc(dispatch(state, { type: 'history/undo' })).activePageId).toBe(
      validDocument().activePageId,
    );
  });

  it('marks the document dirty, since it now differs from what was saved', () => {
    const state = dispatch(createInitialState({ document: validDocument() }), {
      type: 'document/replace',
      document: { ...validDocument(), activePageId: 'other' },
    });
    expect(state.ui.dirty).toBe(true);
  });
});

describe('invariants', () => {
  it('keeps the document schema-valid across a long mixed edit run', () => {
    const base = validDocument();
    let state = createInitialState({
      document: { ...base, pages: [{ ...base.pages[0]!, instances: [widget('w1')], placements: { desktop: [], tablet: [], mobile: [] } }] },
    });

    // A COMPLETE group: `tokens/set` replaces the group wholesale, so a
    // partial group would drop the other keys and fail schema validation.
    state = dispatch(state, {
      type: 'tokens/set',
      group: 'color',
      values: { ...DEFAULT_TOKENS.color, primary: '#000000' },
    });
    state = dispatch(state, { type: 'widget/add', pageId: PAGE_ID, breakpoint: 'desktop', instance: widget('w2') });
    state = dispatch(state, { type: 'layout/commit', pageId: PAGE_ID, breakpoint: 'desktop', placements: [place({ instanceId: 'w1' }), place({ instanceId: 'w2', x: 6 })] });
    state = dispatch(state, { type: 'layout/commit', pageId: PAGE_ID, breakpoint: 'mobile', placements: [place({ instanceId: 'w1', w: 2 }), place({ instanceId: 'w2', w: 2, x: 2 })] });
    state = dispatch(state, { type: 'widget/updateProps', pageId: PAGE_ID, instanceId: 'w1', props: { showTotals: true } });
    state = dispatch(state, { type: 'widget/select', pageId: PAGE_ID, instanceId: 'w2' });
    state = dispatch(state, { type: 'breakpoint/set', breakpoint: 'tablet' });
    state = dispatch(state, { type: 'widget/remove', pageId: PAGE_ID, instanceId: 'w2' });

    expect(layoutDocumentSchema.safeParse(doc(state)).success).toBe(true);
  });

  it('unwinds that same run back to the original document', () => {
    const base = validDocument();
    let state = createInitialState({
      document: { ...base, pages: [{ ...base.pages[0]!, instances: [widget('w1')], placements: { desktop: [], tablet: [], mobile: [] } }] },
    });
    state = dispatch(state, { type: 'layout/commit', pageId: PAGE_ID, breakpoint: 'desktop', placements: [place({ instanceId: 'w1', x: 4 })] });
    state = dispatch(state, { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } });

    state = dispatch(state, { type: 'history/undo' }, { type: 'history/undo' });

    expect(doc(state)).toEqual({
      ...base,
      pages: [{ ...base.pages[0]!, instances: [widget('w1')], placements: { desktop: [], tablet: [], mobile: [] } }],
    });
  });

  it('never mutates the previous document snapshot', () => {
    const base = validDocument();
    const initial = createInitialState({ document: base });
    const snapshot = currentDocument(initial);
    dispatch(initial, { type: 'tokens/set', group: 'color', values: { ...DEFAULT_TOKENS.color, primary: '#000000' } });
    expect(currentDocument(initial).tokens.color.primary).toBe(base.tokens.color.primary);
    expect(snapshot).toBe(base);
  });
});
