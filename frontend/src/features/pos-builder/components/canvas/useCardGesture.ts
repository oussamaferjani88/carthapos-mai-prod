import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import type { Placement } from '../../contract/layoutDocument';
import { moveCard, resizeCard, type SectionContext } from '../../store/sections';

import {
  cellAt,
  DRAG_THRESHOLD,
  nearestScrollableAncestor,
  scrollNearEdge,
  snapWidth,
  translate,
} from './cardGesture';
import { pixelBoxFor, type CanvasMetrics, type PixelBox } from './gridGeometry';

export interface Gesture {
  readonly kind: 'move' | 'resize' | 'add';
  readonly id: string;
  /** Every card's box if it were released now. */
  readonly placements: readonly Placement[];
  /** The card cannot go where it is held: it returns to its place. */
  readonly refused: boolean;
}

/** The canvas as the gesture sees it right now; read on every pointer event. */
export interface CanvasView {
  readonly placements: readonly Placement[];
  readonly context: SectionContext;
  readonly metrics: CanvasMetrics;
  readonly width: number;
  /** A screen point in the plane's logical pixels. */
  readonly pointerAt: (clientX: number, clientY: number) => { readonly left: number; readonly top: number };
}

interface Start {
  readonly placements: readonly Placement[];
  readonly placement: Placement;
  readonly origin: PixelBox;
  readonly grab: { readonly left: number; readonly top: number };
}

/** Inside a card, these keep their own pointer behaviour. */
const DRAG_CANCEL = '.pb-no-drag, input, textarea, select';

/**
 * Moving and resizing one card with a pointer (mouse, pen or finger).
 *
 * The card in hand follows the pointer through its own DOM style, without a React render
 * per pixel; `gesture` only changes when the section engine's answer does. The answer is
 * always computed from the layout the gesture started with, so nothing flickers, and the
 * one shown at release is the one handed to `onCommit`. Escape puts everything back.
 */
export function useCardGesture(view: CanvasView, onCommit: (placements: Placement[]) => void) {
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const live = useRef({ view, onCommit });
  live.current = { view, onCommit };
  const finish = useRef<((commit: boolean) => void) | null>(null);
  useEffect(() => () => finish.current?.(false), []);

  const follow = useCallback(
    (
      event: ReactPointerEvent,
      id: string,
      kind: 'move' | 'resize',
      answerFor: (pointer: PointerEvent, start: Start) => Placement[] | null,
    ) => {
      finish.current?.(false);
      const card = (event.target as HTMLElement).closest<HTMLElement>('[data-pb-placement]');
      const { placements: before, metrics, width, pointerAt } = live.current.view;
      const placement = before.find((entry) => entry.instanceId === id);
      if (!card || !placement) return;

      const origin = pixelBoxFor(placement, metrics, width);
      const pressed = pointerAt(event.clientX, event.clientY);
      const start: Start = {
        placements: before,
        placement,
        origin,
        grab: { left: pressed.left - origin.left, top: pressed.top - origin.top },
      };
      const { pointerId, clientX: pressX, clientY: pressY } = event;
      const scroller = nearestScrollableAncestor(card);
      let last: PointerEvent | null = null;
      let active = false;
      let frameId = 0;
      let shown: readonly Placement[] = before;

      const draw = () => {
        if (!last) return;
        if (kind === 'move') {
          const at = live.current.view.pointerAt(last.clientX, last.clientY);
          card.style.transform = translate(at.left - start.grab.left, at.top - start.grab.top);
        }
        const answer = answerFor(last, start);
        const next = answer ?? before;
        if (!samePlaces(next, shown)) shown = next;
        setGesture((current) =>
          current && current.placements === shown && current.refused === (answer === null)
            ? current
            : { kind, id, placements: shown, refused: answer === null },
        );
      };
      const autoScroll = () => {
        if (last && scrollNearEdge(scroller, last.clientY)) draw();
        frameId = requestAnimationFrame(autoScroll);
      };
      const onMove = (pointer: PointerEvent) => {
        if (pointer.pointerId !== pointerId) return;
        last = pointer;
        if (!active) {
          if (Math.hypot(pointer.clientX - pressX, pointer.clientY - pressY) < DRAG_THRESHOLD) return;
          active = true;
          card.setAttribute('data-pb-held', kind);
          if (kind === 'move') frameId = requestAnimationFrame(autoScroll);
        }
        pointer.preventDefault();
        draw();
      };
      const onUp = (pointer: PointerEvent) => {
        if (pointer.pointerId !== pointerId) return;
        if (active) {
          // A drag that ends over a button must not press it.
          window.addEventListener('click', swallow, true);
          window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
        }
        end(true);
      };
      const onCancel = () => end(false);
      const onKey = (key: KeyboardEvent) => {
        if (key.key !== 'Escape' || !active) return;
        key.preventDefault();
        key.stopPropagation();
        end(false);
      };
      const end = (commit: boolean) => {
        finish.current = null;
        cancelAnimationFrame(frameId);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey, true);
        if (!active) return;
        const final = commit ? shown : before;
        const target = final.find((entry) => entry.instanceId === id);
        // From the hand to its place, with the same slide as the other cards.
        card.removeAttribute('data-pb-held');
        if (target) {
          const place = pixelBoxFor(target, live.current.view.metrics, live.current.view.width);
          card.style.transform = translate(place.left, place.top);
        }
        setGesture(null);
        if (!samePlaces(final, before)) live.current.onCommit([...final]);
      };
      finish.current = end;
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey, true);
    },
    [],
  );

  const startMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>, id: string) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest(DRAG_CANCEL)) return;
      if (live.current.view.placements.find((entry) => entry.instanceId === id)?.locked === true) return;
      follow(event, id, 'move', (pointer, start) => {
        const { view: now } = live.current;
        return moveCard(start.placements, id, cellAt(now.pointerAt(pointer.clientX, pointer.clientY), now), now.context);
      });
    },
    [follow],
  );

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLElement>, id: string, handle: string) => {
      event.stopPropagation();
      if (event.button !== 0) return;
      event.preventDefault();
      const x = handle.includes('e') ? 'e' : handle.includes('w') ? 'w' : undefined;
      const y = handle.includes('s') ? 's' : handle.includes('n') ? 'n' : undefined;
      follow(event, id, 'resize', (pointer, { placements, placement }) => {
        const { view: now } = live.current;
        const cell = cellAt(now.pointerAt(pointer.clientX, pointer.clientY), now);
        const wide = x === 'e' ? cell.x - placement.x : placement.x + placement.w - cell.x;
        const tall = y === 's' ? cell.y - placement.y : placement.y + placement.h - cell.y;
        const { context } = now;
        return resizeCard(
          placements,
          id,
          {
            ...(x ? { w: snapWidth(context.typeOf(id), wide, context.columns, placement.w) } : {}),
            ...(y ? { h: Math.max(1, Math.round(tall)) } : {}),
            edge: { x, y },
          },
          context,
        );
      });
    },
    [follow],
  );

  return { gesture, setGesture, startMove, startResize };
}

function swallow(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

export function samePlaces(a: readonly Placement[], b: readonly Placement[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((left, index) => {
    const right = b[index]!;
    return (
      left.instanceId === right.instanceId &&
      left.x === right.x &&
      left.y === right.y &&
      left.w === right.w &&
      left.h === right.h
    );
  });
}
