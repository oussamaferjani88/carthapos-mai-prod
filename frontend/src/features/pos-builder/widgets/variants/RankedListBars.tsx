import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import type { RankedListProps } from '../RankedList';
import { formatAmount, useRankedItems } from '../rankedItems';
import { cardStyle, truncateStyle, wholeRow, wholeRows } from '../styles';

/**
 * `ranked-list` / `bars`: the best sellers as horizontal proportional bars.
 *
 * Each row is the name and amount on one line, then a thin bar whose length is
 * the item's share of the leader's amount (the leader fills the track). Same
 * live ranking as the classic list, so a sale lengthens a bar and can re-order
 * the rows.
 */
export function RankedListBars({ title, maxItems, showCurrency, currency, currencyPosition }: RankedListProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const heading = title.trim() || t('widgets.rankedList.title');
  const items = useRankedItems(maxItems);
  const empty = useDashboardData() !== null && items.length === 0;
  const values = items.map((item) => Number(item.value) || 0);
  const top = Math.max(...values, 0);

  return (
    <div
      aria-label={t('widgets.rankedList.name')}
      data-pb-variant="bars"
      style={{ ...cardStyle(), display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <span className="shrink-0" style={{ ...truncateStyle, fontWeight: 700 }}>
        {heading}
      </span>
      <ol className="m-0 flex min-h-0 flex-1 list-none flex-col p-0" style={{ ...wholeRows, gap: 6 }}>
        {empty ? (
          <li data-testid="ranked-list-empty" style={{ color: 'var(--pb-muted)', fontSize: 13, padding: '8px 0' }}>
            {t('widgets.rankedList.empty')}
          </li>
        ) : null}
        {items.map((item, index) => {
          const share = top > 0 ? values[index]! / top : 0;
          const amount = showCurrency ? formatAmount(item.value, currency, currencyPosition) : item.value;
          return (
            <li
              key={item.id}
              data-testid={`ranked-bar-${item.id}`}
              className="flex min-w-0 flex-col justify-center"
              style={{ ...wholeRow(34), gap: 4 }}
            >
              <span className="flex min-w-0 items-baseline justify-between" style={{ gap: 8 }}>
                <span style={{ ...truncateStyle, fontWeight: 600 }}>{item.name}</span>
                <span className="shrink-0 tabular-nums" style={{ fontWeight: 700 }}>
                  {amount}
                </span>
              </span>
              <span
                aria-hidden
                style={{
                  position: 'relative',
                  height: 8,
                  borderRadius: 999,
                  background: 'color-mix(in srgb, var(--pb-muted) 16%, transparent)',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                <span
                  data-pb-share={share.toFixed(3)}
                  style={{
                    position: 'absolute',
                    insetBlock: 0,
                    insetInlineStart: 0,
                    width: `${Math.round(share * 1000) / 10}%`,
                    borderRadius: 999,
                    background: 'var(--pb-primary)',
                  }}
                />
              </span>
              <span className="sr-only">{item.sub}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
