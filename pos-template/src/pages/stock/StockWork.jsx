import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { isModuleSetEnabled } from '../../config/moduleRoutes';
import Deliveries from './Deliveries';
import StockCount from './StockCount';

/**
 * The two jobs behind the Stock page, at its own address: « Réceptions » (shops with the
 * suppliers module) and « Compter le stock » (every shop). `{ view }` in the navigation
 * state says which one is open, so the menu's « Stock » always comes back to the stock.
 * @returns {{ page: import('react').ReactNode, actions: { count: () => void, receive?: () => void } }}
 *   `page`: null on the stock itself.
 */
export function useStockWork(enabledModules) {
  const { state, key } = useLocation();
  const navigate = useNavigate();
  const suppliers = isModuleSetEnabled(['suppliers'], enabledModules);
  const open = useCallback((view) => navigate('/inventory', { state: { view } }), [navigate]);
  const back = useCallback(() => navigate('/inventory'), [navigate]);
  const actions = useMemo(() => ({ count: () => open('count'), ...(suppliers ? { receive: () => open('deliveries') } : {}) }), [open, suppliers]);
  const page = state?.view === 'count' ? <StockCount onBack={back} />
    : state?.view === 'deliveries' && suppliers ? <Deliveries key={key} supplierId={state.supplierId} startNew={Boolean(state.startNew)} onBack={back} />
      : null;
  return { page, actions };
}
