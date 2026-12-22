import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import type { RankedListProps } from '../RankedList';
import { formatAmount, useRankedItems } from '../rankedItems';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { useMeasuredBox } from '../useMeasuredBox';

/** The best seller stands out; the others follow on one line each. */
const FIRST_HEIGHT = 74;
const ROW_HEIGHT = 32;
const FRAME = 38;

export function RankedListPodium({ title, maxItems, showCurrency, currency, currencyPosition }: RankedListProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { ref, height } = useMeasuredBox<HTMLDivElement>();
  const items = useRankedItems(maxItems);
  const empty = useDashboardData() !== null && items.length === 0;
  const money = (value: string) => (showCurrency ? formatAmount(value, currency, currencyPosition) : value);
  const [first, ...others] = items;
  const room = height > 0 ? Math.max(0, Math.floor((height - FRAME - FIRST_HEIGHT) / ROW_HEIGHT)) : Infinity;

  return (
    <div
      ref={ref}
      aria-label={t('widgets.rankedList.name')}
      data-pb-variant="podium"
      style={{ ...cardStyle({ padding: 14 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <span className="shrink-0" style={{ ...truncateStyle, fontWeight: 700 }}>{title.trim() || t('widgets.rankedList.title')}</span>
      {empty ? (
        <span data-testid="ranked-list-empty" style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.rankedList.empty')}</span>
      ) : null}
      {first ? (
        <div
          className="flex shrink-0 items-center"
          style={{ height: FIRST_HEIGHT, gap: 12, padding: '0 14px', borderRadius: 'var(--pb-radius)', background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)' }}
        >
          <strong aria-hidden style={{ fontSize: 34, lineHeight: 1, fontWeight: 800 }}>1</strong>
          <span className="flex min-w-0 flex-1 flex-col">
            <strong style={{ ...truncateStyle, fontSize: 16 }}>{first.name}</strong>
            <span style={{ ...truncateStyle, fontSize: 12 }}>{first.sub}</span>
          </span>
          <strong className="shrink-0 tabular-nums" style={{ fontSize: 16 }}>{money(first.value)}</strong>
        </div>
      ) : null}
      <ol className="m-0 flex min-h-0 flex-1 list-none flex-col p-0" style={{ overflow: 'hidden' }}>
        {others.slice(0, room).map((item, index) => (
          <li key={item.id} className="flex min-w-0 shrink-0 items-center" style={{ height: ROW_HEIGHT, gap: 10, fontSize: 14 }}>
            <span aria-hidden className="shrink-0 tabular-nums" style={mutedTextStyle({ width: 16, fontWeight: 700 })}>{index + 2}</span>
            <span className="min-w-0 flex-1" style={{ ...truncateStyle, fontWeight: 500 }}>{item.name}</span>
            <span className="shrink-0 tabular-nums" style={{ fontWeight: 600 }}>{money(item.value)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
