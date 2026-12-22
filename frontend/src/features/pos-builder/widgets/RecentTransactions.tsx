import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useDashboardData } from './dashboardData';
import { transactionsFromData } from './dashboardLive';
import type { MockPaymentMethod, MockTransaction } from './mockData';
import {
  TRANSACTION_COLUMN_BREAKPOINT_PX,
  TRANSACTION_HEADER_HEIGHT_PX,
  TRANSACTION_ROW_HEIGHT_PX,
  rowsThatFit,
} from './recentTransactionsLayout';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { useMeasuredBox } from './useMeasuredBox';
import { withCurrency } from '../demo/money';

/**
 * `recent-transactions` — the last few sales as a table.
 *
 * THE TABLE FITS ITS BOX BY DROPPING WHOLE ROWS, NEVER HALF OF ONE. The container
 * below the title is measured once with `useMeasuredBox`; its height is handed to
 * `rowsThatFit`, whose integer result decides how many `<tr>`s render. So a short
 * box shows three complete rows rather than five rows with the fifth sliced by
 * `overflow: hidden`, and there is no scrollbar (a control the widget is not
 * allowed to grow). The same measurement hides the `Articles` column once the box
 * is narrower than the breakpoint, where five columns would truncate every cell.
 *
 * jsdom lays nothing out, so an unmeasured box keeps its declared values and shows
 * `maxRows` rows — the designed state, not an empty table.
 */
export interface RecentTransactionsProps {
  readonly title: string;
  readonly subtitle: string;
  readonly maxRows: number;
  readonly showPaymentPills: boolean;
  /** Brand currency code, e.g. `EUR`. */
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}

const PAYMENT_STYLE: Record<MockPaymentMethod, { readonly background: string; readonly color: string }> = {
  card: {
    background: 'color-mix(in srgb, var(--pb-primary) 14%, transparent)',
    color: 'var(--pb-primary-text, var(--pb-primary))',
  },
  cash: {
    background: 'color-mix(in srgb, var(--pb-success) 16%, transparent)',
    color: 'var(--pb-success)',
  },
  other: {
    background: 'color-mix(in srgb, var(--pb-muted) 16%, transparent)',
    color: 'var(--pb-text)',
  },
};

/** The pill label of each payment method. */
const PAYMENT_LABEL_KEYS: Readonly<Record<MockPaymentMethod, string>> = {
  card: 'widgets.recentTransactions.payment.card',
  cash: 'widgets.recentTransactions.payment.cash',
  other: 'widgets.recentTransactions.payment.other',
};

function formatAmount(value: string, currency: string, position: 'before' | 'after'): string {
  return withCurrency(String(value), currency, position);
}

