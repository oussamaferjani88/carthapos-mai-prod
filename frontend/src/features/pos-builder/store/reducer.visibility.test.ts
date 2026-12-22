import { describe, expect, it } from 'vitest';

import type { LayoutDocument, WidgetInstance } from '../contract/layoutDocument';
import { validDocument } from '../test/fixtures';
import { builderReducer, createInitialState, currentDocument } from './reducer';

/** The fixture's single page id, so the tests do not hard-code it. */
const PAGE_ID = validDocument().pages[0]!.pageId;

const widget = (instanceId: string, extra: Partial<WidgetInstance> = {}): WidgetInstance => ({
  instanceId,
  type: 'kpi-tile',
  props: {},
  required: false,
  ...extra,
});

/**
 * `widget/updateStyle` (multi-select, one undo), `widget/updateVisibility`
 * and `ui/setPreviewContext`.
 *
 * The store guarantee this pins down: a Style-tab burst across several widgets
 * lands in ONE history entry (the same guarantee alignment has), and preview-as
 * is UI state that no undo/redo can resurrect.
 */
describe('widget/updateStyle', () => {
  function stylesDoc(): LayoutDocument {
    const base = validDocument();
    const instances = [widget('w1'), widget('w2')];
    const placements = {
      desktop: [
        { instanceId: 'w1', x: 0, y: 0, w: 4, h: 2 },
        { instanceId: 'w2', x: 4, y: 0, w: 4, h: 2 },
      ],
      tablet: [],
      mobile: [],
    } satisfies LayoutDocument['pages'][number]['placements'];
    return {
      ...base,
      pages: [{ ...base.pages[0]!, instances, placements }],
    };
  }

  it('replaces the style override on every named instance in one entry', () => {
    let state = createInitialState({ document: stylesDoc() });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1', 'w2'],
      style: { fontWeight: 700 },
      gestureId: 'g-style-burst',
    });

    const doc = currentDocument(state);
    const w1 = doc.pages[0]!.instances.find((instance) => instance.instanceId === 'w1')!;
    const w2 = doc.pages[0]!.instances.find((instance) => instance.instanceId === 'w2')!;
    expect(w1.style).toEqual({ fontWeight: 700 });
    expect(w2.style).toEqual({ fontWeight: 700 });
    expect(state.history.past.length).toBe(1);

    // One press of undo removes the whole burst.
    state = builderReducer(state, { type: 'history/undo' });
    const undone = currentDocument(state);
    for (const instance of undone.pages[0]!.instances) {
      expect(instance.style).toBeUndefined();
    }
  });

  it('coalesces a burst under one gesture id into a single history entry', () => {
    let state = createInitialState({ document: stylesDoc() });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1'],
      style: { textColor: 'muted' },
      gestureId: 'g1',
    });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1'],
      style: { textColor: 'muted', radius: 4 },
      gestureId: 'g1',
    });
    expect(state.history.past.length).toBe(1);
  });

  it('stores an empty override as undefined', () => {
    let state = createInitialState({ document: stylesDoc() });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1'],
      style: { fontWeight: 700 },
    });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1'],
      style: {},
    });
    expect(currentDocument(state).pages[0]!.instances[0]!.style).toBeUndefined();
  });

  it('ignores ids that do not exist on the page', () => {
    let state = createInitialState({ document: stylesDoc() });
    state = builderReducer(state, {
      type: 'widget/updateStyle',
      pageId: PAGE_ID,
      instanceIds: ['w1', 'does-not-exist'],
      style: { textColor: 'muted' },
    });
    expect(currentDocument(state).pages[0]!.instances[0]!.style).toBeUndefined();
  });
});

describe('widget/updateVisibility', () => {
  it('replaces the rules, and an empty list clears them', () => {
    const base = validDocument();
    const instances = [widget('w1'), widget('w2')];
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
    let state = createInitialState({ document });

    state = builderReducer(state, {
      type: 'widget/updateVisibility',
      pageId: PAGE_ID,
      instanceId: 'w1',
      visibility: [{ kind: 'role', values: ['manager'] }],
    });
    let doc = currentDocument(state);
    expect(doc.pages[0]!.instances[0]!.visibility).toEqual([{ kind: 'role', values: ['manager'] }]);
    expect(doc.pages[0]!.instances[1]!.visibility).toBeUndefined();

    state = builderReducer(state, {
      type: 'widget/updateVisibility',
      pageId: PAGE_ID,
      instanceId: 'w1',
      visibility: [],
    });
    doc = currentDocument(state);
    expect(doc.pages[0]!.instances[0]!.visibility).toBeUndefined();
  });
});

describe('ui/setPreviewContext', () => {
  it('is UI state: never persisted to history, never undoable', () => {
    let state = createInitialState({ document: validDocument() });
    state = builderReducer(state, { type: 'ui/setPreviewContext', previewContext: { role: 'manager' } });
    expect(state.ui.previewContext).toEqual({ role: 'manager' });
    expect(state.history.past.length).toBe(0);
  });

  it('overwrites the whole context', () => {
    let state = createInitialState({ document: validDocument() });
    state = builderReducer(state, { type: 'ui/setPreviewContext', previewContext: { role: 'manager' } });
    state = builderReducer(state, {
      type: 'ui/setPreviewContext',
      previewContext: { orderType: 'takeaway', timeOfDay: 780 },
    });
    expect(state.ui.previewContext).toEqual({ orderType: 'takeaway', timeOfDay: 780 });
  });
});