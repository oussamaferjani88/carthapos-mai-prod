import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { isModuleSetEnabled } from '../../config/moduleRoutes';
import Batches from './Batches';
import Deliveries from './Deliveries';
import StockCount from './StockCount';

/**
 * The jobs behind the Stock page, at its own address: « Réceptions » (shops with the
 * suppliers module), « Lots et dates » (serial-batch) and « Compter le stock » (every shop). `{ view }` in the navigation
 * state says which one is open, so the menu's « Stock » always comes back to the stock.
 * @returns {{ page: import('react').ReactNode, actions: { count: () => void, receive?: () => void, batches?: () => void } }}
 *   `page`: null on the stock itself.
 */
export function useStockWork(enabledModules) {
  const { state, key } = useLocation();
  const navigate = useNavigate();
  const suppliers = isModuleSetEnabled(['suppliers'], enabledModules);
  const batches = isModuleSetEnabled(['serial-batch'], enabledModules);
  const open = useCallback((view) => navigate('/inventory', { state: { view } }), [navigate]);
  const back = useCallback(() => navigate('/inventory'), [navigate]);
  const actions = useMemo(() => ({ count: () => open('count'), ...(suppliers ? { receive: () => open('deliveries') } : {}), ...(batches ? { batches: () => open('batches') } : {}) }), [open, suppliers, batches]);
  const page = state?.view === 'count' ? <StockCount onBack={back} />
    : state?.view === 'batches' && batches ? <Batches onBack={back} />
    : state?.view === 'deliveries' && suppliers ? <Deliveries key={key} supplierId={state.supplierId} startNew={Boolean(state.startNew)} batches={batches} onBack={back} />
      : null;
  return { page, actions };
}
