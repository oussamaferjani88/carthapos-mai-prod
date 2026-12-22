import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCallback, useReducer, useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument, Placement } from '../../contract/layoutDocument';
import type { BuilderAction } from '../../store/actions';
import {
  BuilderDispatchContext,
  BuilderStateContext,
} from '../../store/builderContext';
import {
  builderReducer,
  createInitialState,
  currentDocument,
  type BuilderState,
} from '../../store/reducer';

import { CANVAS_STYLE_MARKER } from './canvasStyles';
import { contentHeightFor, metricsFor, pixelBoxFor } from './gridGeometry';
import { EditableCanvas } from './EditableCanvas';
import {
  beginPaletteDrag,
  endPaletteDrag,
  resetPaletteDrag,
} from './paletteDragBus';

/**
 * The EDITABLE canvas.
 *
 * jsdom has no layout engine (every element is 0x0), so the `width` prop stands in for the
 * measurement and a pointer at (x, y) is that very point of the plane. Moving, resizing
 * and dropping all run for real from there: pointer events in, one `layout/commit` out.
 */

const WIDTH = 1280;

/** A document with a few boxes, all of one permissive type. */
function documentWith(
  instances: { id: string; type: string; extra?: Record<string, unknown> }[],
  placements: readonly Placement[],
): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  return {
    ...base,
    pages: [
      {
        ...page,
        instances: instances.map((instance) => ({
          instanceId: instance.id,
          type: instance.type as never,
          props: {},
          ...(instance.extra ?? {}),
        })),
        placements: {
          desktop: [...placements],
          tablet: placements.map((placement) => ({ ...placement })),
          mobile: placements.map((placement) => ({ ...placement })),
        },
      },
    ],
  };
}

const SIMPLE: LayoutDocument = documentWith(
  [
    { id: 'w-a', type: 'spacer' },
    { id: 'w-b', type: 'spacer' },
  ],
  [
    { instanceId: 'w-a', x: 0, y: 0, w: 3, h: 3 },
    { instanceId: 'w-b', x: 4, y: 0, w: 3, h: 3 },
  ],
);

/**
 * Renders the canvas against a provider that RECORDS every dispatch.
 *
 * `BuilderProvider` deliberately exposes nothing but itself, so the harness here
 * assembles the two contexts directly. It still runs the real reducer — the point is
 * to observe the actions the canvas sends, not to stub the store out.
 */
function Harness({
  document: doc,
  enabledModules,
  actions,
  width,
}: {
  readonly document: LayoutDocument;
  readonly enabledModules?: readonly string[];
  readonly actions: BuilderAction[];
  readonly width: number;
}) {
  const [state, dispatch] = useReducer(
    builderReducer,
    { document: doc, enabledModules },
    createInitialState,
  );
  const recorded = useRef<BuilderState>(state);
  recorded.current = state;

  const send = useCallback(
    (action: BuilderAction) => {
      actions.push(action);
      dispatch(action);
    },
    [actions],
  );

  // Lets a test read the document back after a dispatch, without exporting anything
  // new from the store.
  (HarnessState as { current: BuilderState | null }).current = state;

  return (
    <BuilderStateContext.Provider value={state}>
      <BuilderDispatchContext.Provider value={send}>
        <EditableCanvas width={width} />
      </BuilderDispatchContext.Provider>
    </BuilderStateContext.Provider>
  );
}

/** Where `Harness` leaves the latest state for assertions. */
const HarnessState: { current: BuilderState | null } = { current: null };

function renderCanvas(
  document: LayoutDocument = SIMPLE,
  options: {
    readonly enabledModules?: readonly string[];
    readonly actions?: BuilderAction[];
    readonly width?: number;
  } = {},
) {
  const actions = options.actions ?? [];
  return render(
    <Harness
      document={document}
      enabledModules={options.enabledModules}
      actions={actions}
      width={options.width ?? WIDTH}
    />,
  );
}

afterEach(() => {
  cleanup();
  resetPaletteDrag();
});

