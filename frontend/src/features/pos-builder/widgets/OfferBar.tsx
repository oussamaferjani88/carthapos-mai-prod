import { Tag, X } from 'lucide-react';
import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales } from './salesData';
import { truncateStyle } from './styles';

const buttonStyle: CSSProperties = { height: '100%', border: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 14, fontWeight: 600 };

/**
 * The promotions on the ticket, and the button that takes a coupon code, above the ticket of
 * every design (shops with the promotions module). In the editor it has no till behind it.
 */
export function OfferBar() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const offers = sales?.offers;
  const coupon = offers?.coupon ?? null;
  const text = offers && offers.names.length > 0
    ? offers.names.join(', ')
    : coupon ? t('widgets.offers.unused', { code: coupon.code }) : t('widgets.offers.none');
  return (
    <div className="flex shrink-0 items-center" data-testid="offer-bar" style={{ height: 40, borderRadius: 'var(--pb-radius)', border: '1px solid var(--pb-border)', background: 'var(--pb-surface)', color: 'var(--pb-text)', overflow: 'hidden' }}>
      <Tag aria-hidden style={{ width: 16, height: 16, flexShrink: 0, marginInlineStart: 12, color: 'var(--pb-primary)' }} />
      <span className="min-w-0 flex-1" data-testid="offer-names" style={{ ...truncateStyle, padding: '0 8px', fontSize: 14, fontWeight: offers?.names.length ? 600 : 400 }}>{text}</span>
      {offers?.amount ? <span className="shrink-0 tabular-nums" data-testid="offer-amount" style={{ fontSize: 14, fontWeight: 700, paddingInlineEnd: 8 }}>−{offers.amount}</span> : null}
      {coupon ? (
        <button type="button" data-testid="coupon-clear" aria-label={t('widgets.offers.remove', { code: coupon.code })} onClick={sales?.onCouponClear} className="inline-flex shrink-0 items-center" style={{ ...buttonStyle, gap: 6, padding: '0 12px', borderInlineStart: '1px solid var(--pb-border)', cursor: 'pointer' }}>
          {coupon.code}
          <X aria-hidden style={{ width: 16, height: 16 }} />
        </button>
      ) : (
        <button type="button" data-testid="coupon-open" onClick={sales?.onCoupon} className="shrink-0" style={{ ...buttonStyle, padding: '0 12px', borderInlineStart: '1px solid var(--pb-border)', cursor: sales?.onCoupon ? 'pointer' : 'default' }}>
          {t('widgets.offers.code')}
        </button>
      )}
    </div>
  );
}
