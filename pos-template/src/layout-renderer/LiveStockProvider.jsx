/**
 * The POS's Stock provider (SHIP_PLAN.md §10, M6): publishes the vendored widgets'
 * `StockView` (frontend .../widgets/stockData.ts) from the generated POS's own data.
 *
 * - READ: `pos:stock-list` (Lecture on inventory): every product with its live quantity,
 *   threshold, price and cost. Search and sort happen in the widget, over this list.
 * - WRITE: `pos:stock-adjust`, `pos:stock-restock`, `pos:stock-set-threshold` (Écriture
 *   on inventory): only a product id and a number cross over; the main process moves
 *   the stock with the template's own logic under the session user's name and returns
 *   the product, which replaces its row. A refusal is a translated, non-blocking notice.
 * - The page's inventory KPI tiles (« Total produits ») read the same list: a Dashboard
 *   snapshot with only `inventory` filled, so the page needs no Dashboard permission.
 *
 * `canWrite` is the session's inventory Écriture as the renderer knows it (the main
 * process decides anyway); without it the cards show no controls.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Toaster, toast } from 'sonner';

import { DashboardDataContext, POS_BUILDER_NAMESPACE, StockContext, i18n } from '../vendor/pos-ui';
import { tr } from '@/lib/i18n';
import { roundQuantity } from '../lib/units';

const t = (key, options) => i18n.t(key, { ns: POS_BUILDER_NAMESPACE, ...options });

/** A main-process refusal code -> its translation. */
const REFUSAL_KEYS = {
  'below-zero': 'widgets.stock.notices.belowZero',
  'invalid-quantity': 'demo.noticeInvalidQuantity',
  'no-threshold': 'widgets.stock.notices.noThreshold',
  'unknown-product': 'widgets.stock.notices.unknownProduct',
};

function noticeForError(error) {
  const message = String(error?.message || error);
  if (message.includes(tr('Non authentifié'))) return t('widgets.sales.notices.notSignedIn');
  if (message.includes(tr('Accès refusé'))) return t('widgets.stock.notices.notAuthorised');
  return t('widgets.stock.notices.failed', { reason: message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
}

/** The inventory summary of the live list (only managed products count as in or out of stock). */
export function inventorySnapshot(products) {
  if (!products) return null;
  const managed = products.filter((product) => product.manageStock !== false);
  return {
    totalProducts: products.length,
    valueCents: managed.reduce((sum, product) => sum + Math.round(product.stock * (product.priceCents || product.costCents || 0)), 0),
    lowStock: managed.filter((product) => product.stock > 0 && product.stock <= product.threshold).length,
    outOfStock: managed.filter((product) => product.stock <= 0).length,
  };
}

/** The live view; exported for tests. */
export function useLiveStock({ api, canWrite = true, actions }) {
  const [products, setProducts] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProducts(await api.posStockList());
    } catch (error) {
      setProducts([]);
      toast.error(noticeForError(error), { id: 'pos-stock-refusal' });
    }
  }, [api]);

  useEffect(() => { refresh(); }, [refresh]);

  const dispatch = useCallback(async (action) => {
    if (!canWrite) {
      toast.error(t('widgets.stock.notices.notAuthorised'), { id: 'pos-stock-refusal' });
      return;
    }
    const productId = Number(action.productId);
    const calls = {
      'stock/adjust': () => api.posStockAdjust({ productId, delta: action.delta }),
      'stock/restock': () => api.posStockRestock({ productId }),
      'product/setThreshold': () => api.posStockSetThreshold({ productId, threshold: action.threshold }),
      // A set quantity is an adjustment by the difference (the main process re-checks it).
      'stock/set': () => {
        const current = products?.find((product) => product.id === String(action.productId));
        return api.posStockAdjust({ productId, delta: roundQuantity(action.quantity - (current?.stock ?? 0)) });
      },
    };
    const call = calls[action.type];
    if (!call) return;
    setBusy(true);
    try {
      const result = await call();
      if (result?.ok && result.product) {
        setProducts((current) => (current ?? []).map((product) => (product.id === result.product.id ? result.product : product)));
      } else if (result && result.ok === false) {
        toast.error(REFUSAL_KEYS[result.code] ? t(REFUSAL_KEYS[result.code]) : t('widgets.stock.notices.failed', { reason: result.message }), { id: 'pos-stock-refusal' });
      }
    } catch (error) {
      toast.error(noticeForError(error), { id: 'pos-stock-refusal' });
    } finally {
      setBusy(false);
    }
  }, [api, canWrite, products]);

  const view = useMemo(() => ({
    source: 'live',
    rows: (products ?? []).map((product) => ({
      id: product.id,
      name: product.name,
      category: product.category === 'Ingrédients' ? tr('Ingrédients') : product.category, // the till's own family (production/recipes.cjs)
      stock: product.stock,
      threshold: product.threshold,
      ...(product.unit ? { unit: product.unit } : {}),
      priceCents: product.priceCents,
      costCents: product.costCents ?? undefined,
    })),
    busy,
    canWrite,
    dispatch,
    actions,
  }), [products, busy, canWrite, dispatch, actions]);

  return { view, products };
}

export default function LiveStockProvider({ api, canWrite, actions, children }) {
  const { view, products } = useLiveStock({ api, canWrite, actions });
  const dashboard = useMemo(() => {
    const inventory = inventorySnapshot(products);
    return {
    source: 'live',
    // « Stock faible » reads the KPI row's lowStock: the same list's count.
    kpis: inventory ? { lowStock: inventory.lowStock } : null,
    inventory,
    register: null,
    revenueSeries: null,
    intraday: null,
    bestSellers: null,
    recentTransactions: null,
    };
  }, [products]);
  return (
    <StockContext.Provider value={view}>
      <DashboardDataContext.Provider value={dashboard}>
        <Toaster position="top-center" richColors closeButton />
        {children}
      </DashboardDataContext.Provider>
    </StockContext.Provider>
  );
}