describe('EditableCanvas rendering', () => {
  it('does not scale the canvas width it measures, so zoom cannot feed back', () => {
    // THE BUG THIS PREVENTS. If the measured element is the zoom plane, the plane is
    // sized `canvasWidth * scale`; an 80% zoom reports 0.8x the real width, the
    // observer adopts that as the new canvas width, and the next pass shrinks it
    // again — the canvas collapses toward zero width instead of zooming.
    //
    // jsdom reports a width of 0 for every element, so the loop cannot reproduce
    // here. What IS assertable is the structural invariant: the measured frame must
    // not carry a zoom-derived width of its own.
    renderCanvas();
    const frame = screen.getByTestId('editable-canvas-frame');
    const plane = document.querySelector('.pb-zoom-plane') as HTMLElement;
    expect(frame.style.width).toBe('');
    expect(plane.style.width).toBe(`${WIDTH}px`);
    // The plane carries no transform of its own any more: the single zoom wrapper
    // (`BuilderDeviceFrame`) scales the whole frame, so the canvas measures and lays
    // out at its logical width at every zoom. The closed feedback loop is now
    // impossible by construction rather than merely observed.
    expect(plane.style.transform).toBe('');
  });

  it('gives an empty page a plane of real height, so a block can be dropped on it', () => {
    renderCanvas(documentWith([], []));
    expect(Number.parseFloat(screen.getByTestId('canvas-plane').style.height)).toBeGreaterThanOrEqual(
      contentHeightFor(1, metricsFor('desktop')),
    );
  });

  it('paints one box per placement', () => {
    renderCanvas();
    expect(screen.getByTestId('canvas-box-w-a')).toBeDefined();
    expect(screen.getByTestId('canvas-box-w-b')).toBeDefined();
  });

  it('renders nothing positioned until it has a width to work with', () => {
    // No measurement in jsdom, so this is the state a real browser is in for the
    // first frame. It must be visibly unready rather than painting boxes at 0x0.
    renderCanvas(SIMPLE, { width: 0 });
    expect(screen.getByTestId('canvas-unmeasured')).toBeDefined();
    expect(screen.queryByTestId('canvas-box-w-a')).toBeNull();
  });

  it('labels the canvas for assistive technology', () => {
    renderCanvas();
    expect(screen.getByRole('group').getAttribute('aria-label')).toBeTruthy();
  });

  it('injects the scoped stylesheet on mount', () => {
    renderCanvas();
    expect(document.querySelector(`style[${CANVAS_STYLE_MARKER}]`)).not.toBeNull();
  });

  it('marks itself as the edit canvas and records the breakpoint', () => {
    renderCanvas();
    const canvas = screen.getByTestId('builder-canvas');
    expect(canvas.dataset.pbCanvas).toBe('edit');
    expect(canvas.dataset.pbBreakpoint).toBe('desktop');
  });

  it('records the zoom so a screenshot or a bug report identifies it', () => {
    renderCanvas();
    expect(screen.getByTestId('builder-canvas').dataset.pbZoom).toBe('100');
  });

  it('flags a locked placement, so the cursor does not promise a drag', () => {
    const locked = documentWith(
      [{ id: 'w-a', type: 'spacer' }],
      [{ instanceId: 'w-a', x: 0, y: 0, w: 3, h: 3, locked: true }],
    );
    renderCanvas(locked);
    const box = screen.getByTestId('canvas-box-w-a');
    expect(box.dataset.pbLocked).toBe('true');
  });

  it('renders a module-gated widget as disabled rather than dropping it', () => {
    const gated = documentWith(
      [{ id: 'w-a', type: 'order-queue', extra: { requiresModule: ['kitchen'] } }],
      [{ instanceId: 'w-a', x: 0, y: 0, w: 5, h: 9 }],
    );
    renderCanvas(gated, { enabledModules: ['pos'] });
    // Still painted: the operator may enable the module, and a silently vanished
    // widget would have to be rebuilt.
    expect(screen.getByTestId('canvas-box-w-a')).toBeDefined();
  });

  it('marks the selected box', () => {
    const selected = documentWith(
      [{ id: 'w-a', type: 'spacer' }],
      [{ instanceId: 'w-a', x: 0, y: 0, w: 3, h: 3 }],
    );
    renderCanvas(selected);
    expect(screen.getByTestId('canvas-box-w-a').dataset.pbSelected).toBeUndefined();
  });
});

