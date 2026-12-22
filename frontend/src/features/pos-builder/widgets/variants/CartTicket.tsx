import { useTranslation } from 'react-i18next';
import { Banknote, CreditCard, Minus, Plus, Trash2 } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { type DemoPaymentMethod } from '../../demo/demoState';
import { formatCents, withCurrency } from '../../demo/money';
import { lineCents, quantityText } from '../../demo/quantity';
import { MOCK_CART_SUBTOTAL, MOCK_CART_TAX, MOCK_CART_TOTAL } from '../mockData';
import { useSampleShop } from '../tradeSamples';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { ReceiptDialog, type CartProps } from '../Cart';
import { LineDetail } from '../LineDetail';
import { MeasureButton } from '../MeasureButton';

interface TicketLine {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly glyph: string;
  readonly quantity: number;
  /** Sold by measure: « kg ». */
  readonly measure?: string;
  readonly amount: string;
}

/**
 * `cart` / `ticket`: the order as a side ticket.
 *
 * A header with the order number and a dine-in / take-away chip, lines with large
 * 36px +/- buttons, a dashed separator, subtotal / tax / total in a large type
 * scale, the payment-method chips, and a wide 56px "Charge {total}" button. Same
 * demo actions as the classic cart (`cart/inc`, `cart/dec`, `cart/remove`,
 * `pay/setMethod`, `pay/checkout`) and the same receipt.
 */
