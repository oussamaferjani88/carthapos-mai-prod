import { Bike, ShoppingBag, UserRound, Utensils } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales, type OrderType } from './salesData';
import { truncateStyle } from './styles';
import { useMeasuredWidth } from './useMeasuredWidth';

/** Under this width the words need the pictures' room. */
const ICONS_FROM = 345;

const TYPES = [
  { id: 'dine_in', icon: Utensils, label: 'widgets.orderType.dineIn' },
  { id: 'takeaway', icon: ShoppingBag, label: 'widgets.orderType.takeaway' },
  { id: 'delivery', icon: Bike, label: 'widgets.orderType.delivery' },
] as const;

/**
 * How the order leaves the shop, above the ticket of every design (shops with the takeaway
 * module). An order that leaves the shop can carry the customer's name and phone.
 * In the editor it only moves by itself: there is no order behind it.
 */
export function OrderTypeBar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const [sample, setSample] = useState<OrderType>('dine_in');
  const { ref: barRef, width } = useMeasuredWidth<HTMLDivElement>();
  const icons = !width || width >= ICONS_FROM;
  const order = sales?.order;
  const current = order?.type ?? sample;
  const choose = (type: OrderType) => (order ? sales.dispatch({ type: 'order/setType', orderType: type }) : setSample(type));
  const contact = order ? [order.name, order.phone].filter(Boolean).join(', ') : '';

  return (
    <div ref={barRef} className="flex shrink-0 flex-col" style={{ gap: 6 }} data-testid="order-type-bar">
      <div
        role="radiogroup"
        aria-label={t('widgets.orderType.label')}
        className="grid"
        style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4, padding: 4, borderRadius: 'calc(var(--pb-radius) + 4px)', border: '1px solid var(--pb-border)', background: 'var(--pb-surface)' }}
      >
        {TYPES.map(({ id, icon: Icon, label }) => {
          const on = current === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`order-type-${id}`}
              onClick={sales ? () => choose(id) : undefined}
              className="inline-flex min-w-0 items-center justify-center"
              style={{
                gap: 6,
                height: 40,
                padding: icons ? '0 6px' : '0 2px',
                border: 'none',
                borderRadius: 'var(--pb-radius)',
                background: on ? 'var(--pb-primary)' : 'transparent',
                color: on ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)',
                fontFamily: 'inherit',
                fontSize: icons ? 14 : 13,
                fontWeight: 600,
                cursor: sales ? 'pointer' : 'default',
              }}
            >
              {icons ? <Icon aria-hidden style={{ width: 16, height: 16, flexShrink: 0 }} /> : null}
              <span style={truncateStyle}>{t(label)}</span>
            </button>
          );
        })}
      </div>
      {current !== 'dine_in' && sales?.onOrderContact ? (
        <button
          type="button"
          data-testid="order-contact"
          onClick={sales.onOrderContact}
          className="inline-flex min-w-0 items-center"
          style={{
            gap: 8,
            height: 40,
            padding: '0 12px',
            borderRadius: 'var(--pb-radius)',
            border: `1px ${contact ? 'solid' : 'dashed'} var(--pb-border)`,
            background: 'var(--pb-surface)',
            color: 'var(--pb-text)',
            fontFamily: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <UserRound aria-hidden style={{ width: 16, height: 16, flexShrink: 0 }} />
          <span style={truncateStyle}>{contact || t('widgets.orderType.addCustomer')}</span>
        </button>
      ) : null}
    </div>
  );
}