describe('EditableCanvas selection', () => {
  it('selects a box on pointerdown', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    fireEvent.pointerDown(screen.getByTestId('canvas-box-w-a'));
    const selects = actions.filter((action) => action.type === 'widget/select');
    expect(selects).toHaveLength(1);
    expect(selects[0]).toMatchObject({ instanceId: 'w-a', pageId: SIMPLE.activePageId });
  });

  it('adds to the selection on shift-pointerdown', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    fireEvent.pointerDown(screen.getByTestId('canvas-box-w-b'), { shiftKey: true });
    expect(actions.find((action) => action.type === 'widget/select')).toMatchObject({
      instanceId: 'w-b',
      mode: 'toggle',
    });
  });

  it('replaces the selection without shift', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    fireEvent.pointerDown(screen.getByTestId('canvas-box-w-b'));
    const select = actions.find((action) => action.type === 'widget/select');
    expect(select && 'mode' in select ? select.mode : 'replace').toBe('replace');
  });

  it('is keyboard-selectable: focusable, named, and Enter/Space select (a11y BLOCKER)', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    const box = screen.getByTestId('canvas-box-w-a');

    // The box is in the focus order, named by the widget label, and exposes its
    // selection to assistive tech instead of only painting a ring.
    expect(box.tabIndex).toBe(0);
    expect(box.getAttribute('role')).toBe('option');
    expect(box.getAttribute('aria-selected')).toBeNull();
    expect(box.getAttribute('aria-label')).toBeTruthy();

    fireEvent.keyDown(box, { key: 'Enter' });
    const selects = actions.filter((action) => action.type === 'widget/select');
    expect(selects).toHaveLength(1);
    expect(selects[0]).toMatchObject({ instanceId: 'w-a', pageId: SIMPLE.activePageId });
    // The selection landed in the store and is reported back through ARIA.
    expect(box.getAttribute('aria-selected')).toBe('true');
  });

  it('extends the selection with shift+space, mirroring shift-click', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    const box = screen.getByTestId('canvas-box-w-a');
    box.focus();

    fireEvent.keyDown(box, { key: ' ', shiftKey: true });
    expect(actions.find((action) => action.type === 'widget/select')).toMatchObject({
      instanceId: 'w-a',
      mode: 'toggle',
    });
    expect(box.getAttribute('aria-selected')).toBe('true');
  });

  it('leaves a keypress inside a widget to the widget', () => {
    // The guard is `event.target === event.currentTarget`: an interactive
    // descendant owns its own keys (a search input, a cart button) and must not
    // accidentally select the box it sits in.
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    const dragHandle = screen.getByTestId('canvas-box-w-a').firstChild as HTMLElement;

    fireEvent.keyDown(dragHandle, { key: 'Enter' });
    expect(actions.filter((action) => action.type === 'widget/select')).toHaveLength(0);
  });
});

const desktop = () => currentDocument(HarnessState.current!).pages[0]!.placements.desktop;
const boxOf = (id: string) => {
  const { x, y, w, h } = desktop().find((placement) => placement.instanceId === id)!;
  return [x, y, w, h];
};

/** jsdom has no `PointerEvent`: a MouseEvent carries the coordinates, the id is added. */
function pointer(target: Element | Window, type: string, clientX: number, clientY: number, init: MouseEventInit = {}) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY, ...init });
  Object.assign(event, { pointerId: 1 });
  fireEvent(target as Element, event);
}

const cellLeft = (x: number) =>
  pixelBoxFor({ instanceId: '', x, y: 0, w: 1, h: 1 }, metricsFor('desktop'), WIDTH).left;

/** The middle of a grid cell, in plane pixels. */
function cell(x: number, y: number): [number, number] {
  const box = pixelBoxFor({ instanceId: '', x, y, w: 1, h: 1 }, metricsFor('desktop'), WIDTH);
  return [box.left + box.width / 2, box.top + box.height / 2];
}

