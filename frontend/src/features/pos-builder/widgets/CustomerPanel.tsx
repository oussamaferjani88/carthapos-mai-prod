import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { MOCK_CUSTOMERS } from './mockData';
import { EmptyState } from './primitives';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';

/**
 * `customer-panel` — loyalty list attached to the active ticket.
 *
 * Gated on `customer-management`. Visits and loyalty tier are both optional props
 * because a single-venue operator usually does not run a loyalty scheme and wants
 * the panel to say names only.
 *
 * Name is the last thing to go: the visit count hides first, because "which
 * customer is this" is the only question this widget has to answer.
 */
export interface CustomerPanelProps {
  readonly showLoyalty: boolean;
  readonly showVisits: boolean;
  readonly maxItems: number;
}

export function CustomerPanel({ showLoyalty, showVisits, maxItems }: CustomerPanelProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const items = MOCK_CUSTOMERS.slice(0, Math.max(1, maxItems));

  if (items.length === 0) {
    return <EmptyState label={t('widgets.customerPanel.empty')} />;
  }

  return (
    <div
      aria-label={t('widgets.customerPanel.name')}
      style={{ ...cardStyle(), display: 'flex', minWidth: 0, flexDirection: 'column', gap: 'var(--pb-gap)', height: '100%', overflow: 'hidden' }}
    >
      <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-hidden p-0" style={{ margin: 0, padding: 0 }}>
        {items.map((customer) => (
          <li key={customer.id} className="flex min-w-0 items-center" style={{ gap: 'var(--pb-gap)' }}>
            <span aria-hidden style={{ flexShrink: 0 }}>
              {customer.glyph}
            </span>
            <span className="min-w-0 flex-1" style={truncateStyle}>
              {customer.name}
            </span>
            {showLoyalty ? (
              <span
                className="hidden shrink-0 truncate @[14rem]:inline"
                style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.75)' }}
              >
                {customer.loyalty}
              </span>
            ) : null}
            {showVisits ? (
              <span
                className="shrink-0 truncate"
                style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.75)' }}
              >
                {customer.visits}
                <span className="sr-only"> {t('widgets.customerPanel.visits')}</span>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}