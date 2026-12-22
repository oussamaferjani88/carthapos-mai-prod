import '@/i18n/config';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useReducer, type ReactNode } from 'react';

import { createEmptyDocument } from '../../contract/emptyDocument';
import type { LayoutDocument } from '../../contract/layoutDocument';
import {
  BuilderDispatchContext,
  BuilderStateContext,
} from '../../store/builderContext';
import type { BuilderAction } from '../../store/actions';
import { builderReducer, createInitialState, currentDocument, type BuilderState } from '../../store/reducer';
import { resetPaletteDrag } from './paletteDragBus';
import { EditableCanvas } from './EditableCanvas';
import { isTypingTarget, useCanvasShortcuts } from './useCanvasShortcuts';

/**
 * Shortcuts are registered on `window` and read the store through the canvas, so
 * they can only be exercised by mounting a canvas. The provider here runs the REAL
 * reducer and records the REAL actions; nothing is stubbed.
 */
function Shortcuts({
  document: doc,
  selectedInstanceIds,
  actions,
}: {
  readonly document: LayoutDocument;
  readonly selectedInstanceIds?: readonly string[];
  readonly actions: BuilderAction[];
}) {
  const [state, dispatch] = useReducer(builderReducer, { document: doc }, createInitialState);
  const seeded: BuilderState =
    selectedInstanceIds === undefined
      ? state
      : {
          ...state,
          ui: { ...state.ui, selectedInstanceIds, selectedInstanceId: selectedInstanceIds.at(-1) ?? null },
        };
  (HarnessState as { current: BuilderState | null }).current = seeded;

  const send = (action: BuilderAction) => {
    actions.push(action);
    dispatch(action);
  };

  return (
    <BuilderStateContext.Provider value={seeded}>
      <BuilderDispatchContext.Provider value={send}>
        <WithShortcuts />
      </BuilderDispatchContext.Provider>
    </BuilderStateContext.Provider>
  );
}

/** The hook has to sit UNDER the providers, since it reads the dispatch context. */
function WithShortcuts(): ReactNode {
  useCanvasShortcuts();
  return <EditableCanvas />;
}

const HarnessState: { current: BuilderState | null } = { current: null };

function docWith(
  entries: ReadonlyArray<{ readonly instanceId: string; readonly x: number; readonly y?: number; readonly w?: number; readonly h?: number }>,
): LayoutDocument {
  const base = createEmptyDocument();
  const page = base.pages[0]!;
  return {
    ...base,
    pages: [
      {
        ...page,
        instances: entries.map((entry) => ({
          instanceId: entry.instanceId,
          type: 'spacer' as const,
          props: {},
        })),
        placements: {
          desktop: entries.map((entry) => ({
            instanceId: entry.instanceId,
            x: entry.x,
            y: entry.y ?? 0,
            w: entry.w ?? 3,
            h: entry.h ?? 2,
          })),
          tablet: [],
          mobile: [],
        },
      },
    ],
  };
}

function mount(
  doc: LayoutDocument,
  selectedInstanceIds?: readonly string[],
): BuilderAction[] {
  const actions: BuilderAction[] = [];
  render(<Shortcuts document={doc} selectedInstanceIds={selectedInstanceIds} actions={actions} />);
  return actions;
}

const desktop = () => currentDocument(HarnessState.current!).pages[0]!.placements.desktop;

const press = (key: string, init: Partial<KeyboardEventInit> = {}) => {
  act(() => {
    fireEvent.keyDown(window, { key, ...init });
  });
};

afterEach(() => {
  cleanup();
  resetPaletteDrag();
  vi.restoreAllMocks();
});

describe('useCanvasShortcuts — arrows', () => {
  const ROW = docWith([
    { instanceId: 'a', x: 0, w: 6, h: 10 },
    { instanceId: 'b', x: 6, w: 6, h: 10 },
  ]);
  const xs = () => Object.fromEntries(desktop().map((box) => [box.instanceId, [box.x, box.w]]));

  it('an arrow takes the place of the next card on that side, as one layout/commit', () => {
    const actions = mount(ROW, ['a']);
    press('ArrowRight');
    expect(xs()).toEqual({ a: [6, 6], b: [0, 6] });
    expect(actions.map((action) => action.type)).toEqual(['layout/commit']);
  });

  it('Shift + arrow makes the card wider or narrower', () => {
    mount(ROW, ['a']);
    press('ArrowRight', { shiftKey: true });
    expect(xs()).toEqual({ a: [0, 7], b: [7, 5] });
  });

  it('spends no undo step when there is nothing on that side', () => {
    const actions = mount(ROW, ['a']);
    press('ArrowLeft');
    expect(actions).toHaveLength(0);
  });

  it('does nothing with no selection', () => {
    const actions = mount(ROW);
    press('ArrowRight');
    expect(actions).toHaveLength(0);
  });
});

describe('useCanvasShortcuts — delete', () => {
  it('removes every selected widget in ONE undo step', () => {
    const actions = mount(
      docWith([
        { instanceId: 'w1', x: 0 },
        { instanceId: 'w2', x: 4 },
      ]),
      ['w1', 'w2'],
    );
    press('Delete');
    const removals = actions.filter((a) => a.type === 'widget/remove');
    expect(removals).toHaveLength(2);
    // ONE shared gesture id, which is what makes the pair a single undo step.
    const ids = new Set(removals.map((a) => (a as { gestureId?: string }).gestureId));
    expect([...ids]).toHaveLength(1);
    expect([...ids][0]).toBeDefined();
  });

  it('also accepts Backspace', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 0 }]), ['w1']);
    press('Backspace');
    expect(actions.some((a) => a.type === 'widget/remove')).toBe(true);
  });

  it('does nothing with no selection', () => {
    const actions = mount(docWith([]), []);
    press('Delete');
    expect(actions.some((a) => a.type === 'widget/remove')).toBe(false);
  });
});

