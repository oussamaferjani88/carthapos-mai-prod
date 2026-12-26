import { Gift, UserRound, X } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { MOCK_CUSTOMERS } from './mockData';
import { useSales, type TicketCustomerView } from './salesData';
import { truncateStyle } from './styles';

/** The width under which a bar above the ticket takes a row of its own. */
export const TICKET_BAR_WIDTH = 165;

const barStyle = (dashed: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  flex: '1 1 0',
  minWidth: 0,
  height: 48,
  borderRadius: 'var(--pb-radius)',
  border: `1px ${dashed ? 'dashed' : 'solid'} var(--pb-border)`,
  background: 'var(--pb-surface)',
  color: 'var(--pb-text)',
  overflow: 'hidden',
});
const partStyle: CSSProperties = { gap: 8, height: '100%', border: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.25, fontWeight: 600 };
const detailStyle: CSSProperties = { ...truncateStyle, display: 'block', fontSize: 13, fontWeight: 500 };

function Bar({ testId, icon, onOpen, onClear, clearLabel, dashed = false, children }: {
  readonly testId: string;
  readonly icon: ReactNode;
  readonly onOpen?: () => void;
  readonly onClear?: () => void;
  readonly clearLabel: string;
  readonly dashed?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div style={barStyle(dashed)}>
      <button type="button" data-testid={testId} onClick={onOpen} className="inline-flex min-w-0 flex-1 items-center text-start" style={{ ...partStyle, padding: '0 12px', cursor: onOpen ? 'pointer' : 'default' }}>
        {icon}
        {children}
      </button>
      {onClear ? (
        <button type="button" data-testid={`${testId}-clear`} aria-label={clearLabel} onClick={onClear} className="inline-flex shrink-0 items-center justify-center" style={{ ...partStyle, width: 40, cursor: 'pointer' }}>
          <X aria-hidden style={{ width: 16, height: 16 }} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Who the ticket is for, above the ticket of every design (shops with the customers module),
 * then the points and the rewards they can use (loyalty module), on one row: the ticket's
 * lines need the height. In the editor a touch only
 * shows a sample customer: there is no till behind it.
 */
export function CustomerBar({ loyalty }: { readonly loyalty: boolean }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const [sample, setSample] = useState(false);
  const till = sales?.customerActions;
  const customer: TicketCustomerView | null = till ? sales?.customer ?? null : sample ? { name: MOCK_CUSTOMERS[0]?.name ?? '', points: 120, rewards: 1, reward: null } : null;
  const open = till ? till.choose : sales ? () => setSample(true) : undefined;
  const clear = till ? till.clear : () => setSample(false);
  const icon = { width: 16, height: 16, flexShrink: 0 };
  const withReward = customer !== null && loyalty && (customer.reward !== null || customer.rewards > 0);
  const bars = withReward ? 2 : 1;

  return (
    <div className="flex min-w-0" style={{ gap: 6, flex: `${bars} 1 ${bars * TICKET_BAR_WIDTH}px` }} data-testid="customer-bar">
      <Bar testId="ticket-customer" icon={<UserRound aria-hidden style={icon} />} onOpen={open} onClear={customer ? clear : undefined} clearLabel={t('widgets.ticketCustomer.remove')} dashed={!customer}>
        <span className="min-w-0 flex-1">
          <span style={{ ...truncateStyle, display: 'block' }}>{customer ? customer.name : t('widgets.ticketCustomer.choose')}</span>
          {customer && loyalty ? <span className="tabular-nums" data-testid="ticket-points" style={detailStyle}>{t('widgets.ticketCustomer.points', { count: customer.points })}</span> : null}
        </span>
      </Bar>
      {withReward ? (
        <Bar testId="ticket-reward" icon={<Gift aria-hidden style={{ ...icon, color: 'var(--pb-primary)' }} />} onOpen={till?.chooseReward} onClear={customer.reward ? till?.clearReward : undefined} clearLabel={t('widgets.ticketCustomer.removeReward')}>
          <span className="min-w-0 flex-1">
            <span style={{ ...truncateStyle, display: 'block' }}>{customer.reward ? customer.reward.name : t('widgets.ticketCustomer.rewards', { count: customer.rewards })}</span>
            {customer.reward ? <span className="tabular-nums" style={detailStyle}>−{customer.reward.amount}</span> : null}
          </span>
        </Bar>
      ) : null}
    </div>
  );
}
