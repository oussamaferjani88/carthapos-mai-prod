import type { ReactNode } from 'react';

import { CustomerBar } from './CustomerBar';
import { KitchenSendBar } from './KitchenSendBar';
import { OfferBar } from './OfferBar';
import { OrderTypeBar } from './OrderTypeBar';
import { useSales } from './salesData';
import { useShopFeatures } from './shopFeatures';
import { TableBar } from './TableBar';

/**
 * The ticket of any design, with the order's type above it in shops that take orders away,
 * its table in shops with tables (`ownTable`: the design's ticket already shows it), the customer in shops that keep theirs, the promotions in shops that make some, and « Envoyer en cuisine » under it in shops with a kitchen (`ownSend`: the design draws
 * that button itself).
 */
export function TicketArea({ children, ownSend = false, ownTable = false }: { readonly children: ReactNode; readonly ownSend?: boolean; readonly ownTable?: boolean }) {
  const sales = useSales();
  const features = useShopFeatures(sales);
  // An order that leaves the shop has no table, and a till that cannot take one shows none.
  const table = features.tables === true && !ownTable && (sales?.order?.type ?? 'dine_in') === 'dine_in' && (sales?.source !== 'live' || sales.onPickTable !== undefined);
  const send = features.sendToKitchen && !ownSend;
  if (!table && !features.takeaway && !features.customers && !features.promotions && !send) return <>{children}</>;
  return (
    <div className="flex h-full min-h-0 w-full flex-col" style={{ width: '100%', height: '100%', gap: 8 }}>
      {features.takeaway ? <OrderTypeBar /> : null}
      {/* On one row where both can be read (their own width decides): the lines need the height. */}
      {table || features.customers ? (
        <div className="flex shrink-0 flex-wrap" style={{ gap: 8 }}>
          {table ? <TableBar /> : null}
          {features.customers ? <CustomerBar loyalty={features.loyalty === true} /> : null}
        </div>
      ) : null}
      {features.promotions ? <OfferBar /> : null}
      <div className="min-h-0 flex-1">{children}</div>
      {send ? <KitchenSendBar /> : null}
    </div>
  );
}