describe('useCanvasShortcuts — accelerators', () => {
  it('undoes with Ctrl+Z and redoes with Ctrl+Shift+Z', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 5 }]), ['w1']);
    press('z', { ctrlKey: true });
    expect(actions.some((a) => a.type === 'history/undo')).toBe(true);
    press('z', { ctrlKey: true, shiftKey: true });
    expect(actions.some((a) => a.type === 'history/redo')).toBe(true);
  });

  it('also accepts Ctrl+Y for redo, the Windows habit', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 5 }]), ['w1']);
    press('y', { ctrlKey: true });
    expect(actions.some((a) => a.type === 'history/redo')).toBe(true);
  });

  it('does not let a bare z fall through to a single-key case', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 5 }]), ['w1']);
    press('z');
    press('y');
    expect(actions).toHaveLength(0);
  });

  it('leaves other accelerators to the browser', () => {
    // Ctrl+W closes a tab. A builder that preventDefaults it is a builder the user
    // cannot get out of.
    const event = new KeyboardEvent('keydown', {
      key: 'w',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    mount(docWith([{ instanceId: 'w1', x: 5 }]), ['w1']);
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
  });

  it('duplicates the selection with Ctrl+D and gives the copy a new id', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 0 }]), ['w1']);
    press('d', { ctrlKey: true });
    const duplicate = actions.find((a) => a.type === 'widget/duplicate');
    expect(duplicate).toBeDefined();
    expect(duplicate).toMatchObject({ instanceId: 'w1' });
    expect((duplicate as { newInstanceId: string }).newInstanceId).not.toBe('w1');
  });

  it('does not duplicate anything with an empty selection', () => {
    const actions = mount(docWith([]), []);
    press('d', { ctrlKey: true });
    expect(actions.some((a) => a.type === 'widget/duplicate')).toBe(false);
  });
});

describe('useCanvasShortcuts — escape', () => {
  it('clears the selection', () => {
    const actions = mount(docWith([{ instanceId: 'w1', x: 0 }]), ['w1']);
    press('Escape');
    expect(actions.some((a) => a.type === 'widget/select' && a.instanceId === null)).toBe(true);
  });

  it('leaves the selection alone when there is nothing selected', () => {
    const actions = mount(docWith([]), []);
    press('Escape');
    expect(actions).toHaveLength(0);
  });
});

describe('useCanvasShortcuts — typing guard', () => {
  it('recognises inputs, textareas and selects as typing targets', () => {
    for (const element of [
      document.createElement('input'),
      document.createElement('textarea'),
      document.createElement('select'),
    ]) {
      expect(isTypingTarget(element)).toBe(true);
    }
  });

  it('recognises a contenteditable element, by attribute and by inherited editing', () => {
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    // THE REASON THE CHECK IS A PREDICATE RATHER THAN A POLL. `isContentEditable`
    // is inherited in a real browser, so a click lands on a SPAN or a TEXT NODE
    // inside the editable region, not on the element carrying the attribute.
    const inner = document.createElement('span');
    editable.append(inner);
    expect(isTypingTarget(editable)).toBe(true);
    expect(isTypingTarget(inner)).toBe(true);
  });

  it('does not mistake an element merely named contentEditable for an editable one', () => {
    // Attribute NAMES are matched case-insensitively in HTML, but the VALUE is not:
    // `contenteditable="false"` is a normal, non-editable element.
    const notEditable = document.createElement('div');
    notEditable.setAttribute('contenteditable', 'false');
    expect(isTypingTarget(notEditable)).toBe(false);
  });

  it('does not treat a button or a div as a typing target', () => {
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    expect(isTypingTarget(document.createElement('div'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(window as unknown as EventTarget)).toBe(false);
  });

  it('leaves keys alone while the user types in an input', () => {
    // THE BUG THIS PREVENTS. Typing "d" in the rename field, or Backspace to edit a
    // token value, would otherwise duplicate or delete a widget.
    const actions = mount(docWith([{ instanceId: 'w1', x: 0 }]), ['w1']);
    const input = document.createElement('input');
    document.body.append(input);

    act(() => {
      fireEvent.keyDown(input, { key: 'd', ctrlKey: true });
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'Delete' });
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'ArrowRight' });
    });

    expect(actions.some((a) => a.type === 'widget/duplicate')).toBe(false);
    expect(actions.some((a) => a.type === 'widget/remove')).toBe(false);
    expect(actions.some((a) => a.type === 'layout/commit')).toBe(false);
    input.remove();
  });

  it('leaves an already-handled key alone', () => {
    // A panel that already claimed the key must not see it handled twice.
    const actions = mount(docWith([{ instanceId: 'w1', x: 5 }]), ['w1']);
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    event.preventDefault();
    act(() => {
      window.dispatchEvent(event);
    });
    expect(actions.some((a) => a.type === 'layout/commit')).toBe(false);
  });
});