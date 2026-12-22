import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft, Ban, Calculator, Gift, Percent, Split, StickyNote, Users, type LucideIcon } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useShopFeatures } from '../shopFeatures';
import { PaymentPad, type PaymentPadProps } from '../PaymentPad';
import { cardStyle, truncateStyle } from '../styles';
import { NoteDialog, TableDialog } from './ServiceDialogs';
import { HOUSE_DISCOUNT_PERCENT, toggleHouseDiscount } from './padActions';
import { clockTime, SERVICE_COLORS } from './service';

interface ActionTile {
  readonly id: string;
  readonly icon: LucideIcon;
  readonly color: string;
  readonly label: string;
  readonly onClick: () => void;
  /** The POS cannot honour it (split bill): shown disabled, never faked. */
  readonly unavailable?: boolean;
}

/**
 * `payment-pad` / `service-actions`: the waiter's actions as large solid tiles —
 * Remise (toggles a 10 % discount), Note (on the last dish), Table (table and
 * covers), Diviser (two equal payments), Offrir (one unit of the last dish on the
 * house) and Annuler (clears the order) — and the classic keypad on demand.
 * Every tile drives the same demo state as the order panel.
 */
export function PaymentPadServiceActions(props: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const features = useShopFeatures(sales);
  const [keypad, setKeypad] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  if (keypad) {
    return (
      <div className="flex h-full min-w-0 flex-col" style={{ gap: 6 }} data-pb-variant="service-actions">
        <button
          type="button"
          data-testid="payment-pad-back"
          onClick={() => setKeypad(false)}
          className="inline-flex shrink-0 items-center"
          style={{
            gap: 6,
            height: 32,
            padding: '0 10px',
            borderRadius: 'var(--pb-radius)',
            border: '1px solid var(--pb-border)',
            background: 'var(--pb-surface)',
            color: 'var(--pb-text)',
            fontWeight: 700,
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

  const cart = sales ? sales.cart : [];
  const last = cart[cart.length - 1];
  /** Runs `action` on a non-empty order, or says the order is empty. */
  const withOrder = (action: () => void) => () => {
    if (!sales) return;
    if (!last) {
      toast(t('demo.noticeEmptyCart'), { id: 'pb-demo-notice' });
      return;
    }
    action();
  };

  const tiles: readonly ActionTile[] = [
    {
      id: 'discount',
      icon: Percent,
      color: SERVICE_COLORS.discount,
      label: t('widgets.variants.discount'),
      onClick: withOrder(() => {
        const on = toggleHouseDiscount(sales!.discount, sales!.dispatch);
        toast(on ? t('widgets.variants.discountOn', { percent: HOUSE_DISCOUNT_PERCENT }) : t('widgets.variants.discountOff'));
      }),
    },
    { id: 'note', icon: StickyNote, color: SERVICE_COLORS.note, label: t('widgets.variants.note'), onClick: withOrder(() => setNoteOpen(true)) },
    {
      id: 'table',
      icon: Users,
      color: SERVICE_COLORS.table,
      label: t('widgets.variants.table'),
      onClick: () => {
        if (sales?.onPickTable) sales.onPickTable();
        else if (sales) setTableOpen(true);
      },
      unavailable: features.tables === false,
    },
    {
      id: 'split',
      icon: Split,
      color: SERVICE_COLORS.split,
      label: t('widgets.variants.split'),
      onClick: withOrder(() => sales!.dispatch({ type: 'pay/split', time: clockTime(), parts: 2 })),
      unavailable: !features.splitBill,
    },
    {
      id: 'offer',
      icon: Gift,
      color: SERVICE_COLORS.offer,
      label: t('widgets.variants.offer'),
      onClick: withOrder(() => {
        sales!.dispatch({ type: 'cart/setDiscount', discount: { type: 'amount', value: last!.unitPriceCents } });
        toast(t('widgets.variants.offered', { name: last!.name }));
      }),
    },
    {
      id: 'cancel',
      icon: Ban,
      color: SERVICE_COLORS.cancel,
      label: t('widgets.variants.cancelOrder'),
      onClick: withOrder(() => {
        sales!.dispatch({ type: 'cart/clear' });
        toast(t('widgets.variants.orderCancelled'));
      }),
    },
  ];

  // What this till cannot do is not shown: a button that never works only costs room.
  const shown = tiles.filter((tile) => !tile.unavailable);
  /** With a free place on the last row, the keypad is a tile there instead of a row of its own. */
  const keypadAsTile = shown.length % 3 !== 0;
  const keypadButton = (
    <button
      type="button"
      data-testid="service-action-keypad"
      onClick={() => setKeypad(true)}
      className={keypadAsTile ? 'flex min-h-0 min-w-0 flex-col items-center justify-center' : 'inline-flex shrink-0 items-center justify-center'}
      style={{
        gap: keypadAsTile ? 4 : 6,
        height: keypadAsTile ? undefined : 36,
        fontSize: keypadAsTile ? 14 : undefined,
        borderRadius: 'var(--pb-radius)',
        border: '1px solid var(--pb-border)',
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
        fontWeight: 700,
        fontFamily: 'inherit',
        cursor: 'pointer',
      }}
    >
      <Calculator aria-hidden style={{ width: keypadAsTile ? 22 : 16, height: keypadAsTile ? 22 : 16, flexShrink: 0 }} />
      <span className="max-w-full" style={truncateStyle}>{t('widgets.variants.keypad')}</span>
    </button>
  );

  return (
    <div
      aria-label={t('widgets.paymentPad.name')}
      data-pb-variant="service-actions"
      style={{ ...cardStyle({ padding: 8 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div
        className="min-h-0 flex-1"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gridAutoRows: 'minmax(0, 1fr)', gap: 8 }}
      >
        {shown.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              data-testid={`service-action-${tile.id}`}
              onClick={tile.onClick}
              className="flex min-h-0 min-w-0 flex-col items-center justify-center"
              style={{
                gap: 4,
                padding: 4,
                borderRadius: 'var(--pb-radius)',
                border: 'none',
                background: tile.color,
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: 14,
                fontFamily: 'inherit',
                cursor: sales ? 'pointer' : 'default',
              }}
            >
              <Icon aria-hidden style={{ width: 22, height: 22, flexShrink: 0 }} />
              <span className="w-full text-center" style={truncateStyle}>
                {tile.label}
              </span>
            </button>
          );
        })}
        {keypadAsTile ? keypadButton : null}
      </div>
      {keypadAsTile ? null : keypadButton}
      {sales ? (
        <>
          <TableDialog
            open={tableOpen}
            onOpenChange={setTableOpen}
            table={sales.table}
            onSave={(number, covers) => sales.dispatch({ type: 'order/setTable', table: number, covers })}
          />
          <NoteDialog
            open={noteOpen}
            onOpenChange={setNoteOpen}
            itemName={last?.name ?? ''}
            note={last?.note ?? ''}
            onSave={(note) => {
              if (last) sales.dispatch({ type: 'cart/setNote', productId: last.productId, note });
            }}
          />
        </>
      ) : null}
    </div>
  );
}
