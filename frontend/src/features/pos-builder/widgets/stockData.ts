import { createContext, useContext, useMemo, type Dispatch } from 'react';

import { useDemo } from '../demo/demoContext';
import { selectProducts, type DemoAction, type DemoState } from '../demo/demoState';
import type { MockStockRow } from './mockData';

/**
 * The data-provider interface of the Stock widgets (`stock-table`, `product-cards`),
 * the `salesData.ts` pattern:
 *  - the editor: with a `DemoProvider` mounted and no Stock provider, `stock-table`
 *    reads the demo's products and acts through the demo reducer (Preview unchanged);
 *    `product-cards` stays the static sample it always was (it reads `useLiveStock()`,
 *    which ignores the demo);
 *  - the generated POS: its layout renderer publishes the products with their live
 *    quantities from SQLite, and the actions go to checked IPC (inventory Écriture).
 *
 * The actions keep the demo's vocabulary.
 */
export type StockAction = Extract<DemoAction, { readonly type: 'stock/adjust' | 'stock/set' | 'stock/restock' | 'product/setThreshold' }>;

export interface StockView {
  readonly source: 'demo' | 'live';
  /** One row per product: quantity, low-stock threshold, price and cost in cents. */
  readonly rows: readonly MockStockRow[];
  /** A change is being recorded: the controls wait. */
  readonly busy: boolean;
  /** The session may change stock (Écriture on inventory); false: the controls are inert. */
  readonly canWrite: boolean;
  readonly dispatch: Dispatch<StockAction>;
  /** The till's other stock jobs (`StockActions.tsx`); no `receive` without the suppliers module, no `batches` without serial-batch. */
  readonly actions?: { readonly count: () => void; readonly receive?: () => void; readonly batches?: () => void };
}

export const StockContext = createContext<StockView | null>(null);

/** The demo's view: its products, as `stock-table` read them before. */
export function demoStockView(state: DemoState, dispatch: Dispatch<DemoAction>): StockView {
  return {
    source: 'demo',
    rows: selectProducts(state).map((product) => ({
      id: product.id,
      name: product.name,
      category: product.category,
      stock: product.stock,
      threshold: product.lowStockThreshold,
      priceCents: product.priceCents,
    })),
    busy: false,
    canWrite: true,
    dispatch,
  };
}

/** The Stock view: a mounted provider's, else the demo's, else `null` (static sample). */
export function useStock(): StockView | null {
  const live = useContext(StockContext);
  const demo = useDemo();
  const state = demo?.state ?? null;
  const dispatch = demo?.dispatch ?? null;
  const demoView = useMemo(() => (state && dispatch && !live ? demoStockView(state, dispatch) : null), [state, dispatch, live]);
  return live ?? demoView;
}

/** Only a mounted (live) provider: `product-cards` has no demo behaviour to keep. */
export function useLiveStock(): StockView | null {
  return useContext(StockContext);
}
