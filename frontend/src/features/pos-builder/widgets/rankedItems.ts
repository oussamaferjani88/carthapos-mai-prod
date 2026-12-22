import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { fromCents, withCurrency } from '../demo/money';
import { useDashboardData } from './dashboardData';
import type { MockRankedItem } from './mockData';
import { useSampleShop } from './tradeSamples';

/**
 * The ranked rows: the data provider's best sellers (the demo's, where a sale
 * re-orders them, or the POS's from SQLite; the "sold" secondary line is the only
 * piece that needs copy, so it is translated), the mock ranking with no provider.
 * A provider with no best sellers gives no rows (the empty state), never the mock.
 * Shared with the `bars` and `clean` variants.
 */
export function useRankedItems(maxItems: number): readonly MockRankedItem[] {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const data = useDashboardData();
  return data
    ? (data.bestSellers ?? [])
        .slice(0, Math.max(1, maxItems))
        .map((row) => ({
          id: row.id,
          name: row.name,
          sub: t('widgets.rankedList.soldCount', { count: row.sold }),
          value: fromCents(row.revenueCents),
        }))
    : samples.ranked.slice(0, Math.max(1, maxItems));
}

export function formatAmount(value: string, currency: string, position: 'before' | 'after'): string {
  return withCurrency(value, currency, position);
}
