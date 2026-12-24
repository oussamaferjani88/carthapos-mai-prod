import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft, Calculator } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { HistoryDialog, PaymentPad, TillDialog, type PaymentPadProps } from '../PaymentPad';
import { quickActionTextColor, quickActionsFor } from '../paymentPadActions';
import { useShopFeatures } from '../shopFeatures';
import { cardStyle, truncateStyle } from '../styles';

/**
 * `payment-pad` / `compact-tiles`: the quick actions as a grid of big icon
 * tiles, the last tile ("Amount") expanding the CLASSIC keypad in place (with a
 * way back). The actions open the same history / till dialogs as the classic pad,
 * and the keypad is the classic one, so the demo behaves identically.
 */
export function PaymentPadCompactTiles(props: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const features = useShopFeatures(sales);
  const [keypad, setKeypad] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tillOpen, setTillOpen] = useState(false);

  if (keypad) {
    return (
      <div className="flex h-full min-w-0 flex-col" style={{ gap: 6 }} data-pb-variant="compact-tiles">
        <button
          type="button"
          data-testid="payment-pad-back"
          onClick={() => setKeypad(false)}
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 6,
            height: 32,
            padding: '0 10px',
            borderRadius: 10,
            border: '1px solid var(--pb-border)',
            background: 'var(--pb-surface)',
            color: 'var(--pb-text)',
            fontWeight: 600,
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          <ArrowLeft aria-hidden style={{ width: 14, height: 14 }} />
          {t('widgets.variants.backToActions')}
        </button>
        <div className="min-h-0 flex-1">
          <PaymentPad {...props} quickActions={false} />
        </div>
      </div>
    );
  }

  const tiles = [
    ...quickActionsFor(sales, features).map((action) => ({
      id: action.id,
      icon: action.icon,
      token: action.token,
      label: t(action.labelKey),
      onClick: () => {
        if (!sales) return;
        if (action.id === 'history') setHistoryOpen(true);
        else if (action.id === 'till') setTillOpen(true);
        else if (sales.customerActions) sales.customerActions.choose();
        else toast(t('demo.clientNone'));
      },
    })),
    {
      id: 'amount',
      icon: Calculator,
      token: '--pb-primary',
      label: t('widgets.variants.amount'),
      onClick: () => setKeypad(true),
    },
  ];

  return (
    <div
      aria-label={t('widgets.paymentPad.name')}
      data-pb-variant="compact-tiles"
      style={{
        ...cardStyle({ padding: 10 }),
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gridAutoRows: 'minmax(0, 1fr)',
        gap: 10,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <button
            key={tile.id}
            type="button"
            data-testid={`payment-pad-quick-${tile.id}`}
            onClick={tile.onClick}
            className="flex min-h-0 min-w-0 cursor-pointer flex-col items-center justify-center"
            style={{
              gap: 6,
              borderRadius: 16,
              border: `2px solid color-mix(in srgb, var(${tile.token}) 30%, var(--pb-surface))`,
              background: `color-mix(in srgb, var(${tile.token}) 12%, var(--pb-surface))`,
              color: quickActionTextColor(tile.token),
              fontWeight: 700,
              fontSize: 13,
              fontFamily: 'inherit',
            }}
          >
            <Icon aria-hidden style={{ width: 24, height: 24 }} />
            <span className="w-full text-center" style={truncateStyle}>
              {tile.label}
            </span>
          </button>
        );
      })}
      {sales ? (
        <>
          <HistoryDialog
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            sales={sales.sales}
            onRefund={sales.onRefund}
            currency={props.currency}
            currencyPosition={props.currencyPosition}
          />
          <TillDialog
            open={tillOpen}
            onOpenChange={setTillOpen}
            register={sales.register}
            currency={props.currency}
            currencyPosition={props.currencyPosition}
          />
        </>
      ) : null}
    </div>
  );
}
