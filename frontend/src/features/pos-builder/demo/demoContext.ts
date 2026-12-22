/**
 * The demo's React context and its hooks.
 *
 * Kept in a plain `.ts` module (no JSX) for two reasons: the hooks can be
 * imported without pulling in the provider component, and the provider file
 * stays a component-only module so the `react-refresh/only-export-components`
 * rule is satisfied.
 */

import { createContext, useContext, type Dispatch } from 'react';
import type { DemoAction, DemoState } from './demoState';

export const DemoStateContext = createContext<DemoState | null>(null);
export const DemoDispatchContext = createContext<Dispatch<DemoAction> | null>(null);

/** The current demo state. Throws outside a {@link DemoProvider}. */
export function useDemoState(): DemoState {
  const state = useContext(DemoStateContext);
  if (state === null) {
    throw new Error('useDemoState must be used within a DemoProvider');
  }
  return state;
}

/** The demo's dispatch. Throws outside a {@link DemoProvider}. */
export function useDemoDispatch(): Dispatch<DemoAction> {
  const dispatch = useContext(DemoDispatchContext);
  if (dispatch === null) {
    throw new Error('useDemoDispatch must be used within a DemoProvider');
  }
  return dispatch;
}

/**
 * The demo state and dispatch, or `null` when there is no provider.
 *
 * A widget calls this so it can render its static sample with no demo mounted
 * (the editor canvas, the gallery, the render tests) and its live behaviour only
 * inside the preview. That is the whole contract of the preview layer: the demo
 * is additive, never a precondition.
 */
export function useDemo(): { state: DemoState; dispatch: Dispatch<DemoAction> } | null {
  const state = useContext(DemoStateContext);
  const dispatch = useContext(DemoDispatchContext);
  if (state === null || dispatch === null) return null;
  return { state, dispatch };
}
