import { createContext, useContext } from 'react';

import type { SalesCapabilities, SalesView } from './salesData';

/**
 * What the till being designed will really be able to do, from the modules chosen for the
 * shop. The editor provides it so that its picture (and « Essayer la caisse ») never shows a
 * button the till will not have. The till itself provides none: its own sales view says it.
 */
export const ShopFeaturesContext = createContext<SalesCapabilities | null>(null);

const EVERYTHING: SalesCapabilities = { splitBill: true, sendToKitchen: true, tables: true };

/** The till does not take several payments for one ticket yet. */
export function shopFeatures(enabledModules: readonly string[]): SalesCapabilities {
  return { splitBill: false, sendToKitchen: enabledModules.includes('kitchen'), tables: enabledModules.includes('tables'), takeaway: enabledModules.includes('takeaway'), suppliers: enabledModules.includes('suppliers'),
    customers: enabledModules.includes('customer-management'), loyalty: enabledModules.includes('customer-management') && enabledModules.includes('loyalty'), promotions: enabledModules.includes('promotions'), batches: enabledModules.includes('serial-batch') };
}

export function useShopFeatures(sales: SalesView | null): SalesCapabilities {
  const shop = useContext(ShopFeaturesContext);
  return shop ?? sales?.capabilities ?? EVERYTHING;
}
