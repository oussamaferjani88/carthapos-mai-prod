import { useMemo, useReducer, type ReactNode } from 'react';

import type { LayoutDocument } from '../contract/layoutDocument';

import { shopFeatures, ShopFeaturesContext } from '../widgets/shopFeatures';
import { SampleImagesContext } from '../widgets/sampleImages';
import { SAMPLE_PHOTOS } from '../demo/samplePhotos';
import { TradeContext } from '../widgets/tradeSamples';
import { BuilderDispatchContext, BuilderStateContext } from './builderContext';
import { builderReducer, createInitialState, type BuilderInit } from './reducer';

/** Props for {@link BuilderProvider}. */
export interface BuilderProviderProps extends BuilderInit {
  /** The editor template of the shop's business type: its samples and its advised models. */
  readonly trade?: string | null;
  readonly children: ReactNode;
}

/**
 * Owns the single `useReducer` instance for the builder subtree.
 *
 * This component exports nothing but itself, on purpose: see the note in
 * `builderContext.ts` about `react-refresh`.
 */
export function BuilderProvider({
  children,
  document,
  enabledModules,
  breakpoint,
  currentPageId,
  trade = null,
}: BuilderProviderProps) {
  // `createInitialState` runs only on mount; React ignores the initializer on
  // re-render, which is what initial hydration wants.
  const [state, dispatch] = useReducer(
    builderReducer,
    { document, enabledModules, breakpoint, currentPageId } satisfies BuilderInit,
    createInitialState,
  );

  const features = useMemo(() => (enabledModules ? shopFeatures(enabledModules) : null), [enabledModules]);

  return (
    <BuilderDispatchContext.Provider value={dispatch}>
      <BuilderStateContext.Provider value={state}>
        <ShopFeaturesContext.Provider value={features}>
          <TradeContext.Provider value={trade}>
            <SampleImagesContext.Provider value={SAMPLE_PHOTOS}>{children}</SampleImagesContext.Provider>
          </TradeContext.Provider>
        </ShopFeaturesContext.Provider>
      </BuilderStateContext.Provider>
    </BuilderDispatchContext.Provider>
  );
}

export type { BuilderInit, LayoutDocument };
