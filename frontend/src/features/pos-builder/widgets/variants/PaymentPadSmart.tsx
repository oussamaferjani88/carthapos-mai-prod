import { useState } from 'react';
import { ClockArrowUp, Percent, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { HistoryDialog, TillDialog, type PaymentPadProps } from '../PaymentPad';
import { quickActionsFor } from '../paymentPadActions';
import { useSales } from '../salesData';
import { useShopFeatures } from '../shopFeatures';
import { mutedTextStyle, truncateStyle } from '../styles';
import { HOUSE_DISCOUNT_PERCENT, toggleHouseDiscount } from './padActions';

/**
 * `payment-pad` / `smart`: the Studio model's action tiles, in the same shape as its
 * products: discount, tickets on hold, the customer, past sales, the till, a new ticket.
 * Only what this shop has.
 */
export function PaymentPadSmart({ currency, currencyPosition }: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const features = useShopFeatures(sales);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tillOpen, setTillOpen] = useState(false);
  const empty = Boolean(sales) && sales!.cart.length === 0;
  const ifFilled = (action: () => void) => () => (empty ? toast(t('demo.noticeEmptyCart'), { id: 'pb-demo-notice' }) : action());
  const held = sales?.heldCount ?? 0;

  const tiles = [
    {
      id: 'discount', icon: Percent, label: t('widgets.variants.discount'), note: `${HOUSE_DISCOUNT_PERCENT} %`, on: Boolean(sales?.discount),
      run: ifFilled(() => toggleHouseDiscount(sales!.discount, sales!.dispatch)),
    },
    {
      // With an empty ticket the same tile brings a waiting one back.
      id: 'hold', icon: ClockArrowUp, label: t('widgets.variants.comptoirHold'), note: held > 0 ? String(held) : '', on: false,
      run: () => (empty && held > 0 ? sales!.dispatch({ type: 'cart/recall' }) : ifFilled(() => sales!.dispatch({ type: 'cart/hold' }))()),
    },
    ...quickActionsFor(sales, features).map((action) => ({
      id: action.id, icon: action.icon, label: t(action.labelKey), note: '', on: false,
      run: () => {
        if (action.id === 'history') setHistoryOpen(true);
        else if (action.id === 'till') setTillOpen(true);
        else if (sales!.customerActions) sales!.customerActions.choose();
        else toast(t('demo.clientNone'));
      },
    })),
    { id: 'clear', icon: Trash2, label: t('widgets.variants.comptoirClear'), note: '', on: false, run: ifFilled(() => sales!.dispatch({ type: 'cart/clear' })) },
  ];

  return (
    <div aria-label={t('widgets.paymentPad.name')} data-pb-variant="smart" className="h-full overflow-y-auto" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))', gridAutoRows: 'minmax(64px, 1fr)', gap: 10, padding: 2, fontFamily: 'var(--pb-font)' }}>
      {tiles.map(({ id, icon: Icon, label, note, on, run }) => (
        <button
          key={id}
          type="button"
          data-testid={`smart-${id}`}
          aria-pressed={id === 'discount' ? on : undefined}
          onClick={sales ? run : undefined}
          className="flex min-w-0 flex-col justify-between text-start transition-transform active:scale-[0.97]"
          style={{ gap: 4, padding: '10px 12px', borderRadius: 'calc(var(--pb-radius) - 2px)', border: `1px solid ${on ? 'var(--pb-primary)' : 'var(--pb-border)'}`, background: on ? 'color-mix(in srgb, var(--pb-primary) 18%, var(--pb-surface))' : 'var(--pb-surface)', color: 'var(--pb-text)', fontFamily: 'inherit', cursor: sales ? 'pointer' : 'default' }}
        >
          <Icon aria-hidden style={{ width: 20, height: 20, flexShrink: 0, color: 'var(--pb-primary-text, var(--pb-primary))' }} />
          <span className="flex w-full min-w-0 items-baseline justify-between" style={{ gap: 6 }}>
            <span style={{ ...truncateStyle, fontSize: 14.5, fontWeight: 700 }}>{label}</span>
            {note ? <span className="shrink-0" style={mutedTextStyle({ fontSize: 12.5 })}>{note}</span> : null}
          </span>
        </button>
      ))}
      {sales ? (
        <>
          <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} sales={sales.sales} onRefund={sales.onRefund} currency={currency} currencyPosition={currencyPosition} />
          <TillDialog open={tillOpen} onOpenChange={setTillOpen} register={sales.register} currency={currency} currencyPosition={currencyPosition} />
        </>
      ) : null}
    </div>
  );
}