export function CartTicket({ showGlyphs, currency, currencyPosition }: CartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);
  const amount = (value: string) => (withCurrency(String(value), currency, currencyPosition));

  const lines: readonly TicketLine[] = sales
    ? sales.cart.map((line) => ({
        id: line.productId,
        name: line.name,
        detail: line.detail,
        glyph: line.emoji,
        quantity: line.quantity,
        measure: line.unit,
        amount: money(lineCents(line)),
      }))
    : samples.cart.map((line) => ({
        id: line.id,
        name: line.name,
        glyph: line.glyph,
        quantity: line.quantity,
        amount: amount((Number(line.price) * line.quantity).toFixed(2)),
      }));
  const totals = sales
    ? (() => {
        const value = sales.totals;
        return { subtotal: money(value.subtotalCents), tax: money(value.taxCents), total: money(value.totalCents) };
      })()
    : { subtotal: amount(MOCK_CART_SUBTOTAL), tax: amount(MOCK_CART_TAX), total: amount(MOCK_CART_TOTAL) };
  const orderNumber = sales ? sales.nextTicketNumber : 42;
  const method: DemoPaymentMethod = sales ? sales.paymentMethod : 'cash';
  const empty = lines.length === 0;

  const checkout = () => {
    if (!sales) return;
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    sales.dispatch({ type: 'pay/checkout', time });
  };

  const stepper = {
    width: 36,
    height: 36,
    borderRadius: 12,
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: sales ? 'pointer' : 'default',
  } as const;

  return (
    <div
      aria-label={t('widgets.cart.name')}
      data-pb-variant="ticket"
      style={{ ...cardStyle({ padding: 14 }), display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="flex shrink-0 items-center justify-between" style={{ gap: 8 }}>
        <strong style={{ ...truncateStyle, fontSize: 16 }}>
          {t('widgets.variants.orderNumber', { number: orderNumber })}
        </strong>
      </div>

      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto" style={{ gap: 8 }} data-testid="ticket-lines">
        {empty ? (
          <li className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 4 }}>
            <span style={{ fontWeight: 600 }}>{t('widgets.cart.empty')}</span>
            <span style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.cart.emptyHint')}</span>
          </li>
        ) : (
          lines.map((line) => (
            <li key={line.id} className="flex min-w-0 items-center" style={{ gap: 8 }} data-testid={`ticket-line-${line.id}`}>
              {showGlyphs ? (
                <span aria-hidden style={{ fontSize: 22, flexShrink: 0 }}>
                  {line.glyph}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-1 flex-col">
                <span style={{ ...truncateStyle, fontWeight: 700, fontSize: 14 }}>{line.name}</span>
                <LineDetail detail={line.detail} />
                <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13 })}>
                  {line.amount}
                </span>
              </span>
              {line.measure ? (
                <MeasureButton text={quantityText(line.quantity, line.measure)} name={line.name} height={36} onClick={sales ? () => sales.dispatch({ type: 'cart/inc', productId: line.id }) : undefined} />
              ) : (<>
              <button
                type="button"
                aria-label={`${t('widgets.cart.decrease')} — ${line.name}`}
                style={stepper}
                onClick={sales ? () => sales.dispatch({ type: 'cart/dec', productId: line.id }) : undefined}
              >
                <Minus aria-hidden style={{ width: 16, height: 16 }} />
              </button>
              <span className="tabular-nums" style={{ minWidth: 20, textAlign: 'center', fontWeight: 800, fontSize: 16 }}>
                {line.quantity}
              </span>
              <button
                type="button"
                aria-label={`${t('widgets.cart.increase')} — ${line.name}`}
                data-testid={`ticket-inc-${line.id}`}
                style={stepper}
                onClick={sales ? () => sales.dispatch({ type: 'cart/inc', productId: line.id }) : undefined}
              >
                <Plus aria-hidden style={{ width: 16, height: 16 }} />
              </button>
              </>)}
              <button
                type="button"
                aria-label={`${t('widgets.cart.removeLine')} — ${line.name}`}
                style={{ ...stepper, border: 'none', background: 'transparent', color: 'var(--pb-muted)', width: 28 }}
                onClick={sales ? () => sales.dispatch({ type: 'cart/remove', productId: line.id }) : undefined}
              >
                <Trash2 aria-hidden style={{ width: 15, height: 15 }} />
              </button>
            </li>
          ))
        )}
      </ul>

      <div className="shrink-0" style={{ borderTop: '2px dashed var(--pb-border)', paddingTop: 10, display: 'grid', gap: 4 }}>
        <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
          <span>{t('widgets.cart.subtotal')}</span>
          <span>{totals.subtotal}</span>
        </div>
        <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
          <span>{t('widgets.cart.tax')}</span>
          <span>{totals.tax}</span>
        </div>
        <div className="flex items-baseline justify-between tabular-nums" style={{ fontSize: 24, fontWeight: 800 }}>
          <span style={{ fontSize: 16 }}>{t('widgets.cart.total')}</span>
          <span data-testid="ticket-total">{totals.total}</span>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-2" style={{ gap: 8 }} role="group" aria-label={t('widgets.cart.pay')}>
        {(['cash', 'card'] as const).map((entry) => {
          const Icon = entry === 'cash' ? Banknote : CreditCard;
          const active = method === entry;
          return (
            <button
              key={entry}
              type="button"
              aria-pressed={active}
              data-testid={`ticket-method-${entry}`}
              onClick={sales ? () => sales.dispatch({ type: 'pay/setMethod', method: entry }) : undefined}
              className="inline-flex items-center justify-center"
              style={{
                gap: 6,
                height: 36,
                borderRadius: 12,
                border: `2px solid ${active ? 'var(--pb-text)' : 'var(--pb-border)'}`,
                background: 'var(--pb-surface)',
                color: 'var(--pb-text)',
                fontWeight: 700,
                fontSize: 13,
                cursor: sales ? 'pointer' : 'default',
                fontFamily: 'inherit',
              }}
            >
              <Icon aria-hidden style={{ width: 16, height: 16 }} />
              {entry === 'cash' ? t('widgets.cart.receipt.cash') : t('widgets.cart.receipt.card')}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-testid="ticket-charge"
        disabled={Boolean(sales) && empty}
        onClick={checkout}
        className="shrink-0"
        style={{
          height: 56,
          borderRadius: 16,
          border: 'none',
          // Inverse tokens: dark on a light palette, light on the dark one, so the
          // charge button always stands out from the ticket it sits on.
          background: 'var(--pb-text)',
          color: 'var(--pb-surface)',
          fontSize: 18,
          fontWeight: 800,
          cursor: sales && !empty ? 'pointer' : 'default',
          opacity: sales && empty ? 0.5 : 1,
          fontFamily: 'inherit',
        }}
      >
        <span style={truncateStyle}>{t('widgets.variants.chargeTotal', { total: totals.total })}</span>
      </button>

      {sales ? (
        <ReceiptDialog
          open={sales.receiptOpen}
          receipt={sales.lastReceipt}
          onClose={() => sales.dispatch({ type: 'receipt/close' })}
          currency={currency}
          currencyPosition={currencyPosition}
        />
      ) : null}
    </div>
  );
}
