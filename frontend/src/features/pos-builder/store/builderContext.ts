import { createContext, useContext, type Dispatch } from 'react';

import type { LayoutDocument } from '../contract/layoutDocument';

import type { BuilderAction } from './actions';
import type { BuilderState } from './reducer';

/**
 * State and dispatch live in SEPARATE contexts, and neither context is created
 * in the same file as the provider component.
 *
 * Two reasons:
 *  1. A component that only dispatches (every toolbar button) should not
 *     re-render when the state changes, and vice versa.
 *  2. `react-refresh/only-export-components` requires a file that exports a
 *     component to export nothing else, otherwise HMR falls back to a full
 *     reload and the builder's dev loop degrades.
 */

export const BuilderStateContext = createContext<BuilderState | null>(null);
export const BuilderDispatchContext = createContext<Dispatch<BuilderAction> | null>(null);

/** Full state. Prefer a selector hook unless you really need everything. */
export function useBuilderState(): BuilderState {
  const state = useContext(BuilderStateContext);
  if (!state) {
    throw new Error('useBuilderState must be used inside <BuilderProvider>');
  }
  return state;
}

/** Dispatch only. Safe to use in components that never read state. */
export function useBuilderDispatch(): Dispatch<BuilderAction> {
  const dispatch = useContext(BuilderDispatchContext);
  if (!dispatch) {
    throw new Error('useBuilderDispatch must be used inside <BuilderProvider>');
  }
  return dispatch;
}

/** The authored document. */
export function useBuilderDocument(): LayoutDocument {
  return useBuilderState().history.present as LayoutDocument;
}
