import { Minus, Plus, Printer, ShoppingCart, Trash2 } from 'lucide-react';
import type { TicketOptions } from './ticketOptions';
import { useTranslation } from 'react-i18next';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales, type SalesView } from './salesData';
import { selectLastReceipt, type DemoPaymentMethod } from '../demo/demoState';
import { figures, formatCents, withCurrency } from '../demo/money';
import { lineCents, perUnit, quantityText } from '../demo/quantity';
import { MOCK_CART_SUBTOTAL, MOCK_CART_TAX, MOCK_CART_TOTAL } from './mockData';
import { useSampleShop } from './tradeSamples';
import { Badge } from './primitives';
import { LineDetail } from './LineDetail';
import { MeasureButton } from './MeasureButton';
import { cardStyle, mutedTextStyle, primaryTargetStyle, targetStyle, truncateStyle } from './styles';

/**
 * `cart` — the active ticket.
 *
 * Singleton, because a POS has exactly one order in progress.
 *
 * IN PREVIEW the panel is live: its lines, quantities, totals, auto-print toggle
 * and two actions drive the demo reducer. `ENCAISSER` runs a real checkout (a new
 * sale, stock decrement, KPI bump) and opens the receipt when auto-print is on;
 * `VIDER` empties the ticket. With no demo mounted the panel is the static sample,
 * unchanged, so the edit canvas is untouched.
 */
export interface CartProps {
  readonly showTotals: boolean;
  readonly showGlyphs: boolean;
  /** Render the empty-ticket demo instead of the sample lines. */
  readonly showEmptyState: boolean;
  /** Show the auto-print row. */
  readonly showAutoPrint: boolean;
  /** Brand currency code, e.g. `EUR`. */
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
  /** The Comptoir ticket's payments and buttons (the other styles ignore it). */
  readonly options?: TicketOptions;
}

function formatAmount(value: string, currency: string, position: 'before' | 'after'): string {
  return withCurrency(String(value), currency, position);
}

export function Cart(props: CartProps) {
  const sales = useSales();
  if (sales) {
    return <DemoCart {...props} sales={sales} />;
  }
  return <StaticCart {...props} />;
}

