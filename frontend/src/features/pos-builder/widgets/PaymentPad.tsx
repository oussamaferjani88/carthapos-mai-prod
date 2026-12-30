import { useState } from 'react';
import { Calculator } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales } from './salesData';
import { selectRegister, selectSales } from '../demo/demoState';
import { formatCents } from '../demo/money';
import { MOCK_CART_TOTAL } from './mockData';
import { keyHeightFor, quickActionsFit } from './paymentPadLayout';
import { quickActionTextColor, quickActionsFor } from './paymentPadActions';
import { useShopFeatures } from './shopFeatures';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { useMeasuredBox } from './useMeasuredBox';

/**
 * `payment-pad` — the "Pavé numérique" card.
 *
 * ONE card, top to bottom: a header, the 2-column quick-action block, then a
 * bottom-aligned keypad (display, blue operator row, grey digit block, red `C`).
 * This is the reference POS's single-card composition (`FIDELITY_SPEC.md` §D.1b,
 * `POSSales.tsx:461-585`); the standalone `quick-actions` widget still exists, but
 * the payment pad draws its own copy so a designer can drop the card on its own.
 *
 * Degradation is ordered: the quick-action block is dropped FIRST when the measured
 * card is too short (`quickActionsFit`), then the key heights shrink toward the 36px
 * touch floor (`keyHeightFor`). The display, the operator row and the digits are what
 * settle a ticket, so they are the last things to give up space.
 *
 * IN PREVIEW the keys are real buttons that drive the demo's integer-safe
 * calculator, and the quick actions act: History lists the day's sales, Till shows
 * the register, Customer opens the till's own choice (the demo has none to choose). With no demo mounted the
 * keys are static `div`s exactly as before.
 */