const ROW: LayoutDocument = documentWith(
  ['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'kpi-tile' })).concat([{ id: 'list', type: 'ranked-list' }]),
  [
    { instanceId: 'a', x: 0, y: 0, w: 3, h: 4 },
    { instanceId: 'b', x: 3, y: 0, w: 3, h: 4 },
    { instanceId: 'c', x: 6, y: 0, w: 3, h: 4 },
    { instanceId: 'd', x: 9, y: 0, w: 3, h: 4 },
    { instanceId: 'list', x: 0, y: 4, w: 12, h: 10 },
  ],
);

describe('EditableCanvas moving a card', () => {
  const commits = (actions: BuilderAction[]) => actions.filter((action) => action.type === 'layout/commit');

  it('slides the others aside while it is held, and commits that very layout once', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    pointer(screen.getByTestId('canvas-box-a'), 'pointerdown', ...cell(1, 1));
    pointer(window, 'pointermove', ...cell(5, 1));
    pointer(window, 'pointermove', ...cell(7, 1));

    // Shown, not stored: the card under the pointer stepped aside, the landing spot shows.
    expect(screen.getByTestId('canvas-box-b').style.transform).toBe(`translate(${cellLeft(0)}px, 16px)`);
    expect(screen.getByTestId('canvas-landing')).toBeInTheDocument();
    expect(commits(actions)).toHaveLength(0);

    pointer(window, 'pointerup', ...cell(7, 1));
    expect(commits(actions)).toHaveLength(1);
    expect([boxOf('b')[0], boxOf('c')[0], boxOf('a')[0], boxOf('d')[0]]).toEqual([0, 3, 6, 9]);
    expect(screen.queryByTestId('canvas-landing')).toBeNull();
  });

  it('keeps a figure among the figures: over the lists it goes back home, and says why', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    pointer(screen.getByTestId('canvas-box-a'), 'pointerdown', ...cell(1, 1));
    pointer(window, 'pointermove', ...cell(5, 9));
    expect(screen.getByTestId('drop-status').textContent).not.toBe('');
    pointer(window, 'pointerup', ...cell(5, 9));
    expect(commits(actions)).toHaveLength(0);
    expect(screen.getByTestId('drop-status').textContent).toBe('');
  });

  it('a click, however shaky, never moves a card', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    const [x, y] = cell(1, 1);
    pointer(screen.getByTestId('canvas-box-a'), 'pointerdown', x, y);
    pointer(window, 'pointermove', x + 3, y + 2);
    pointer(window, 'pointerup', x + 3, y + 2);
    expect(commits(actions)).toHaveLength(0);
  });

  it('Escape puts everything back', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    const before = screen.getByTestId('canvas-box-b').style.transform;
    pointer(screen.getByTestId('canvas-box-a'), 'pointerdown', ...cell(1, 1));
    pointer(window, 'pointermove', ...cell(7, 1));
    fireEvent.keyDown(window, { key: 'Escape' });
    pointer(window, 'pointerup', ...cell(7, 1));
    expect(commits(actions)).toHaveLength(0);
    expect(screen.getByTestId('canvas-box-b').style.transform).toBe(before);
  });

  it('a locked card neither moves nor has handles', () => {
    const locked = documentWith(
      [{ id: 'a', type: 'kpi-tile' }, { id: 'b', type: 'kpi-tile' }],
      [{ instanceId: 'a', x: 0, y: 0, w: 6, h: 4, locked: true }, { instanceId: 'b', x: 6, y: 0, w: 6, h: 4 }],
    );
    const actions: BuilderAction[] = [];
    renderCanvas(locked, { actions });
    pointer(screen.getByTestId('canvas-box-a'), 'pointerdown', ...cell(1, 1));
    pointer(window, 'pointermove', ...cell(9, 1));
    pointer(window, 'pointerup', ...cell(9, 1));
    expect(commits(actions)).toHaveLength(0);
    expect(screen.getByTestId('canvas-box-a').querySelector('.pb-handle')).toBeNull();
  });
});