/** The editor/gallery rendering: the original static sample, unchanged. */
function StaticCart({ showTotals, showGlyphs, showEmptyState, showAutoPrint, currency, currencyPosition }: CartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const total = formatAmount(MOCK_CART_TOTAL, currency, currencyPosition);

  return (
    <div
      aria-label={t('widgets.cart.name')}
      style={{ ...cardStyle(), display: 'flex', minWidth: 0, flexDirection: 'column', gap: 'var(--pb-gap)', height: '100%', overflow: 'hidden' }}
    >
      <div className="flex min-w-0 shrink-0 items-center" style={{ gap: 'calc(var(--pb-gap) / 2)' }}>
        <ShoppingCart aria-hidden style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-muted)' }} />
        <span className="truncate" style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.9)' }}>
          {t('widgets.cart.title')}
        </span>
        <span
          className="ms-auto shrink-0"
          style={{
            padding: '1px 8px',
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--pb-warning) 16%, var(--pb-surface))',
            color: 'var(--pb-warning)',
            fontSize: 'calc(var(--pb-font-size) * 0.7)',
            fontWeight: 500,
          }}
        >
          {t('widgets.cart.waiting')}
        </span>
      </div>

      {showEmptyState ? (
        <div
          data-testid="cart-empty"
          className="flex min-h-0 flex-1 flex-col items-center justify-center text-center"
          style={{ gap: 4, color: 'var(--pb-muted)' }}
        >
          <ShoppingCart aria-hidden style={{ width: 32, height: 32, opacity: 0.5 }} />
          <span style={truncateStyle}>{t('widgets.cart.empty')}</span>
          <span style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.8)' }}>
            {t('widgets.cart.emptyHint')}
          </span>
        </div>
      ) : (
        <ul
          className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-hidden p-0"
          style={{ margin: 0, padding: 0 }}
        >
          {samples.cart.map((line) => (
            <li key={line.id} className="flex min-w-0 items-center" style={{ gap: 'var(--pb-gap)' }}>
              {showGlyphs ? (
                <span aria-hidden style={{ flexShrink: 0 }}>
                  {line.glyph}
                </span>
              ) : null}
              <Badge>{line.quantity}</Badge>
              <span className="min-w-0 flex-1" style={truncateStyle}>
                {line.name}
              </span>
              <span className="shrink-0" style={mutedTextStyle(truncateStyle)}>
                {formatAmount(line.price, currency, currencyPosition)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {showTotals ? (
        <dl
          className="shrink-0"
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'auto auto',
            gap: 'calc(var(--pb-gap) / 2) var(--pb-gap)',
            justifyContent: 'space-between',
          }}
        >
          <dt style={mutedTextStyle()}>{t('widgets.cart.subtotal')}</dt>
          <dd style={{ margin: 0, textAlign: 'end' }}>{formatAmount(MOCK_CART_SUBTOTAL, currency, currencyPosition)}</dd>
          <dt style={mutedTextStyle()}>{t('widgets.cart.tax')}</dt>
          <dd style={{ margin: 0, textAlign: 'end' }}>{formatAmount(MOCK_CART_TAX, currency, currencyPosition)}</dd>
        </dl>
      ) : null}

      <div
        className="flex shrink-0 items-center justify-between"
        style={{
          padding: 'calc(var(--pb-pad) / 2) var(--pb-pad)',
          borderRadius: 12,
          background: 'var(--pb-primary)',
          color: '#ffffff',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.85)' }}>
          {t('widgets.cart.total')}
        </span>
        <strong className="tabular-nums" style={{ fontSize: 'calc(var(--pb-font-size) * 1.05)' }}>
          {total}
        </strong>
      </div>

      {showAutoPrint ? (
        <div
          className="flex shrink-0 items-center"
          style={{
            gap: 'calc(var(--pb-gap) / 2)',
            padding: '0 calc(var(--pb-pad) / 2)',
            borderRadius: 10,
            background: 'color-mix(in srgb, var(--pb-info) 10%, var(--pb-surface))',
            color: 'var(--pb-info)',
            fontSize: 'calc(var(--pb-font-size) * 0.8)',
          }}
        >
          <Printer aria-hidden style={{ width: 14, height: 14, flexShrink: 0 }} />
          <span className="truncate" style={truncateStyle}>
            {t('widgets.cart.autoPrint')}
          </span>
          <span
            aria-hidden
            className="ms-auto inline-flex shrink-0 items-center"
            style={{
              width: 28,
              height: 16,
              padding: 2,
              borderRadius: 9999,
              background: 'var(--pb-info)',
              justifyContent: 'flex-end',
            }}
          >
            <span className="inline-block" style={{ width: 12, height: 12, borderRadius: 9999, background: '#ffffff' }} />
          </span>
        </div>
      ) : null}

      <div className="grid shrink-0" style={{ gridTemplateColumns: '1fr 1fr', gap: 'calc(var(--pb-gap) / 2)' }}>
        <div style={primaryTargetStyle({ justifyContent: 'center' })}>
          <span className="truncate">{t('widgets.cart.pay')}</span>
        </div>
        <div style={targetStyle({ justifyContent: 'center' })}>
          <span className="truncate">{t('widgets.cart.clear')}</span>
        </div>
      </div>
    </div>
  );
}

/** The preview cart: real lines, totals and actions over the demo state. */
function DemoCart({
  sales,
  showTotals,
  showGlyphs,
  showAutoPrint,
  currency,
  currencyPosition,
}: CartProps & {
  readonly sales: SalesView;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { totals, cart, autoPrint, dispatch } = sales;
  const heldCount = sales.heldCount;
  const receipt = sales.lastReceipt;
  const receiptOpen = sales.receiptOpen;
  const empty = cart.length === 0;

  const money = (cents: number) => formatCents(cents, currency, currencyPosition);

  // Each payment button carries its method: before, this ticket had one button and every
  // sale was recorded as cash.
  function checkout(method: 'cash' | 'card') {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    dispatch({ type: 'pay/checkout', time, method });
  }

  return (
    <div
      aria-label={t('widgets.cart.name')}
      style={{ ...cardStyle(), display: 'flex', minWidth: 0, flexDirection: 'column', gap: 'var(--pb-gap)', height: '100%', overflow: 'hidden' }}
    >
      <div className="flex min-w-0 shrink-0 items-center" style={{ gap: 'calc(var(--pb-gap) / 2)' }}>
        <ShoppingCart aria-hidden style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-muted)' }} />
        <span className="truncate" style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.9)' }}>
          {t('widgets.cart.title')}
        </span>
        <button
          type="button"
          data-testid="cart-waiting"
          title={empty && heldCount > 0 ? t('widgets.cart.recall') : t('widgets.cart.hold')}
          disabled={empty && heldCount === 0}
          onClick={() => dispatch({ type: empty ? 'cart/recall' : 'cart/hold' })}
          className="ms-auto inline-flex shrink-0 items-center"
          style={{
            gap: 4,
            padding: '1px 8px',
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--pb-warning) 16%, var(--pb-surface))',
            color: 'var(--pb-warning)',
            fontSize: 'calc(var(--pb-font-size) * 0.7)',
            fontWeight: 500,
            border: 'none',
            cursor: empty && heldCount === 0 ? 'default' : 'pointer',
            fontFamily: 'inherit',
          }}
        >
          {t('widgets.cart.waiting')}
          {heldCount > 0 ? (
            <span
              data-testid="cart-held-count"
              style={{
                minWidth: 16,
                borderRadius: 9999,
                background: 'var(--pb-warning)',
                color: '#ffffff',
                textAlign: 'center',
                lineHeight: '16px',
              }}
            >
              {heldCount}
            </span>
          ) : null}
        </button>
      </div>

      {empty ? (
        <div
          data-testid="cart-empty"
          className="flex min-h-0 flex-1 flex-col items-center justify-center text-center"
          style={{ gap: 4, color: 'var(--pb-muted)' }}
        >
          <ShoppingCart aria-hidden style={{ width: 32, height: 32, opacity: 0.5 }} />
          <span style={truncateStyle}>{t('widgets.cart.empty')}</span>
          <span style={{ ...mutedTextStyle(), fontSize: 'calc(var(--pb-font-size) * 0.8)' }}>
            {t('widgets.cart.emptyHint')}
          </span>
        </div>
      ) : (
        <ul
          className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-hidden p-0"
          style={{ margin: 0, padding: 0 }}
        >
          {cart.map((line) => (
            <li
              key={line.productId}
              data-testid={`cart-line-${line.productId}`}
              className="flex min-w-0 items-center"
              style={{ gap: 'calc(var(--pb-gap) / 2)' }}
            >
              {showGlyphs ? (
                <span aria-hidden style={{ flexShrink: 0 }}>
                  {line.emoji}
                </span>
              ) : null}
              {line.unit ? (
                <MeasureButton text={quantityText(line.quantity, line.unit)} name={line.name} height={32} onClick={() => dispatch({ type: 'cart/inc', productId: line.productId })} />
              ) : (
              <span className="inline-flex shrink-0 items-center" style={{ gap: 2 }}>
                <button
                  type="button"
                  aria-label={t('widgets.cart.decrease')}
                  onClick={() => dispatch({ type: 'cart/dec', productId: line.productId })}
                  style={stepperButtonStyle}
                >
                  <Minus aria-hidden style={{ width: 12, height: 12 }} />
                </button>
                <Badge>{line.quantity}</Badge>
                <button
                  type="button"
                  aria-label={t('widgets.cart.increase')}
                  onClick={() => dispatch({ type: 'cart/inc', productId: line.productId })}
                  style={stepperButtonStyle}
                >
                  <Plus aria-hidden style={{ width: 12, height: 12 }} />
                </button>
              </span>
              )}
              <span className="min-w-0 flex-1" style={truncateStyle}>
                {line.name}
                <LineDetail detail={line.detail} />
              </span>
              <span className="shrink-0" style={mutedTextStyle(truncateStyle)}>
                {figures(`${money(line.unitPriceCents)}${perUnit(line.unit)}`)}
              </span>
              <button
                type="button"
                data-testid={`cart-remove-${line.productId}`}
                aria-label={t('widgets.cart.removeLine')}
                onClick={() => dispatch({ type: 'cart/remove', productId: line.productId })}
                style={{ border: 'none', background: 'none', padding: 0, color: 'var(--pb-danger)', cursor: 'pointer' }}
              >
                <Trash2 aria-hidden style={{ width: 14, height: 14 }} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {showTotals ? (
        <dl
          className="shrink-0"
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'auto auto',
            gap: 'calc(var(--pb-gap) / 2) var(--pb-gap)',
            justifyContent: 'space-between',
          }}
        >
          <dt style={mutedTextStyle()}>{t('widgets.cart.subtotal')}</dt>
          <dd style={{ margin: 0, textAlign: 'end' }}>{money(totals.subtotalCents)}</dd>
          {totals.discountCents > 0 ? (
            <>
              <dt data-testid="cart-discount" style={mutedTextStyle()}>
                {t('widgets.cart.discount')}
              </dt>
              <dd style={{ margin: 0, textAlign: 'end' }}>{figures(`-${money(totals.discountCents)}`)}</dd>
            </>
          ) : null}
          <dt style={mutedTextStyle()}>{t('widgets.cart.tax')}</dt>
          <dd style={{ margin: 0, textAlign: 'end' }}>{money(totals.taxCents)}</dd>
        </dl>
      ) : null}

      <div
        className="flex shrink-0 items-center justify-between"
        style={{
          padding: 'calc(var(--pb-pad) / 2) var(--pb-pad)',
          borderRadius: 12,
          background: 'var(--pb-primary)',
          color: '#ffffff',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.85)' }}>
          {t('widgets.cart.total')}
        </span>
        <strong data-testid="cart-total" className="tabular-nums" style={{ fontSize: 'calc(var(--pb-font-size) * 1.05)' }}>
          {money(totals.totalCents)}
        </strong>
      </div>

      {showAutoPrint ? (
        <button
          type="button"
          data-testid="cart-auto-print"
          aria-pressed={autoPrint}
          onClick={() => dispatch({ type: 'cart/setAutoPrint', value: !autoPrint })}
          className="flex shrink-0 items-center"
          style={{
            gap: 'calc(var(--pb-gap) / 2)',
            padding: '0 calc(var(--pb-pad) / 2)',
            borderRadius: 10,
            border: 'none',
            background: 'color-mix(in srgb, var(--pb-info) 10%, var(--pb-surface))',
            color: 'var(--pb-info)',
            fontSize: 'calc(var(--pb-font-size) * 0.8)',
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          <Printer aria-hidden style={{ width: 14, height: 14, flexShrink: 0 }} />
          <span className="truncate" style={truncateStyle}>
            {t('widgets.cart.autoPrint')}
          </span>
          <span
            aria-hidden
            className="ms-auto inline-flex shrink-0 items-center"
            style={{
              width: 28,
              height: 16,
              padding: 2,
              borderRadius: 9999,
              background: autoPrint ? 'var(--pb-info)' : 'var(--pb-border)',
              justifyContent: autoPrint ? 'flex-end' : 'flex-start',
            }}
          >
            <span className="inline-block" style={{ width: 12, height: 12, borderRadius: 9999, background: '#ffffff' }} />
          </span>
        </button>
      ) : null}

      <div
        className="grid shrink-0"
        role="group"
        aria-label={t('widgets.cart.pay')}
        style={{ gridTemplateColumns: '1fr 1fr 1fr', gap: 'calc(var(--pb-gap) / 2)' }}
      >
        {(['cash', 'card'] as const).map((method) => (
          <button
            key={method}
            type="button"
            data-testid={method === 'cash' ? 'cart-pay' : 'cart-pay-card'}
            disabled={empty}
            onClick={() => checkout(method)}
            style={{
              ...primaryTargetStyle({ justifyContent: 'center' }),
              border: 'none',
              cursor: empty ? 'not-allowed' : 'pointer',
              opacity: empty ? 0.6 : 1,
              fontFamily: 'inherit',
            }}
          >
            <span className="truncate">{t(method === 'cash' ? 'widgets.variants.comptoirCash' : 'widgets.variants.comptoirCard')}</span>
          </button>
        ))}
        <button
          type="button"
          data-testid="cart-clear"
          onClick={() => dispatch({ type: 'cart/clear' })}
          style={{
            ...targetStyle({ justifyContent: 'center' }),
            border: '1px solid var(--pb-border)',
            background: 'transparent',
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          <span className="truncate">{t('widgets.cart.clear')}</span>
        </button>
      </div>

      <ReceiptDialog
        open={receiptOpen}
        receipt={receipt}
        onClose={() => dispatch({ type: 'receipt/close' })}
        currency={currency}
        currencyPosition={currencyPosition}
      />
    </div>
  );
}

/** The receipt's label for each payment method. */
const RECEIPT_METHOD_KEYS: Readonly<Record<DemoPaymentMethod, string>> = {
  cash: 'widgets.cart.receipt.cash',
  card: 'widgets.cart.receipt.card',
  other: 'widgets.cart.receipt.other',
};

const stepperButtonStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 18,
  height: 18,
  borderRadius: 6,
  border: '1px solid var(--pb-border)',
  background: 'var(--pb-surface)',
  color: 'var(--pb-text)',
  cursor: 'pointer',
  padding: 0,
};

export function ReceiptDialog({
  open,
  receipt,
  onClose,
  currency,
  currencyPosition,
}: {
  readonly open: boolean;
  readonly receipt: ReturnType<typeof selectLastReceipt>;
  readonly onClose: () => void;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  if (!receipt) return null;
  // What the cashier took off, apart from the promotions named one by one.
  const plainDiscount = (receipt.discountCents ?? 0) - (receipt.offers ?? []).reduce((sum, offer) => sum + offer.cents, 0);
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent data-testid="receipt-dialog">
        <DialogHeader>
          <DialogTitle>
            {t('widgets.cart.receipt.title')} {receipt.receiptNumber ?? receipt.id}
          </DialogTitle>
          <DialogDescription>
            {t('widgets.cart.receipt.time')} {receipt.time} ·{' '}
            {t(RECEIPT_METHOD_KEYS[receipt.method])}
            {receipt.cashier ? ` · ${t('widgets.cart.receipt.cashier')} ${receipt.cashier}` : null}
          </DialogDescription>
        </DialogHeader>
        {receipt.parts ? (
          <p className="text-sm font-medium" data-testid="receipt-parts">
            {t('widgets.cart.receipt.splitInto', {
              times: receipt.parts.length,
              parts: receipt.parts.map((part) => money(part)).join(' + '),
            })}
          </p>
        ) : null}
        <ul className="space-y-1 text-sm">
          {receipt.lines.map((line, index) => (
            <li key={line.productId} className="flex justify-between">
              <span>
                {line.unit ? quantityText(line.quantity, line.unit) : `${line.quantity} ×`} {line.name}
                <LineDetail detail={line.detail} />
              </span>
              <span className="tabular-nums">{money(receipt.lineTotalsCents?.[index] ?? lineCents(line))}</span>
            </li>
          ))}
        </ul>
        {receipt.offers?.map((offer) => (
          <div key={offer.name} className="flex justify-between text-sm" data-testid="receipt-offer">
            <span>{offer.name}</span>
            <span className="tabular-nums">{figures(`−${money(offer.cents)}`)}</span>
          </div>
        ))}
        {plainDiscount > 0 ? (
          <div className="flex justify-between text-sm" data-testid="receipt-discount">
            <span>{t('widgets.cart.receipt.discount')}</span>
            <span className="tabular-nums">{figures(`−${money(plainDiscount)}`)}</span>
          </div>
        ) : null}
        <div className="flex justify-between border-t pt-2 text-sm font-semibold">
          <span>{t('widgets.cart.receipt.total')}</span>
          <span className="tabular-nums" data-testid="receipt-total">{money(receipt.totalCents)}</span>
        </div>
        {receipt.taxCents !== undefined ? (
          <div className="flex justify-between text-xs" data-testid="receipt-tax">
            <span>{t('widgets.cart.receipt.tax')}</span>
            <span className="tabular-nums">{money(receipt.taxCents)}</span>
          </div>
        ) : null}
        {receipt.points ? (
          <p className="text-sm" data-testid="receipt-points">
            {t('widgets.ticketCustomer.receipt', { name: receipt.points.name, gained: receipt.points.gained, balance: receipt.points.balance })}
          </p>
        ) : null}
        {receipt.receivedCents !== undefined && receipt.receivedCents !== null ? (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between" data-testid="receipt-received">
              <span>{t('widgets.cart.receipt.received')}</span>
              <span className="tabular-nums">{money(receipt.receivedCents)}</span>
            </div>
            <div className="flex justify-between font-semibold" data-testid="receipt-change">
              <span>{t('widgets.cart.receipt.change')}</span>
              <span className="tabular-nums">{money(receipt.changeCents ?? 0)}</span>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
