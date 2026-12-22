import type { ReactNode } from 'react';

import { CustomerBar } from './CustomerBar';
import { KitchenSendBar } from './KitchenSendBar';
import { OrderTypeBar } from './OrderTypeBar';
import { useSales } from './salesData';
import { useShopFeatures } from './shopFeatures';

/**
 * The ticket of any design, with the order's type above it in shops that take orders away,
 * the customer in shops that keep theirs, and « Envoyer en cuisine » under it in shops with a kitchen (`ownSend`: the design draws
 * that button itself).
 */
export function TicketArea({ children, ownSend = false }: { readonly children: ReactNode; readonly ownSend?: boolean }) {
  const features = useShopFeatures(useSales());
  const send = features.sendToKitchen && !ownSend;
  if (!features.takeaway && !features.customers && !send) return <>{children}</>;
  return (
    <div className="flex h-full min-h-0 w-full flex-col" style={{ width: '100%', height: '100%', gap: 8 }}>
      {features.takeaway ? <OrderTypeBar /> : null}
      {features.customers ? <CustomerBar loyalty={features.loyalty === true} /> : null}
      <div className="min-h-0 flex-1">{children}</div>
      {send ? <KitchenSendBar /> : null}
    </div>
  );
}
