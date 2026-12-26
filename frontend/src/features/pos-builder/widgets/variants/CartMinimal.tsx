import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { type DemoPaymentMethod } from '../../demo/demoState';
import { figures, formatCents, withCurrency } from '../../demo/money';
import { articlesOf, lineCents, perUnit, quantityText } from '../../demo/quantity';
import { MOCK_CART_SUBTOTAL, MOCK_CART_TAX, MOCK_CART_TOTAL } from '../mockData';
import { useSampleShop } from '../tradeSamples';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { ReceiptDialog, type CartProps } from '../Cart';
import { LineDetail } from '../LineDetail';
import { MeasureButton } from '../MeasureButton';
import { clockTime } from './service';

const METHODS: readonly DemoPaymentMethod[] = ['cash', 'card', 'other'];
const METHOD_KEYS: Readonly<Record<DemoPaymentMethod, string>> = {
  cash: 'widgets.cart.receipt.cash',
  card: 'widgets.cart.receipt.card',
  other: 'widgets.cart.receipt.other',
};

interface MinimalLine {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly quantity: number;
  /** Sold by measure: « kg ». */
  readonly measure?: string;
  readonly unit: string;
  readonly amount: string;
}

/**
 * `cart` / `minimal`: a calm ticket. Clean lines with 1px separators, the quantity
 * as a small stepper, then subtotal, discount and tax rows and the total, the
 * payment-method chips (cash / card / other) and one full-width primary "Payer"
 * button. Same demo actions and receipt as every cart; "other" is counted in
 * revenue but in neither drawer.
 */
