import { useEffect, useRef } from 'react';

import { deleteSelectionActions, duplicateSelectionAction } from './selectionCommands';

import type { Breakpoint } from '../../contract/breakpoints';
import type { Page, Placement } from '../../contract/layoutDocument';
import { sectionContextFor } from '../../store/sectionOps';
import { edgesFor, moveCard, resizeCard, type SectionContext } from '../../store/sections';
import type { CanvasMode } from '../../store/actions';
import { useBuilderDispatch } from '../../store/builderContext';
import {
  useActivePage,
  useActivePlacements,
  useCanvasMode,
  useCurrentBreakpoint,
  useSelectedInstanceIds,
} from '../../store/selectors';

/**
 * Canvas keyboard shortcuts.
 *
 * WHY THIS LIVES IN THE CANVAS AND NOT IN THE SHELL. The shortcut set is only
 * meaningful while the canvas has focus: nudge and delete act on the canvas
 * selection, while the page-level shortcut map already owns browser-level things
 * like save. Registering on `window` from the canvas, which is mounted for the
 * builder's whole lifetime, gives the right behaviour with no provider plumbing.
 *
 * WHY EVERY HANDLER CHECKS `isTypingTarget`. The inspector, the layers panel and
 * the rename field are text inputs inside the canvas subtree. Without the guard,
 * typing "d" in a rename box would duplicate a widget. The test is a predicate on
 * the event target rather than a "is an input focused" poll, because the event
 * already carries the answer and a poll goes stale mid-keystroke.
 *
 * WHY THE HANDLER READS A REF. `state` changes on every drag frame. Depending on it
 * would re-register the listener ~60 times a second. The ref is refreshed after
 * every render, so the handler always sees the latest state while the listener is
 * registered exactly once.
 *
 * ARROWS DO WHAT A DRAG DOES: a press takes the place of the next card on that side, and
 * Shift + arrow makes the card larger (right, down) or smaller (left, up). Both ask the
 * section engine and go through `layout/commit`, so they land as one undo step.
 */

export function useCanvasShortcuts(): void {
  const dispatch = useBuilderDispatch();
  // Every value the handler needs comes from the public selectors rather than from
  // `state.history.present`, which is typed `unknown`. That also means the shortcut
  // acts on exactly what the canvas is showing.
  const page = useActivePage();
  const placements = useActivePlacements();
  const breakpoint = useCurrentBreakpoint();
  const selectedInstanceIds = useSelectedInstanceIds();
  const mode = useCanvasMode();

  const latest = useRef<Snapshot>({
    pageId: page.pageId,
    page,
    breakpoint,
    placements,
    selectedInstanceIds,
    mode,
  });

  useEffect(() => {
    latest.current = { pageId: page.pageId, page, breakpoint, placements, selectedInstanceIds, mode };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;

      const { pageId, page, breakpoint, placements, selectedInstanceIds, mode } = latest.current;
      const accel = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      // Modifiers first, so Shift+Z cannot fall through to a single-key case.
      if (accel && key === 'z') {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? 'history/redo' : 'history/undo' });
        return;
      }
      if (accel && key === 'y') {
        event.preventDefault();
        dispatch({ type: 'history/redo' });
        return;
      }
      if (accel && key === 'd') {
        const action = duplicateSelectionAction({ pageId, breakpoint, selectedInstanceIds });
        if (!action) return;
        event.preventDefault();
        dispatch(action);
        return;
      }
      // Any other accelerator belongs to the browser or the page map.
      if (accel) return;

      const direction = nudgeDelta(event.key);
      if (direction) {
        if (selectedInstanceIds.length === 0) return;
        event.preventDefault();
        const moved = nudge(placements, selectedInstanceIds[0]!, direction, event.shiftKey, sectionContextFor(page.instances, breakpoint));
        // Nothing on that side: no undo step for a key that did nothing.
        if (moved) dispatch({ type: 'layout/commit', pageId, breakpoint, placements: moved });
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedInstanceIds.length === 0) return;
        event.preventDefault();
        // ONE gesture id for the whole keypress (see `deleteSelectionActions`).
        // Without it, deleting three widgets pushes three history entries and the
        // user has to press undo three times.
        for (const action of deleteSelectionActions({ pageId, breakpoint, selectedInstanceIds })) {
          dispatch(action);
        }
        return;
      }

      if (event.key === 'Escape') {
        // Escape unwinds one level: preview goes back to editing, otherwise the
        // selection clears. A confirm dialog is modal and consumes Escape itself,
        // so this never fires underneath one.
        if (mode === 'preview') {
          event.preventDefault();
          dispatch({ type: 'ui/setMode', mode: 'edit' });
          return;
        }
        if (selectedInstanceIds.length > 0) {
          event.preventDefault();
          dispatch({ type: 'widget/select', pageId, instanceId: null });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch]);
}

