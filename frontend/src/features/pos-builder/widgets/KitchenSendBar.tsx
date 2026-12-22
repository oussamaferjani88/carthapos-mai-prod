import { ChefHat } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { unitsToSend, useSales } from './salesData';
import { truncateStyle } from './styles';

/**
 * « Envoyer en cuisine », under the ticket of every design that has no such button of its
 * own (shops with a kitchen). The order is saved and only what is new goes to the kitchen.
 */
export function KitchenSendBar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const count = sales ? unitsToSend(sales) : 0;
  const idle = Boolean(sales) && count === 0;
  const allSent = idle && sales!.cart.some((line) => (line.sent ?? 0) > 0);
  // On the editing canvas it is only a picture, like the rest of the block.
  const Tag = sales ? 'button' : 'div';
  return (
    <Tag
      {...(sales ? { type: 'button' as const, disabled: idle, onClick: () => sales.dispatch({ type: 'order/sendToKitchen' }) } : {})}
      data-testid="kitchen-send"
      className="inline-flex w-full min-w-0 shrink-0 items-center justify-center"
      style={{
        gap: 8,
        height: 48,
        padding: '0 12px',
        borderRadius: 'var(--pb-radius)',
        border: '1px solid var(--pb-border)',
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
        fontFamily: 'inherit',
        fontSize: 15,
        fontWeight: 700,
        opacity: idle ? 0.55 : 1,
        cursor: idle || !sales ? 'default' : 'pointer',
      }}
    >
      <ChefHat aria-hidden style={{ width: 18, height: 18, flexShrink: 0 }} />
      <span style={truncateStyle}>{t(allSent ? 'widgets.variants.allSent' : 'widgets.variants.sendToKitchen')}</span>
      {count > 0 ? (
        <span data-testid="kitchen-send-count" className="shrink-0 tabular-nums" style={{ minWidth: 24, padding: '1px 7px', borderRadius: 999, background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)', fontSize: 13 }}>
          {count}
        </span>
      ) : null}
    </Tag>
  );
}