export function CartMinimal({ currency, currencyPosition }: CartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);
  const amount = (value: string) => (withCurrency(String(value), currency, currencyPosition));

  const lines: readonly MinimalLine[] = sales
    ? sales.cart.map((line) => ({
        id: line.productId,
        name: line.name,
        detail: line.detail,
        quantity: line.quantity,
        measure: line.unit,
        unit: figures(`${money(line.unitPriceCents)}${perUnit(line.unit)}`),
        amount: money(lineCents(line)),
      }))
    : samples.cart.map((line) => ({
        id: line.id,
        name: line.name,
        quantity: line.quantity,
        unit: amount(line.price),
        amount: amount((Number(line.price) * line.quantity).toFixed(2)),
      }));
  const totals = sales
    ? (() => {
        const value = sales.totals;
        return {
          subtotal: money(value.subtotalCents),
          discount: value.discountCents > 0 ? figures(`−${money(value.discountCents)}`) : '—',
          tax: money(value.taxCents),
          total: money(value.totalCents),
        };
      })()
    : { subtotal: amount(MOCK_CART_SUBTOTAL), discount: '—', tax: amount(MOCK_CART_TAX), total: amount(MOCK_CART_TOTAL) };
  const method = sales ? sales.paymentMethod : 'card';
  const empty = lines.length === 0;
  const count = lines.reduce((sum, line) => sum + articlesOf(line.quantity, line.measure), 0);

  const stepper = {
    width: 32,
    height: 32,
    borderRadius: 8,
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: sales ? 'pointer' : 'default',
  } as const;
  const row = (label: string, value: string, testId?: string) => (
    <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 13 })}>
      <span>{label}</span>
      <span data-testid={testId}>{value}</span>
    </div>
  );

  return (
    <div
      aria-label={t('widgets.cart.name')}
      data-pb-variant="minimal"
      style={{ ...cardStyle({ padding: 16 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div className="flex shrink-0 items-baseline justify-between" style={{ gap: 8 }}>
        <strong style={{ fontSize: 16, fontWeight: 600 }}>{t('widgets.cart.name')}</strong>
        <span style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.variants.itemCount', { count })}</span>
      </div>

      <ul className="m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto p-0" data-testid="minimal-lines">
        {empty ? (
          <li className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 8 }}>
            <span style={{ fontWeight: 600 }}>{t('widgets.cart.empty')}</span>
            <span style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.cart.emptyHint')}</span>
          </li>
        ) : (
          lines.map((line) => (
            <li
              key={line.id}
              data-testid={`minimal-line-${line.id}`}
              className="flex min-w-0 items-center"
              style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--pb-border)' }}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span style={{ ...truncateStyle, fontWeight: 500 }}>{line.name}</span>
                <LineDetail detail={line.detail} />
                <span className="tabular-nums" style={mutedTextStyle({ fontSize: 12 })}>
                  {line.unit}
                </span>
              </span>
              {line.measure ? (
                <MeasureButton text={quantityText(line.quantity, line.measure)} name={line.name} height={36} onClick={sales ? () => sales.dispatch({ type: 'cart/inc', productId: line.id }) : undefined} />
              ) : (
              <span className="inline-flex shrink-0 items-center" style={{ gap: 8 }}>
                <button
                  type="button"
                  aria-label={`${t('widgets.cart.decrease')} — ${line.name}`}
                  style={stepper}
                  onClick={sales ? () => sales.dispatch({ type: 'cart/dec', productId: line.id }) : undefined}
                >
                  <Minus aria-hidden style={{ width: 14, height: 14 }} />
                </button>
                <span className="tabular-nums" style={{ minWidth: 16, textAlign: 'center', fontWeight: 600 }}>
                  {line.quantity}
                </span>
                <button
                  type="button"
                  aria-label={`${t('widgets.cart.increase')} — ${line.name}`}
                  data-testid={`minimal-inc-${line.id}`}
                  style={stepper}
                  onClick={sales ? () => sales.dispatch({ type: 'cart/inc', productId: line.id }) : undefined}
                >
                  <Plus aria-hidden style={{ width: 14, height: 14 }} />
                </button>
              </span>
              )}
              <span className="shrink-0 tabular-nums" style={{ minWidth: 64, textAlign: 'end', fontWeight: 600 }}>
                {line.amount}
              </span>
            </li>
          ))
        )}
      </ul>

      <div className="shrink-0" style={{ display: 'grid', gap: 4 }}>
        {row(t('widgets.cart.subtotal'), totals.subtotal)}
        {row(t('widgets.variants.discount'), totals.discount, 'minimal-discount')}
        {row(t('widgets.cart.tax'), totals.tax)}
        <div className="flex items-baseline justify-between tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{t('widgets.cart.total')}</span>
          <span data-testid="minimal-total">{totals.total}</span>
        </div>
      </div>

      <div className="flex shrink-0" style={{ gap: 8 }} role="group" aria-label={t('widgets.cart.pay')}>
        {METHODS.map((entry) => {
          const active = method === entry;
          return (
            <button
              key={entry}
              type="button"
              aria-pressed={active}
              data-testid={`minimal-method-${entry}`}
              onClick={sales ? () => sales.dispatch({ type: 'pay/setMethod', method: entry }) : undefined}
              style={{
                flex: 1,
                minWidth: 0,
                height: 32,
                borderRadius: 999,
                border: `1px solid ${active ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
                background: active ? 'color-mix(in srgb, var(--pb-primary) 10%, var(--pb-surface))' : 'var(--pb-surface)',
                color: 'var(--pb-text)',
                fontSize: 13,
                fontWeight: active ? 600 : 500,
                fontFamily: 'inherit',
                cursor: sales ? 'pointer' : 'default',
              }}
            >
              <span style={truncateStyle}>{t(METHOD_KEYS[entry])}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-testid="minimal-pay"
        disabled={Boolean(sales) && empty}
        onClick={sales ? () => sales.dispatch({ type: 'pay/checkout', time: clockTime() }) : undefined}
        className="shrink-0"
        style={{
          height: 48,
          borderRadius: 8,
          border: 'none',
          background: 'var(--pb-primary)',
          color: 'var(--pb-on-primary, #FFFFFF)',
          fontSize: 16,
          fontWeight: 600,
          fontFamily: 'inherit',
          cursor: sales && !empty ? 'pointer' : 'default',
          opacity: sales && empty ? 0.5 : 1,
        }}
      >
        <span style={truncateStyle}>{t('widgets.variants.payTotal', { total: totals.total })}</span>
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
