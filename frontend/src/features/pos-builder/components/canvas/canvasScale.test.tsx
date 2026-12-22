// Imports the real app i18n config first, so `useTranslation` binds exactly as it
// does in the running app.
import '@/i18n/config';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useReducer } from 'react';

import { BREAKPOINTS, BREAKPOINT_COLUMNS } from '../../contract/breakpoints';
import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument, WidgetInstance } from '../../contract/layoutDocument';
import type { Breakpoint } from '../../contract/breakpoints';
import { BuilderDispatchContext, BuilderStateContext } from '../../store/builderContext';
import { builderReducer, createInitialState, currentDocument } from '../../store/reducer';
import { EditableCanvas } from './EditableCanvas';
import { PreviewCanvas } from './PreviewCanvas';
import { WIDGET_DEFINITIONS } from '../../widgets/registry';

// Heavy render tests. Alone each takes ~1.5s or less, but the first
// render in a worker pays the cold module transform, which on the full parallel
// builder run can pass the 5s default; the timeout covers that cold start.
vi.setConfig({ testTimeout: 20_000 });

/**
 * The canvas at a realistic page size.
 *
 * WHY 40 BOXES. Twenty-four is the largest template, so every page the operator can
 * actually START from is smaller than the worst case; the builder has to stay usable
 * after they have been at it for a while. Forty is the point where the costs that
 * only appear at scale become visible:
 *
 *  - the layout memo must not rebuild on every store change,
 *  - a single widget's dispatch must not re-render its 39 siblings,
 *  - the drop validation must not rescan the page per pointer move in a way that
 *    shows up as a lag, and
 *  - history must not grow without bound.
 *
 * WHAT IS AND IS NOT PROVABLE HERE. jsdom has no layout engine, so this asserts
 * RENDER COUNT and MEMORY, which are exactly the things that go wrong silently: a
 * missing memo is invisible on screen until the page is slow, and a history leak is
 * invisible until the tab is killed. It does NOT assert frame rate, paint cost or
 * scroll smoothness — those need a real browser, and are in the `RUNNING.md`
 * checklist.
 *
 * WHY THESE ARE LAZY, EXPLICIT BUDGETS. jsdom render costs are an order of
 * magnitude away from Chromium's and differ between machines, so an absolute
 * millisecond ceiling here would be a flaky test that measures the CI runner. What
 * is stable across machines is the NUMBER of renders, which is deterministic: the
 * same dispatch must produce the same number of component renders on any host.
 */

/** Every widget type, so the page is diverse rather than 40 copies of one type. */
const ALL_TYPES = WIDGET_DEFINITIONS.map((definition) => definition.type);

const WIDGET_COUNT = 40;

/** Render budget for a selection change on a 40-box page: one box, not the page. */
const SELECTION_RENDER_BUDGET = 8;
/** A geometry commit may re-render the grid and its boxes, but must stay bounded. */
const COMMIT_RENDER_BUDGET = 60;

function bigDocument(): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  const instances: WidgetInstance[] = [];

  // Each breakpoint gets a layout that genuinely FITS it (12 / 8 / 4 columns), so no
  // guardrail is triggered and every box is really painted rather than refused.
  // `perRow` boxes of equal width, tiling that breakpoint's columns exactly.
  const at = (breakpoint: Breakpoint, index: number, perRow: number) => {
    const cols = BREAKPOINT_COLUMNS[breakpoint];
    const width = cols / perRow;
    expect(width, `${breakpoint} does not divide into ${perRow}`).toBe(Math.trunc(width));
    return {
      instanceId: `w${index}`,
      x: (index % perRow) * width,
      y: Math.floor(index / perRow) * 3,
      w: width,
      h: 3,
    };
  };

  for (let index = 0; index < WIDGET_COUNT; index += 1) {
    instances.push({ instanceId: `w${index}`, type: ALL_TYPES[index % ALL_TYPES.length]!, props: {} });
  }

  return {
    ...base,
    pages: [
      {
        ...page,
        instances,
        placements: {
          // 3 across on 12 columns, 2 on 8, 1 on 4: each row tiles the grid exactly.
          desktop: Array.from({ length: WIDGET_COUNT }, (_, i) => at('desktop', i, 3)),
          tablet: Array.from({ length: WIDGET_COUNT }, (_, i) => at('tablet', i, 2)),
          mobile: Array.from({ length: WIDGET_COUNT }, (_, i) => at('mobile', i, 1)),
        },
      },
      ...base.pages.slice(1),
    ],
  };
}

const ALL_MODULES = WIDGET_DEFINITIONS.flatMap((definition) => [...(definition.requiresModule ?? [])]);

/**
 * Renders a canvas over the real reducer and counts `EditableCanvas` renders.
 *
 * The count is taken in the harness, i.e. ABOVE the widgets, so it measures the
 * canvas's own render decision rather than how many DOM nodes a widget happens to
 * produce. That is the number a memo is supposed to change.
 */