export function RecentTransactions({
  title,
  subtitle,
  maxRows,
  showPaymentPills,
  currency,
  currencyPosition,
}: RecentTransactionsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const data = useDashboardData();
  const { ref, width, height, measured } = useMeasuredBox<HTMLDivElement>();
  const heading = title.trim() || t('widgets.recentTransactions.title');
  const sub = subtitle.trim() || t('widgets.recentTransactions.subtitle');
  const compact = measured && width > 0 && width < TRANSACTION_COLUMN_BREAKPOINT_PX;

  const fitted = rowsThatFit(
    height,
    TRANSACTION_ROW_HEIGHT_PX,
    TRANSACTION_HEADER_HEIGHT_PX,
    Math.max(1, maxRows),
  );
  // With a data provider (the demo, or the POS) the table lists its sales, most
  // recent first; with none, the reference rows.
  const source: readonly MockTransaction[] = transactionsFromData(data);
  const shown = Math.min(fitted, source.length);
  const rows = source.slice(0, shown);
  const cellStyle: CSSProperties = mutedTextStyle({
    fontSize: 'calc(var(--pb-font-size) * 0.72)',
    padding: '0 calc(var(--pb-pad) / 2)',
  });

  return (
    <div
      aria-label={t('widgets.recentTransactions.name')}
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
      <header className="flex min-w-0 shrink-0 items-start justify-between" style={{ gap: 'var(--pb-gap)' }}>
        <div className="flex min-w-0 flex-col">
          <span
            className="truncate"
            style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.95)' }}
          >
            {heading}
          </span>
          <span
            className="truncate"
            style={mutedTextStyle({ ...truncateStyle, fontSize: 'calc(var(--pb-font-size) * 0.7)' })}
          >
            {sub}
          </span>
        </div>
        <span
          className="shrink-0"
          style={{
            padding: '2px 8px',
            borderRadius: 999,
            background: 'color-mix(in srgb, var(--pb-muted) 14%, transparent)',
            color: 'var(--pb-muted)',
            fontSize: 'calc(var(--pb-font-size) * 0.7)',
            fontWeight: 500,
          }}
        >
          {t('widgets.recentTransactions.salesCount', { total: shown })}
        </span>
      </header>

      <div ref={ref} data-testid="transactions-scroll" className="min-h-0 flex-1 overflow-hidden">
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <caption className="sr-only">{heading}</caption>
          <thead>
            <tr style={{ height: TRANSACTION_HEADER_HEIGHT_PX }}>
              <th scope="col" style={{ ...cellStyle, textAlign: 'left', fontWeight: 500 }}>
                {t('widgets.recentTransactions.columns.id')}
              </th>
              <th scope="col" style={{ ...cellStyle, textAlign: 'left', fontWeight: 500 }}>
                {t('widgets.recentTransactions.columns.time')}
              </th>
              {compact ? null : (
                <th scope="col" style={{ ...cellStyle, textAlign: 'left', fontWeight: 500 }}>
                  {t('widgets.recentTransactions.columns.items')}
                </th>
              )}
              <th scope="col" style={{ ...cellStyle, textAlign: 'left', fontWeight: 500 }}>
                {t('widgets.recentTransactions.columns.payment')}
              </th>
              <th scope="col" style={{ ...cellStyle, textAlign: 'right', fontWeight: 500 }}>
                {t('widgets.recentTransactions.columns.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {data && rows.length === 0 ? (
              <tr style={{ height: TRANSACTION_ROW_HEIGHT_PX, borderTop: '1px solid var(--pb-border)' }}>
                <td colSpan={compact ? 4 : 5} data-testid="recent-transactions-empty" style={cellStyle}>
                  {t('widgets.recentTransactions.empty')}
                </td>
              </tr>
            ) : null}
            {rows.map((row) => (
              <tr key={row.id} style={{ height: TRANSACTION_ROW_HEIGHT_PX, borderTop: '1px solid var(--pb-border)' }}>
                <td
                  className="truncate"
                  style={{ ...cellStyle, fontWeight: 600, color: 'var(--pb-text)', fontSize: 'calc(var(--pb-font-size) * 0.72)' }}
                >
                  {row.id}
                </td>
                <td className="truncate tabular-nums" style={cellStyle}>
                  {row.time}
                </td>
                {compact ? null : (
                  <td className="truncate" style={cellStyle}>
                    {t('widgets.recentTransactions.itemsCount', { total: row.items })}
                  </td>
                )}
                <td className="truncate" style={cellStyle}>
                  {showPaymentPills ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        padding: '1px 6px',
                        borderRadius: 999,
                        fontSize: 'calc(var(--pb-font-size) * 0.68)',
                        fontWeight: 500,
                        ...PAYMENT_STYLE[row.payment],
                      }}
                    >
                      {t(PAYMENT_LABEL_KEYS[row.payment])}
                    </span>
                  ) : (
                    <span>{t(PAYMENT_LABEL_KEYS[row.payment])}</span>
                  )}
                </td>
                <td
                  className="truncate text-right tabular-nums"
                  style={{ ...cellStyle, fontWeight: 600, color: 'var(--pb-text)' }}
                >
                  {formatAmount(row.amount, currency, currencyPosition)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
