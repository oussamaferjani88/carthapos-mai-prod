import { useEffect, useState } from 'react';
import { Delete } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatCents, toCents, withCurrency } from '../../demo/money';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { PaymentPadProps } from '../PaymentPad';
import { useSales } from '../salesData';
import { clockTime } from './service';

const KEYS = ['1', '2', '3', 'back', '4', '5', '6', '.', '7', '8', '9', '0'] as const;
/** What the customer can hand over: 6 figures, 2 decimals. */
const TYPED = /^\d{0,6}(\.\d{0,2})?$/;

/**
 * `payment-pad` / `cash`: the Rayon model's cash desk. Type what the customer gives, read
 * the change at once, press « Espèces »: the sale is paid without another window. Nothing
 * typed, or too little: the till asks for the amount, as with every other pad.
 */
export function PaymentPadCash({ currency = 'TND', currencyPosition = 'after' }: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const [typed, setTyped] = useState(sales ? '' : '50');
  const empty = sales ? sales.cart.length === 0 : false;
  // The next customer starts from nothing.
  useEffect(() => {
    if (empty) setTyped('');
  }, [empty]);

  const received = typed === '' ? 0 : toCents(typed);
  const due = sales ? sales.totals.totalCents : 0;
  const enough = received >= due && received > 0;
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);
  const press = (key: (typeof KEYS)[number]) =>
    setTyped((value) => {
      if (key === 'back') return value.slice(0, -1);
      const next = value === '0' && key !== '.' ? key : value + (key === '.' && value === '' ? '0.' : key);
      return TYPED.test(next) ? next : value;
    });
  const disabled = Boolean(sales) && (empty || sales!.busy);
  const row = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 } as const;

  return (
    <div aria-label={t('widgets.paymentPad.name')} data-pb-variant="cash" className="flex h-full min-w-0 flex-col" style={{ gap: 8, overflow: 'hidden', color: 'var(--pb-text)', fontFamily: 'var(--pb-font)' }}>
      <div className="grid shrink-0 grid-cols-2" style={{ gap: 14, padding: '8px 14px', borderRadius: 'var(--pb-radius)', background: 'color-mix(in srgb, var(--pb-text) 6%, var(--pb-surface))' }}>
        <span className="flex min-w-0 flex-col">
          <span style={{ fontSize: 13, color: 'var(--pb-muted)' }}>{t('widgets.variants.cashReceived')}</span>
          <strong data-testid="cash-pad-received" className="tabular-nums" style={{ fontSize: 21, whiteSpace: 'nowrap' }}>{sales ? money(received) : withCurrency('50.00', currency, currencyPosition)}</strong>
        </span>
        <span className="flex min-w-0 flex-col text-end">
          <span style={{ fontSize: 13, color: 'var(--pb-muted)' }}>{t(sales && received > 0 && !enough ? 'widgets.variants.cashMissing' : 'widgets.variants.cashChange')}</span>
          <strong data-testid="cash-pad-change" className="tabular-nums" style={{ fontSize: 21, whiteSpace: 'nowrap', color: received > 0 && !enough ? 'var(--pb-danger)' : 'var(--pb-success)' }}>
            {sales ? money(empty || received === 0 ? 0 : Math.abs(received - due)) : withCurrency('31.90', currency, currencyPosition)}
          </strong>
        </span>
      </div>
      <div dir="ltr" className="grid min-h-0 flex-1 grid-cols-4" style={{ gap: 8, gridAutoRows: 'minmax(0, 1fr)' }}>
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            data-testid={`cash-pad-${key}`}
            aria-label={key === 'back' ? t('widgets.variants.cashErase') : undefined}
            onClick={sales ? () => press(key) : undefined}
            className="flex min-h-0 items-center justify-center tabular-nums transition-transform active:scale-[0.97]"
            style={{ border: 'none', borderRadius: 'var(--pb-radius)', background: 'color-mix(in srgb, var(--pb-text) 7%, var(--pb-surface))', color: 'var(--pb-text)', fontFamily: 'inherit', fontSize: 22, fontWeight: 600, cursor: sales ? 'pointer' : 'default' }}
          >
            {key === 'back' ? <Delete aria-hidden style={{ width: 22, height: 22 }} /> : key}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="cash-pad-pay"
        disabled={disabled}
        onClick={sales ? () => sales.dispatch({ type: 'pay/checkout', time: clockTime(), method: 'cash', ...(enough ? { receivedCents: received } : {}) }) : undefined}
        className="shrink-0"
        style={{ ...row, justifyContent: 'center', alignItems: 'center', height: 56, border: 'none', borderRadius: 'var(--pb-radius)', background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)', fontFamily: 'inherit', fontSize: 18, fontWeight: 700, opacity: disabled ? 0.5 : 1, cursor: disabled || !sales ? 'default' : 'pointer' }}
      >
        {t('widgets.variants.comptoirCash')}
      </button>
    </div>
  );
}