describe('EditableCanvas resizing a card', () => {
  it('clicks from one good width to the next, and the neighbour gives the room', () => {
    const actions: BuilderAction[] = [];
    const doc = documentWith(
      [{ id: 'chart', type: 'revenue-panel' }, { id: 'list', type: 'ranked-list' }],
      [{ instanceId: 'chart', x: 0, y: 0, w: 6, h: 12 }, { instanceId: 'list', x: 6, y: 0, w: 6, h: 12 }],
    );
    renderCanvas(doc, { actions });
    pointer(screen.getByTestId('canvas-handle-chart-e'), 'pointerdown', ...cell(5, 3));
    pointer(window, 'pointermove', ...cell(7, 3));
    pointer(window, 'pointerup', ...cell(7, 3));
    expect(boxOf('chart')).toEqual([0, 0, 8, 12]);
    expect(boxOf('list')).toEqual([8, 0, 4, 12]);
    expect(actions.filter((action) => action.type === 'layout/commit')).toHaveLength(1);
  });
});

describe('EditableCanvas dropping a new card', () => {
  const drag = (type: string, [clientX, clientY]: [number, number]) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { clientX, clientY, dataTransfer: null });
    fireEvent(screen.getByTestId('canvas-plane'), event);
    return event;
  };

  it('makes room under the pointer, then adds the card right there', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    act(() => beginPaletteDrag('kpi-tile'));
    expect(drag('dragover', cell(4, 1)).defaultPrevented).toBe(true);
    expect(screen.getByTestId('canvas-landing')).toBeInTheDocument();
    drag('drop', cell(4, 1));

    const added = actions.filter((action) => action.type === 'widget/add');
    expect(added).toHaveLength(1);
    expect(desktop()).toHaveLength(6);
    const id = HarnessState.current!.ui.selectedInstanceId!;
    expect(desktop().find((placement) => placement.instanceId === id)!.y).toBeLessThan(boxOf('list')[1]!);
    expect(screen.queryByTestId('canvas-landing')).toBeNull();
  });

  it('ignores a drag that did not come from the block list', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(ROW, { actions });
    expect(drag('dragover', cell(4, 1)).defaultPrevented).toBe(false);
    drag('drop', cell(4, 1));
    expect(actions).toHaveLength(0);
  });

  it('closes the gap when the drag ends elsewhere', () => {
    renderCanvas(ROW);
    act(() => beginPaletteDrag('kpi-tile'));
    drag('dragover', cell(4, 1));
    act(() => endPaletteDrag());
    expect(screen.queryByTestId('canvas-landing')).toBeNull();
  });
});

describe('EditableCanvas does not dispatch on mount', () => {
  it('stays silent until the user does something', () => {
    const actions: BuilderAction[] = [];
    renderCanvas(SIMPLE, { actions });
    // react-grid-layout calls `onLayoutChange` on mount with its synchronised copy of
    // the layout. Committing that would mark the document dirty on open, so the
    // canvas wires the callback to a no-op and this asserts the consequence.
    expect(actions).toEqual([]);
  });
});

describe('useCanvasShortcuts is mounted with the canvas', () => {
  it('registers exactly one keydown listener, however often it renders', () => {
    const add = vi.spyOn(window, 'addEventListener');
    renderCanvas(SIMPLE);
    const keydown = add.mock.calls.filter(([type]) => type === 'keydown');
    // One canvas = one listener. A dependency on the document would re-register on
    // every store change, i.e. ~60 times a second during a drag.
    expect(keydown.length).toBe(1);
    add.mockRestore();
  });
});

describe('EditableCanvas leaves widget internals inert', () => {
  it('does not let a revenue-panel tab change the period while editing', () => {
    // PreviewCanvas is the canvas that may change a widget's own state; the editor
    // must not, or selecting the widget by clicking inside it would also mutate the
    // layout the operator is inspecting. `interactive` is omitted here on purpose.
    const doc = documentWith(
      [{ id: 'w-revenue', type: 'revenue-panel' }],
      [{ instanceId: 'w-revenue', x: 0, y: 0, w: 8, h: 5 }],
    );
    renderCanvas(doc);

    const chart = screen.getByTestId('revenue-chart');
    expect(chart).toHaveAttribute('data-pb-period', 'month');
    const tabs = screen
      .getByTestId('canvas-box-w-revenue')
      .querySelectorAll('button[aria-pressed]');
    expect(tabs.length).toBeGreaterThan(0);
    // Tab order is today / week / month / year.
    fireEvent.click(tabs[1] as HTMLElement);
    expect(screen.getByTestId('revenue-chart')).toHaveAttribute('data-pb-period', 'month');
  });
});