interface Snapshot {
  readonly pageId: string;
  readonly page: Pick<Page, 'instances'>;
  readonly breakpoint: Breakpoint;
  readonly placements: readonly Placement[];
  readonly selectedInstanceIds: readonly string[];
  readonly mode: CanvasMode;
}

function nudgeDelta(key: string): { x: number; y: number } | null {
  switch (key) {
    case 'ArrowLeft':
      return { x: -1, y: 0 };
    case 'ArrowRight':
      return { x: 1, y: 0 };
    case 'ArrowUp':
      return { x: 0, y: -1 };
    case 'ArrowDown':
      return { x: 0, y: 1 };
    default:
      return null;
  }
}

function nudge(
  placements: readonly Placement[],
  id: string,
  direction: { readonly x: number; readonly y: number },
  resize: boolean,
  context: SectionContext,
): Placement[] | null {
  const box = placements.find((placement) => placement.instanceId === id);
  if (!box) return null;
  const edges = edgesFor(placements, id, context);
  let next: Placement[] | null;
  if (resize) {
    const edge = { x: edges.includes('e') ? 'e' : 'w', y: edges.includes('s') ? 's' : 'n' } as const;
    if (direction.x !== 0 ? !edges.includes(edge.x) : !edges.includes(edge.y)) return null;
    next = resizeCard(
      placements,
      id,
      direction.x !== 0 ? { w: box.w + direction.x, edge: { x: edge.x } } : { h: box.h + direction.y, edge: { y: edge.y } },
      context,
    );
  } else {
    next = moveCard(
      placements,
      id,
      {
        x: direction.x === 0 ? box.x + box.w / 2 : direction.x > 0 ? box.x + box.w + 0.5 : box.x - 0.5,
        y: direction.y === 0 ? box.y + box.h / 2 : direction.y > 0 ? box.y + box.h + 0.5 : box.y - 0.5,
      },
      context,
    );
  }
  return next && next.some((placement, index) => placement !== placements[index]) ? next : null;
}

/** True for anything the user might be typing into, contenteditable included. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  // `isContentEditable` alone is not enough. A key event's target is the deepest
  // element under the pointer, so in a contenteditable region it is a SPAN or a
  // TEXT NODE, and the editing-ness lives on an ancestor. Walking up is what makes
  // Backspace inside a rich-text label edit the label instead of deleting a widget.
  return isContentEditableTree(target);
}

/**
 * True when `element` is editable, or is inside an editable region.
 *
 * A TEXT node is a legal `keydown` target and has no `isContentEditable`, so it is
 * handled through its parent. The walk stops at the document, so an editable region
 * is not searched for on every keypress of a long document.
 */
function isContentEditableTree(element: HTMLElement): boolean {
  let node: HTMLElement | null = element;
  while (node) {
    if (node.isContentEditable) return true;
    // `isContentEditable` is not implemented by jsdom, and an inherited region has to
    // be found explicitly. Only `contenteditable=""` and `contenteditable="true"`
    // mean editable: the VALUE is matched case-sensitively, unlike the attribute
    // name, so `contenteditable="false"` is an ordinary element.
    const attribute = node.getAttribute('contenteditable');
    if (attribute === '' || attribute === 'true') return true;
    node = node.parentElement;
  }
  return false;
}