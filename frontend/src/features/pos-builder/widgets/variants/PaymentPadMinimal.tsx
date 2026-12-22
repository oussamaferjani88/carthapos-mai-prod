import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Calculator, Percent, StickyNote, User, type LucideIcon } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { formatCents, withCurrency } from '../../demo/money';
import { articlesOf } from '../../demo/quantity';
import { MOCK_CART_TOTAL } from '../mockData';
import { PaymentPad, type PaymentPadProps } from '../PaymentPad';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { HOUSE_DISCOUNT_PERCENT, toggleHouseDiscount } from './padActions';
import { NoteDialog } from './ServiceDialogs';

interface QuietButton {
  readonly id: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly pressed?: boolean;
  readonly onClick: () => void;
}

/**
 * `payment-pad` / `minimal`: one row of four quiet buttons — Client, Remise (the
 * house discount), Note (on the last item) and Plus (the classic keypad, on
 * demand) — over a calm "to collect" summary that the keypad replaces when open.
 */
export function PaymentPadMinimal(props: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const [keypad, setKeypad] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  const cart = sales ? sales.cart : [];
  const last = cart[cart.length - 1];
  const count = sales ? cart.reduce((sum, line) => sum + articlesOf(line.quantity, line.unit), 0) : 4;
  const currency = props.currency ?? 'TND';
  const position = props.currencyPosition ?? 'after';
  const total = sales
    ? formatCents(sales.totals.totalCents, currency, position)
    : withCurrency(String(MOCK_CART_TOTAL), currency, position);
  const needsOrder = (action: () => void) => () => {
    if (!sales) return;
    if (!last) {
      toast(t('demo.noticeEmptyCart'), { id: 'pb-demo-notice' });
      return;
    }
    action();
  };

  const buttons: readonly QuietButton[] = [
    {
      id: 'client',
      icon: User,
      label: t('widgets.paymentPad.quickClient'),
      onClick: () => {
        if (sales) toast(t('demo.clientNone'));
      },
    },
    {
      id: 'discount',
      icon: Percent,
      label: t('widgets.variants.discount'),
      onClick: needsOrder(() => {
        const on = toggleHouseDiscount(sales!.discount, sales!.dispatch);
        toast(on ? t('widgets.variants.discountOn', { percent: HOUSE_DISCOUNT_PERCENT }) : t('widgets.variants.discountOff'));
      }),
    },
    { id: 'note', icon: StickyNote, label: t('widgets.variants.note'), onClick: needsOrder(() => setNoteOpen(true)) },
    { id: 'more', icon: Calculator, label: t('widgets.variants.more'), pressed: keypad, onClick: () => setKeypad((open) => !open) },
  ];

  return (
    <div
      aria-label={t('widgets.paymentPad.name')}
      data-pb-variant="minimal"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 16, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="grid shrink-0 grid-cols-4" style={{ gap: 8 }}>
        {buttons.map((button) => {
          const Icon = button.icon;
          return (
            <button
              key={button.id}
              type="button"
              data-testid={`minimal-action-${button.id}`}
              aria-pressed={button.pressed}
              onClick={button.onClick}
              className="inline-flex min-w-0 flex-col items-center justify-center"
              style={{
                gap: 4,
                height: 56,
                borderRadius: 8,
                border: `1px solid ${button.pressed ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
                background: 'var(--pb-surface)',
                color: 'var(--pb-text)',
                fontSize: 12,
                fontWeight: 500,
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              <Icon aria-hidden style={{ width: 16, height: 16, color: 'var(--pb-muted)' }} />
              <span className="w-full text-center" style={truncateStyle}>
                {button.label}
              </span>
            </button>
          );
        })}
      </div>
      {keypad ? (
        <div className="min-h-0 flex-1" data-testid="minimal-keypad">
          <PaymentPad {...props} quickActions={false} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: 4 }} data-testid="minimal-summary">
          <span style={mutedTextStyle({ fontSize: 12 })}>{t('widgets.variants.toCollect')}</span>
          <strong className="tabular-nums" style={{ ...truncateStyle, fontSize: 24, fontWeight: 600 }}>
            {total}
          </strong>
          <span style={mutedTextStyle({ fontSize: 12 })}>{t('widgets.variants.itemCount', { count })}</span>
        </div>
      )}
      {sales ? (
        <NoteDialog
          open={noteOpen}
          onOpenChange={setNoteOpen}
          itemName={last?.name ?? ''}
          note={last?.note ?? ''}
          onSave={(note) => {
            if (last) sales.dispatch({ type: 'cart/setNote', productId: last.productId, note });
          }}
        />
      ) : null}
    </div>
  );
}
