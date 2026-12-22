import { useCallback, useRef } from 'react';

/**
 * Mints gesture ids for canvas edits.
 *
 * WHY IDS AT ALL. The reducer collapses two commits that share a `gestureId` into
 * one history entry (see `history.ts`). The canvas mints one id per gesture, so a
 * gesture can never leave two undo steps.
 *
 * WHY A REF AND NOT `useState`. A render must never depend on minting an id;
 * ids are a property of the interaction, not of the rendered output. A ref also
 * guarantees uniqueness across the component's whole lifetime without a module
 * level counter that would make tests order-dependent.
 *
 * The counter is seeded from `crypto.randomUUID()` when available so ids from two
 * canvases in one document (a split view, or a test with two providers) cannot
 * collide in the shared history.
 */
export function useGestureIds(): () => string {
  const counter = useRef(0);
  const prefix = useRef<string>(seed());

  return useCallback(() => {
    counter.current += 1;
    return `${prefix.current}-${counter.current}`;
  }, []);
}

function seed(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Environments without WebCrypto still need distinct ids; the random component
  // only has to be distinct within the document.
  return Math.random().toString(36).slice(2, 10);
}