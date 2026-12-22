import { useEffect, useState } from 'react';

/** A pointer pressed on a box of the EDIT canvas: the start of a (possible) drag or resize. */
const CANVAS_BOX = '[data-pb-canvas="edit"] [data-testid^="canvas-box-"]';

/**
 * True from a pointer press on a canvas box until it is released or cancelled.
 *
 * Listened for on `window`, in the CAPTURE phase, so the flag flips in the same
 * event (and the same React batch) as the selection the press makes. Anything
 * that would move the canvas under a pointer mid-gesture — the inspector sliding
 * in, a floating toolbar appearing — waits for this to go false.
 */
export function useCanvasGesture(): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(CANVAS_BOX)) setActive(true);
    };
    const up = () => setActive(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return active;
}
