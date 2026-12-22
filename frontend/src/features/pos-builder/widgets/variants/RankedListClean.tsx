import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import type { RankedListProps } from '../RankedList';
import { formatAmount, useRankedItems } from '../rankedItems';
import { cardStyle, mutedTextStyle, truncateStyle, wholeRow, wholeRows } from '../styles';

/**
 * `ranked-list` / `clean`: the best sellers as a plain numbered list — the rank in
 * muted tabular figures, the name over its sold count, the amount right-aligned,
 * 1px separators and nothing else. Same live ranking as the classic list.
 */
export function RankedListClean({ title, maxItems, showCurrency, currency, currencyPosition }: RankedListProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const heading = title.trim() || t('widgets.rankedList.title');
  const items = useRankedItems(maxItems);
  const empty = useDashboardData() !== null && items.length === 0;

  return (
    <div
      aria-label={t('widgets.rankedList.name')}
      data-pb-variant="clean"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <span className="shrink-0" style={{ ...truncateStyle, fontWeight: 600 }}>
        {heading}
      </span>
      <ol className="m-0 flex min-h-0 flex-1 list-none flex-col p-0" style={wholeRows}>
        {empty ? (
          <li data-testid="ranked-list-empty" style={{ color: 'var(--pb-muted)', fontSize: 13, padding: '8px 0' }}>
            {t('widgets.rankedList.empty')}
          </li>
        ) : null}
        {items.map((item, index) => (
          <li
            key={item.id}
            data-testid={`ranked-clean-${item.id}`}
            className="flex min-w-0 items-center"
            style={{ ...wholeRow(40), gap: 16, borderBottom: index < items.length - 1 ? '1px solid var(--pb-border)' : 'none' }}
          >
            <span className="shrink-0 tabular-nums" style={mutedTextStyle({ width: 16, fontSize: 13 })}>
              {index + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span style={{ ...truncateStyle, fontWeight: 500 }}>{item.name}</span>
              <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>{item.sub}</span>
            </span>
            <span className="shrink-0 tabular-nums" style={{ fontWeight: 600 }}>
              {showCurrency ? formatAmount(item.value, currency, currencyPosition) : item.value}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
