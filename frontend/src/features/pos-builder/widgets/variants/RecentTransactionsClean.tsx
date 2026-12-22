import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { transactionsFromData } from '../dashboardLive';
import type { MockPaymentMethod, MockTransaction } from '../mockData';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { useMeasuredBox } from '../useMeasuredBox';
import type { RecentTransactionsProps } from '../RecentTransactions';
import { withCurrency } from '../../demo/money';

const ROW_HEIGHT = 36;
const HEADER_HEIGHT = 56;

const PAYMENT_DOT: Readonly<Record<MockPaymentMethod, string>> = {
  card: 'var(--pb-primary)',
  cash: 'var(--pb-success)',
  other: 'var(--pb-muted)',
};
const PAYMENT_KEYS: Readonly<Record<MockPaymentMethod, string>> = {
  card: 'widgets.recentTransactions.payment.card',
  cash: 'widgets.recentTransactions.payment.cash',
  other: 'widgets.recentTransactions.payment.other',
};

/**
 * `recent-transactions` / `clean`: the same live sales, as a quiet list — no
 * zebra, no column header, 1px separators, the payment as a coloured dot with its
 * name, time and items muted, the amount right-aligned in tabular figures.
 */
export function RecentTransactionsClean({ title, subtitle, maxRows, currency, currencyPosition }: RecentTransactionsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const { ref, height } = useMeasuredBox<HTMLDivElement>();
  const heading = title.trim() || t('widgets.recentTransactions.title');
  const sub = subtitle.trim() || t('widgets.recentTransactions.subtitle');
  const source: readonly MockTransaction[] = transactionsFromData(data);
  const fit = height > 0 ? Math.max(1, Math.floor((height - HEADER_HEIGHT) / ROW_HEIGHT)) : Infinity;
  const rows = source.slice(0, Math.min(Math.max(1, maxRows), fit));
  const money = (value: string) => (withCurrency(String(value), currency, currencyPosition));

  return (
    <div
      ref={ref}
      aria-label={t('widgets.recentTransactions.name')}
      data-pb-variant="clean"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="flex shrink-0 flex-col">
        <span style={{ ...truncateStyle, fontWeight: 600 }}>{heading}</span>
        <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>{sub}</span>
      </div>
      <ul className="m-0 flex min-h-0 flex-1 list-none flex-col p-0" style={{ overflow: 'hidden' }}>
        {data && rows.length === 0 ? (
          <li data-testid="recent-transactions-empty" style={mutedTextStyle({ fontSize: 13, padding: '8px 0' })}>
            {t('widgets.recentTransactions.empty')}
          </li>
        ) : null}
        {rows.map((row, index) => (
          <li
            key={`${row.id}-${index}`}
            data-testid={`transaction-clean-${row.id}`}
            className="flex min-w-0 items-center"
            style={{ height: ROW_HEIGHT, flexShrink: 0, gap: 16, borderBottom: index < rows.length - 1 ? '1px solid var(--pb-border)' : 'none' }}
          >
            <span className="shrink-0 tabular-nums" style={{ width: 40, fontWeight: 600, fontSize: 13 }}>
              {row.id}
            </span>
            <span className="shrink-0 tabular-nums" style={mutedTextStyle({ width: 44, fontSize: 13 })}>
              {row.time}
            </span>
            <span className="min-w-0 flex-1" style={mutedTextStyle({ ...truncateStyle, fontSize: 13 })}>
              {t('widgets.variants.itemCount', { count: row.items })}
            </span>
            <span className="inline-flex shrink-0 items-center" style={{ gap: 6, fontSize: 13 }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: PAYMENT_DOT[row.payment] }} />
              {t(PAYMENT_KEYS[row.payment])}
            </span>
            <span className="shrink-0 tabular-nums" style={{ minWidth: 72, textAlign: 'right', fontWeight: 600, fontSize: 13 }}>
              {money(row.amount)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