export interface PaymentPadProps {
  /** Columns in the quick-action grid. */
  readonly columns: number;
  /** Show the keypad display (the amount being tendered). */
  readonly showTotal: boolean;
  /** Override the card heading; falls back to the locale copy. */
  readonly title: string;
  /** Draw the quick-action block above the keypad. */
  readonly quickActions: boolean;
  /** Draw the blue `× + − ÷` operator row. */
  readonly showOperators: boolean;
  /** The shop's currency (design tokens), for the history and till amounts. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

const OPERATORS = ['×', '+', '−', '÷'] as const;
const DIGITS = ['7', '8', '9', '4', '5', '6', '1', '2', '3'] as const;

export function PaymentPad({
  columns,
  showTotal,
  title,
  quickActions,
  showOperators,
  currency = 'TND',
  currencyPosition = 'after',
}: PaymentPadProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const sales = useSales();
  const features = useShopFeatures(sales);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tillOpen, setTillOpen] = useState(false);

  const safeColumns = Math.max(1, Math.min(4, Math.round(columns)));
  const { ref: rootRef, height } = useMeasuredBox<HTMLDivElement>();
  const { ref: keypadRef, height: keypadHeight } = useMeasuredBox<HTMLDivElement>();

  const showQuickActions = quickActions && quickActionsFit(height);
  const keyHeight = keyHeightFor(keypadHeight);

  const keyBase = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: keyHeight,
    borderRadius: 10,
    fontFamily: 'var(--pb-font)',
    fontWeight: 700,
    borderWidth: 1,
    borderStyle: 'solid',
  } as const;

  return (
    <div
      ref={rootRef}
      aria-label={t('widgets.paymentPad.name')}
      style={{ ...cardStyle(), display: 'flex', minWidth: 0, flexDirection: 'column', gap: 'var(--pb-gap)', height: '100%', overflow: 'hidden' }}
    >
      <div className="flex shrink-0 items-center" style={{ gap: 'calc(var(--pb-gap) / 2)' }}>
        <Calculator aria-hidden style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-muted)' }} />
        <span className="truncate" style={{ fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.9)' }}>
          {title.trim() || t('widgets.paymentPad.title')}
        </span>
      </div>

      {showQuickActions ? (
        <div
          data-testid="payment-pad-quick-actions"
          className="grid shrink-0"
          style={{
            gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))`,
            gap: 'calc(var(--pb-gap) / 2)',
          }}
        >
          {quickActionsFor(sales, features).map((action) => {
            const Icon = action.icon;
            const onClick = sales
              ? () => {
                  if (action.id === 'history') setHistoryOpen(true);
                  else if (action.id === 'till') setTillOpen(true);
                  else if (sales.customerActions) sales.customerActions.choose();
                  else toast(t('demo.clientNone'));
                }
              : undefined;
            const common = {
              style: {
                minHeight: 44,
                gap: 2,
                borderRadius: 10,
                padding: '2px',
                background: `color-mix(in srgb, var(${action.token}) 12%, var(--pb-surface))`,
                border: `1px solid color-mix(in srgb, var(${action.token}) 28%, var(--pb-surface))`,
                color: quickActionTextColor(action.token),
                fontSize: 'calc(var(--pb-font-size) * 0.72)',
                fontWeight: 500,
              },
            } as const;
            const content = (
              <>
                <Icon aria-hidden style={{ width: 16, height: 16 }} />
                <span className="w-full truncate text-center" style={truncateStyle}>
                  {t(action.labelKey)}
                </span>
              </>
            );
            return onClick ? (
              <button
                key={action.id}
                type="button"
                data-testid={`payment-pad-quick-${action.id}`}
                onClick={onClick}
                className="flex min-w-0 cursor-pointer flex-col items-center justify-center"
                {...common}
              >
                {content}
              </button>
            ) : (
              <div
                key={action.id}
                className="flex min-w-0 flex-col items-center justify-center"
                {...common}
              >
                {content}
              </div>
            );
          })}
        </div>
      ) : null}

      <div
        ref={keypadRef}
        className="flex min-h-0 flex-1 flex-col justify-end"
        style={{ gap: 6 }}
      >
        {showTotal ? (
          <div
            data-testid="payment-pad-display"
            className="flex shrink-0 items-center justify-end tabular-nums"
            style={{
              height: 32,
              padding: '0 calc(var(--pb-pad) / 2)',
              borderRadius: 10,
              border: '1px solid var(--pb-border)',
              background: 'color-mix(in srgb, var(--pb-muted) 8%, var(--pb-surface))',
              ...mutedTextStyle(),
            }}
          >
            {sales
              ? sales.keypadDisplay.error
                ? t('widgets.paymentPad.error')
                : sales.keypadDisplay.text
              : MOCK_CART_TOTAL}
          </div>
        ) : null}

        {showOperators ? (
          <div
            data-testid="payment-pad-operators"
            dir="ltr"
            className="grid shrink-0"
            style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}
          >
            {OPERATORS.map((op) => (
              <PadKey
                key={op}
                label={op}
                demoTarget={sales ? op : undefined}
                onClick={sales ? () => sales.dispatch({ type: 'keypad/press', key: op }) : undefined}
                style={{
                  ...keyBase,
                  background: 'var(--pb-primary)',
                  color: 'var(--pb-on-primary, #FFFFFF)',
                  borderColor: 'var(--pb-primary)',
                  fontSize: 'calc(var(--pb-font-size) * 1.2)',
                }}
              />
            ))}
          </div>
        ) : null}

        <div dir="ltr" className="grid shrink-0" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          {DIGITS.map((digit) => (
            <PadKey
              key={digit}
              label={digit}
              demoTarget={sales ? digit : undefined}
              onClick={sales ? () => sales.dispatch({ type: 'keypad/press', key: digit }) : undefined}
              style={{
                ...keyBase,
                background: 'color-mix(in srgb, var(--pb-muted) 12%, var(--pb-surface))',
                color: 'var(--pb-text)',
                borderColor: 'var(--pb-border)',
                fontSize: 'calc(var(--pb-font-size) * 1.3)',
              }}
            />
          ))}
          <PadKey
            label="0"
            demoTarget={sales ? '0' : undefined}
            onClick={sales ? () => sales.dispatch({ type: 'keypad/press', key: '0' }) : undefined}
            style={{
              ...keyBase,
              background: 'color-mix(in srgb, var(--pb-muted) 12%, var(--pb-surface))',
              color: 'var(--pb-text)',
              borderColor: 'var(--pb-border)',
              fontSize: 'calc(var(--pb-font-size) * 1.3)',
            }}
          />
          <PadKey
            label="."
            demoTarget={sales ? '.' : undefined}
            onClick={sales ? () => sales.dispatch({ type: 'keypad/press', key: '.' }) : undefined}
            style={{
              ...keyBase,
              background: 'color-mix(in srgb, var(--pb-muted) 12%, var(--pb-surface))',
              color: 'var(--pb-text)',
              borderColor: 'var(--pb-border)',
              fontSize: 'calc(var(--pb-font-size) * 1.3)',
            }}
          />
          <PadKey
            label="C"
            demoTarget={sales ? 'C' : undefined}
            onClick={sales ? () => sales.dispatch({ type: 'keypad/press', key: 'C' }) : undefined}
            style={{
              ...keyBase,
              background: 'var(--pb-danger)',
              color: 'var(--pb-on-danger, #ffffff)',
              borderColor: 'var(--pb-danger)',
              fontSize: 'calc(var(--pb-font-size) * 1.3)',
            }}
          />
        </div>
      </div>

      {sales ? (
        <>
          <HistoryDialog
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            sales={sales.sales}
            onRefund={sales.onRefund}
            currency={currency}
            currencyPosition={currencyPosition}
          />
          <TillDialog
            open={tillOpen}
            onOpenChange={setTillOpen}
            register={sales.register}
            currency={currency}
            currencyPosition={currencyPosition}
          />
        </>
      ) : null}
    </div>
  );
}

/** A keypad cell: a live button in preview, a static `div` in the editor. */
function PadKey({
  label,
  style,
  onClick,
  demoTarget,
}: {
  readonly label: string;
  readonly style: React.CSSProperties;
  readonly onClick?: () => void;
  readonly demoTarget?: string;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        data-testid={`payment-pad-key-${demoTarget}`}
        onClick={onClick}
        style={{ ...style, padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}
      >
        {label}
      </button>
    );
  }
  return <div style={style}>{label}</div>;
}

export function HistoryDialog({
  open,
  onOpenChange,
  sales,
  currency = 'TND',
  currencyPosition = 'after',
  onRefund,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly sales: ReturnType<typeof selectSales>;
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
  readonly onRefund?: (receiptNumber: string) => void;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="payment-history-dialog">
        <DialogHeader>
          <DialogTitle>{t('widgets.paymentPad.quickHistory')}</DialogTitle>
          <DialogDescription>{t('widgets.paymentPad.historyBody')}</DialogDescription>
        </DialogHeader>
        {sales.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('widgets.paymentPad.historyEmpty')}</p>
        ) : (
          <ul className="max-h-72 space-y-1 overflow-auto text-sm">
            {sales.map((sale) => (
              <li key={sale.id} className="flex items-center justify-between gap-3">
                <span className="flex-1">
                  {sale.id} · {sale.time}
                </span>
                <span className="tabular-nums">{formatCents(sale.amountCents, currency, currencyPosition)}</span>
                {onRefund ? (
                  <button
                    type="button"
                    data-testid="history-refund"
                    className="rounded-md border px-3 py-2 font-medium"
                    onClick={() => {
                      onOpenChange(false);
                      onRefund(sale.id);
                    }}
                  >
                    {t('widgets.paymentPad.refund')}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function TillDialog({
  open,
  onOpenChange,
  register,
  currency = 'TND',
  currencyPosition = 'after',
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly register: ReturnType<typeof selectRegister>;
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="payment-till-dialog">
        <DialogHeader>
          <DialogTitle>{t('widgets.paymentPad.quickTill')}</DialogTitle>
          <DialogDescription>
            {register.status === 'open' ? t('demo.tillOpen') : t('demo.tillClosed')}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt>{t('demo.tillOpening')}</dt>
          <dd className="text-end tabular-nums">{formatCents(register.openingFloatCents, currency, currencyPosition)}</dd>
          <dt>{t('demo.tillCash')}</dt>
          <dd className="text-end tabular-nums">{formatCents(register.cashCents, currency, currencyPosition)}</dd>
          <dt>{t('demo.tillCard')}</dt>
          <dd className="text-end tabular-nums">{formatCents(register.cardCents, currency, currencyPosition)}</dd>
        </dl>
      </DialogContent>
    </Dialog>
  );
}