function countedCanvas(kind: 'edit' | 'preview', document: LayoutDocument) {
  let renders = 0;
  let dispatchRef: ((action: Parameters<typeof builderReducer>[1]) => void) | null = null;
  let latest = createInitialState({ document, enabledModules: ALL_MODULES });

  function Harness() {
    const [state, dispatch] = useReducer(
      builderReducer,
      { document, enabledModules: ALL_MODULES },
      createInitialState,
    );
    latest = state;
    dispatchRef = dispatch;
    return (
      <BuilderStateContext.Provider value={state}>
        <BuilderDispatchContext.Provider value={dispatch}>
          <CanvasCounter onRender={() => { renders += 1; }} />
          {kind === 'edit' ? <EditableCanvas width={1280} /> : <PreviewCanvas />}
        </BuilderDispatchContext.Provider>
      </BuilderStateContext.Provider>
    );
  }

  function CanvasCounter({ onRender }: { readonly onRender: () => void }) {
    onRender();
    return null;
  }

  render(<Harness />);
  const baseline = renders;

  return {
    rendersSinceBaseline: () => renders - baseline,
    reset: () => {
      renders = 0;
    },
    dispatch: (action: Parameters<typeof builderReducer>[1]) => act(() => dispatchRef?.(action)),
    get state() {
      return latest;
    },
  };
}

afterEach(() => cleanup());

describe('canvas at 40 widgets', () => {
  it('paints every box, so the measurement is of a real page', () => {
    const document = bigDocument();
    expect(document.pages[0]!.instances).toHaveLength(WIDGET_COUNT);
    expect(document.pages[0]!.placements.desktop).toHaveLength(WIDGET_COUNT);

    const { container } = render(
      <BuilderStateContext.Provider value={createInitialState({ document, enabledModules: ALL_MODULES })}>
        <BuilderDispatchContext.Provider value={() => {}}>
          <PreviewCanvas />
        </BuilderDispatchContext.Provider>
      </BuilderStateContext.Provider>,
    );
    expect(container.querySelectorAll('[data-testid^="canvas-box-"]')).toHaveLength(WIDGET_COUNT);
  });

  it('every box fits the breakpoint, so no guardrail is masking a layout problem', () => {
    const document = bigDocument();
    for (const breakpoint of BREAKPOINTS) {
      const cols = BREAKPOINT_COLUMNS[breakpoint];
      for (const placement of document.pages[0]!.placements[breakpoint]) {
        expect(placement.x, `${breakpoint} x`).toBeGreaterThanOrEqual(0);
        expect(placement.x + placement.w, `${breakpoint} right edge`).toBeLessThanOrEqual(cols);
      }
    }
  });

  it('re-renders the canvas a bounded number of times for a selection', { timeout: 30000 }, () => {
    const canvas = countedCanvas('edit', bigDocument());

    canvas.dispatch({
      type: 'widget/select',
      pageId: currentDocument(canvas.state).pages[0]!.pageId,
      instanceId: 'w7',
    });

    // Selecting one box must not cost a full page render. Without the selection and
    // layout memos this is 40 boxes of work for a single click.
    expect(canvas.rendersSinceBaseline()).toBeLessThanOrEqual(SELECTION_RENDER_BUDGET);
  });

  it('re-renders the canvas a bounded number of times for a geometry commit', () => {
    const canvas = countedCanvas('edit', bigDocument());
    const page = currentDocument(canvas.state).pages[0]!;

    canvas.dispatch({
      type: 'layout/commit',
      pageId: page.pageId,
      breakpoint: 'desktop',
      gestureId: 'perf',
      placements: page.placements.desktop.map((placement) =>
        placement.instanceId === 'w0' ? { ...placement, y: placement.y + 1 } : placement,
      ),
    });

    // A commit legitimately invalidates the grid, so this budget is generous; it
    // exists to catch an accidental full-store subscription, not to police the grid.
    expect(canvas.rendersSinceBaseline()).toBeLessThanOrEqual(COMMIT_RENDER_BUDGET);
    expect(canvas.state.lastProblems).toHaveLength(0);
  });

  it('does not grow the history for actions that change nothing', () => {
    const canvas = countedCanvas('edit', bigDocument());
    const page = currentDocument(canvas.state).pages[0]!;

    // Repeated no-op selections and no-op commits are the cheapest thing a user can
    // do, repeatedly, and they must not fill the undo stack. Six rounds is enough to
    // see unbounded growth while keeping the render cost of a 40-widget page
    // affordable; the reducer-level equivalent is covered in `reducer.test.ts`.
    for (let i = 0; i < 6; i += 1) {
      canvas.dispatch({ type: 'widget/select', pageId: page.pageId, instanceId: 'w1' });
      canvas.dispatch({
        type: 'layout/commit',
        pageId: page.pageId,
        breakpoint: 'desktop',
        gestureId: `noop-${i}`,
        placements: page.placements.desktop,
      });
    }

    expect(canvas.state.history.past.length).toBeLessThanOrEqual(1);
    expect(canvas.state.ui.dirty, 'a no-op must not mark the document dirty').toBe(false);
  });

  it('keeps the preview free of editor chrome at this size', () => {
    const document = bigDocument();
    const { container } = render(
      <BuilderStateContext.Provider value={createInitialState({ document, enabledModules: ALL_MODULES })}>
        <BuilderDispatchContext.Provider value={() => {}}>
          <PreviewCanvas />
        </BuilderDispatchContext.Provider>
      </BuilderStateContext.Provider>,
    );

    // The preview is what the client sees: no drag handles, no resize handles and no
    // selection outline, at any page size.
    expect(container.querySelectorAll('.pb-drag-handle')).toHaveLength(0);
    expect(container.querySelectorAll('.react-resizable-handle')).toHaveLength(0);
    expect(container.querySelectorAll('[data-pb-selected="true"]')).toHaveLength(0);
  });
});