import { describe, expect, it } from 'vitest';

import type { LayoutDocument } from '../contract/layoutDocument';
import { validDocument } from '../test/fixtures';

import { isUndoable } from './actions';
import { builderReducer, createInitialState, currentDocument, type BuilderState } from './reducer';

/** A two-page document so `page/activate` has somewhere else to go. */
function twoPageDocument(): LayoutDocument {
  const base = validDocument();
  const first = base.pages[0]!;
  return {
    ...base,
    pages: [first, { ...first, pageId: 'p2', name: 'Second' }],
    activePageId: first.pageId,
  };
}

function initial(): BuilderState {
  return createInitialState({ document: twoPageDocument() });
}

describe('ui/setCurrentPage', () => {
  it('is UI-only: not dirty, not undoable, no history entry', () => {
    const state = initial();
    const next = builderReducer(state, { type: 'ui/setCurrentPage', pageId: 'p2' });

    expect(next.ui.currentPageId).toBe('p2');
    expect(next.ui.dirty).toBe(false);
    expect(next.history).toBe(state.history);
    expect(isUndoable({ type: 'ui/setCurrentPage', pageId: 'p2' })).toBe(false);
  });

  it('is a no-op when the page id is unchanged', () => {
    const state = builderReducer(initial(), { type: 'ui/setCurrentPage', pageId: 'p2' });
    expect(builderReducer(state, { type: 'ui/setCurrentPage', pageId: 'p2' })).toBe(state);
  });

  it('can return to following the document with null', () => {
    const state = builderReducer(initial(), { type: 'ui/setCurrentPage', pageId: 'p2' });
    const cleared = builderReducer(state, { type: 'ui/setCurrentPage', pageId: null });
    expect(cleared.ui.currentPageId).toBeNull();
  });

  it('is dropped when the editor activates a page, so the document wins again', () => {
    const overridden = builderReducer(initial(), { type: 'ui/setCurrentPage', pageId: 'p2' });
    const activated = builderReducer(overridden, { type: 'page/activate', pageId: 'p2' });
    expect(activated.ui.currentPageId).toBeNull();
  });

  it('never leaks into the document', () => {
    const state = initial();
    const before = currentDocument(state).activePageId;
    const next = builderReducer(state, { type: 'ui/setCurrentPage', pageId: 'p2' });
    // The document's own active page is untouched; only the UI override moved.
    expect(currentDocument(next).activePageId).toBe(before);
  });
});

describe('document/replace (a model, a template, an import)', () => {
  it('stays on the page being looked at, and lets go of one the new document lacks', () => {
    const two = twoPageDocument();
    const document = { ...two, pages: [two.pages[0]!] };
    const looking = builderReducer(initial(), { type: 'ui/setCurrentPage', pageId: 'p2' });
    expect(builderReducer(looking, { type: 'document/replace', document: { ...two } }).ui.currentPageId).toBe('p2');
    expect(builderReducer(looking, { type: 'document/replace', document }).ui.currentPageId).toBeNull();
  });
});
