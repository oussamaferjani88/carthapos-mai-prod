import { useTranslation } from 'react-i18next';

import { withCurrency } from '../../demo/money';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useDashboardData } from '../dashboardData';
import { transactionsFromData } from '../dashboardLive';
import type { RecentTransactionsProps } from '../RecentTransactions';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { useMeasuredBox } from '../useMeasuredBox';

/** Each sale as a small ticket, amount first. Whole tickets only. */
const CARD_HEIGHT = 78;
const CARD_WIDTH = 150;
const GAP = 8;
const FRAME = 34;

export function RecentTransactionsCards({ title, maxRows, showPaymentPills, currency, currencyPosition }: RecentTransactionsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const { ref, width, height } = useMeasuredBox<HTMLDivElement>();
  const columns = width > 0 ? Math.max(1, Math.floor((width + GAP) / (CARD_WIDTH + GAP))) : 3;
  const lines = Math.max(1, Math.floor((height - FRAME + GAP) / (CARD_HEIGHT + GAP)));
  const rows = transactionsFromData(data).slice(0, Math.min(Math.max(1, maxRows), height > 0 ? columns * lines : Infinity));
  return (
    <div
      ref={ref}
      aria-label={t('widgets.recentTransactions.name')}
      data-pb-variant="cards"
      style={{ ...cardStyle({ padding: 14 }), display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <span className="shrink-0" style={{ ...truncateStyle, fontWeight: 700 }}>{title.trim() || t('widgets.recentTransactions.title')}</span>
      {data && rows.length === 0 ? (
        <span data-testid="recent-transactions-empty" style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.recentTransactions.empty')}</span>
      ) : null}
      <ul className="m-0 grid list-none p-0" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoRows: CARD_HEIGHT, gap: GAP }}>
        {rows.map((row, index) => (
          <li
            key={`${row.id}-${index}`}
            className="flex min-w-0 flex-col justify-center overflow-hidden"
            style={{ gap: 2, padding: '6px 12px', border: '1px solid var(--pb-border)', borderRadius: 'var(--pb-radius)' }}
          >
            <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: 17 }}>{withCurrency(String(row.amount), currency, currencyPosition)}</strong>
            <span className="tabular-nums" style={mutedTextStyle({ ...truncateStyle, fontSize: 12 })}>
              {row.id} · {row.time}
            </span>
            {showPaymentPills ? (
              <span style={{ ...truncateStyle, fontSize: 12, fontWeight: 600, color: 'var(--pb-primary-text, var(--pb-primary))' }}>
                {t(`widgets.recentTransactions.payment.${row.payment}`)}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
