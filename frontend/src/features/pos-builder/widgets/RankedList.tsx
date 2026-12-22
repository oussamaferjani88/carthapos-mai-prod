import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDashboardData } from './dashboardData';
import type { MockRankedItem } from './mockData';
import { formatAmount, useRankedItems } from './rankedItems';
import { cardStyle, mutedTextStyle, truncateStyle, wholeRow, wholeRows } from './styles';

/**
 * `ranked-list` — best-sellers, ranked.
 *
 * A 28px rank medallion, the item and its sold count, and the amount on the
 * right. The amount carries the brand currency, taken from the same
 * `tokens.locale` the rest of the POS reads, so changing the currency in the
 * Brand panel changes this widget too.
 *
 * ROWS SHARE THE CARD'S HEIGHT AND THE LIST NEVER SCROLLS. Each row is
 * `flex: 1 1 0` with `min-height: 0`, so a tall box gives every row room and a
 * short box shrinks them together instead of scrolling or clipping a single row
 * half-way. The row count is still bounded by `maxItems`, because beyond the
 * mock dataset the widget would be inventing figures.
 */
export interface RankedListProps {
  readonly title: string;
  readonly maxItems: number;
  readonly showCurrency: boolean;
  /** Brand currency code, e.g. `EUR`. */
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}


export function RankedList({
  title,
  maxItems,
  showCurrency,
  currency,
  currencyPosition,
}: RankedListProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const heading = title.trim() || t('widgets.rankedList.title');
  const items = useRankedItems(maxItems);
  // A data provider with no best sellers: the empty line, never the reference rows.
  const empty = useDashboardData() !== null && items.length === 0;

  return (
    <div
      aria-label={t('widgets.rankedList.name')}
      style={{
        ...cardStyle(),
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: 'calc(var(--pb-gap) / 2)',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <span
        className="truncate shrink-0"
        style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.95)' }}
      >
        {heading}
      </span>

      <ol
        className="m-0 flex min-h-0 flex-1 list-none flex-col overflow-hidden p-0"
        style={{ ...wholeRows, margin: 0, padding: 0, gap: 'calc(var(--pb-gap) / 2)' }}
      >
        {empty ? (
          <li data-testid="ranked-list-empty" style={{ color: 'var(--pb-muted)', fontSize: 13, padding: '8px 0' }}>
            {t('widgets.rankedList.empty')}
          </li>
        ) : null}
        {items.map((item, index) => (
          <RankedRow
            key={item.id}
            item={item}
            rank={index + 1}
            amount={showCurrency ? formatAmount(item.value, currency, currencyPosition) : item.value}
          />
        ))}
      </ol>
    </div>
  );
}

function RankedRow({
  item,
  rank,
  amount,
}: {
  readonly item: MockRankedItem;
  readonly rank: number;
  readonly amount: string;
}) {
  return (
    <li
      className="flex min-w-0 items-center"
      style={{
        ...wholeRow(44),
        overflow: 'hidden',
        gap: 'calc(var(--pb-gap) / 2)',
        padding: 'calc(var(--pb-pad) / 3) calc(var(--pb-pad) / 2)',
        borderRadius: 8,
        background: 'color-mix(in srgb, var(--pb-muted) 8%, transparent)',
      }}
    >
      <span
        aria-hidden
        className="inline-flex shrink-0 items-center justify-center"
        style={{
          width: 28,
          height: 28,
          borderRadius: 999,
          background: 'var(--pb-primary)',
          color: 'var(--pb-on-primary, #FFFFFF)',
          fontWeight: 700,
          fontSize: 'calc(var(--pb-font-size) * 0.75)',
        }}
      >
        {rank}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate" style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.9)' }}>
          {item.name}
        </span>
        <span
          className="truncate"
          style={mutedTextStyle({ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.7)' })}
        >
          {item.sub}
        </span>
      </span>
      <span
        className="ml-auto shrink-0 truncate tabular-nums"
        style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.85)' }}
      >
        {amount}
      </span>
    </li>
  );
}
