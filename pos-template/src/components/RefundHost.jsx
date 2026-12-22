import { lazy, Suspense, useEffect, useState } from 'react';
import { usePermissions } from '../contexts/PermissionsContext';
import { OPEN_REFUND } from '../lib/refund';

const RefundDialog = lazy(() => import('./RefundDialog'));

/** The return window, once for the whole POS: any screen opens it with openRefund(). */
export default function RefundHost({ config, locked = false }) {
  const { canUpdate } = usePermissions('sales');
  const [request, setRequest] = useState(null);
  useEffect(() => {
    if (!canUpdate) return undefined;
    const open = (event) => setRequest({ query: event.detail?.query || '' });
    window.addEventListener(OPEN_REFUND, open);
    return () => window.removeEventListener(OPEN_REFUND, open);
  }, [canUpdate]);
  // The till was locked: the next person starts from their own screen.
  useEffect(() => { if (locked) setRequest(null); }, [locked]);
  if (!request || !canUpdate) return null;
  return (
    <Suspense fallback={null}>
      <RefundDialog config={config} query={request.query} onClose={() => setRequest(null)} />
    </Suspense>
  );
}
