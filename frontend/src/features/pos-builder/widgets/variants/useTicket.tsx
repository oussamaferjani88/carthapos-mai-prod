import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { DEMO_TABLE } from '../../demo/demoData';
import { figures, formatCents, withCurrency } from '../../demo/money';
import { articlesOf, lineCents, perUnit } from '../../demo/quantity';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { ReceiptDialog, type CartProps } from '../Cart';
import { MOCK_CART_TAX, MOCK_CART_TOTAL } from '../mockData';
import { useSales, type ProductImage } from '../salesData';
import { useSampleImages } from '../sampleImages';
import { useShopFeatures } from '../shopFeatures';
import { TICKET_DEFAULTS } from '../ticketOptions';
import { useSampleShop } from '../tradeSamples';
import { HOUSE_DISCOUNT_PERCENT, toggleHouseDiscount } from './padActions';
import { clockTime } from './service';
import { TableDialog } from './ServiceDialogs';

export interface TicketLine {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly quantity: number;
  /** Sold by measure: « kg ». */
  readonly measure?: string;
  /** The unit price, « 2.40/kg ». */
  readonly unit: string;
  readonly amount: string;
  readonly category: string;
  readonly image: ProductImage | null;
}

const PAYMENTS = ['cash', 'card', 'other'] as const;
export type TicketPayment = (typeof PAYMENTS)[number];
const PAYMENT_LABELS = {
  cash: 'widgets.variants.comptoirCash',
  card: 'widgets.variants.comptoirCard',
  other: 'widgets.variants.comptoirOther',
} as const;

/**
 * Everything a ticket shows and does, whatever its drawing: its lines, its totals, the
 * payments and buttons chosen in the « Ticket » settings, its table. Without a till (the
 * editing canvas) every action is undefined and the figures are the sample's.
 */
export function useTicket({ currency, currencyPosition, options = TICKET_DEFAULTS }: CartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sampleImages = useSampleImages();
  const sales = useSales();
  const [tableOpen, setTableOpen] = useState(false);
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);
  const amount = (value: string) => withCurrency(String(value), currency, currencyPosition);

  const lines: readonly TicketLine[] = sales
    ? sales.cart.map((line) => {
        const base = line.productId.split('~')[0]!;
        const product = sales.products.find((entry) => entry.id === (line.itemId ?? base)) ?? sales.products.find((entry) => entry.id === base);
        return {
          id: line.productId,
          name: line.name,
          detail: line.detail,
          quantity: line.quantity,
          measure: line.unit,
          unit: figures(`${money(line.unitPriceCents)}${perUnit(line.unit)}`),
          amount: money(lineCents(line)),
          category: product?.category ?? '',
          image: sales.images?.[base] ?? (line.itemId ? sales.images?.[line.itemId] : undefined) ?? sampleImages(product?.name ?? line.name),
        };
      })
    : samples.cart.map((line) => ({
        id: line.id,
        name: line.name,
        quantity: line.quantity,
        unit: amount(line.price),
        amount: amount((Number(line.price) * line.quantity).toFixed(2)),
        category: samples.products.find((product) => product.id === line.id)?.category ?? '',
        image: sampleImages(samples.products.find((product) => product.id === line.id)?.name ?? line.name),
      }));

  const table = sales ? sales.table : DEMO_TABLE;
  const hasTables = useShopFeatures(sales).tables !== false && options.showTable && (Boolean(table.number) || (sales?.order?.type ?? 'dine_in') === 'dine_in');
  const totals = sales
    ? {
        discount: sales.totals.discountCents > 0 ? money(sales.totals.discountCents) : null,
        tax: money(sales.totals.taxCents),
        total: money(sales.totals.totalCents),
      }
    : { discount: null, tax: amount(MOCK_CART_TAX), total: amount(MOCK_CART_TOTAL) };
  const empty = lines.length === 0;
  const act = (action: () => void) => (sales ? action : undefined);
  const send = (type: 'cart/inc' | 'cart/dec', id: string) => act(() => sales!.dispatch({ type, productId: id }));

  const payments = PAYMENTS.filter((method) => ({ cash: options.payCash, card: options.payCard, other: options.payOther })[method]).map((method) => ({
    method,
    label: t(PAYMENT_LABELS[method]),
    pay: act(() => sales!.dispatch({ type: 'pay/checkout', time: clockTime(), method })),
  }));
  const actions = [
    {
      id: 'discount',
      on: options.btnDiscount,
      label: t('widgets.variants.discount'),
      pressed: sales ? Boolean(sales.discount) : undefined,
      run: () => {
        const on = toggleHouseDiscount(sales!.discount, sales!.dispatch);
        toast(on ? t('widgets.variants.discountOn', { percent: HOUSE_DISCOUNT_PERCENT }) : t('widgets.variants.discountOff'));
      },
    },
    { id: 'hold', on: options.btnHold, label: t('widgets.variants.comptoirHold'), pressed: undefined, run: () => sales!.dispatch({ type: 'cart/hold' }) },
    { id: 'clear', on: options.btnClear, label: t('widgets.variants.comptoirClear'), pressed: undefined, run: () => sales!.dispatch({ type: 'cart/clear' }) },
  ]
    .filter((action) => action.on)
    .map(({ id, label, pressed, run }) => ({ id, label, pressed, run: act(run) }));

  const dialogs: ReactNode = sales ? (
    <>
      <TableDialog open={tableOpen} onOpenChange={setTableOpen} table={table} onSave={(number, covers) => sales.dispatch({ type: 'order/setTable', table: number, covers })} />
      <ReceiptDialog open={sales.receiptOpen} receipt={sales.lastReceipt} onClose={() => sales.dispatch({ type: 'receipt/close' })} currency={currency} currencyPosition={currencyPosition} />
    </>
  ) : null;

  return {
    live: Boolean(sales),
    lines,
    empty,
    /** The pay buttons and the actions wait for a first product. */
    disabled: Boolean(sales) && empty,
    count: lines.reduce((sum, line) => sum + articlesOf(line.quantity, line.measure), 0),
    number: sales?.nextTicketNumber,
    totals,
    showVat: options.showVat,
    hasTables,
    tableLabel: table.number
      ? t('widgets.variants.comptoirTable', { table: table.number })
      : t(sales?.onPickTable ? 'widgets.variants.chooseTable' : 'widgets.variants.comptoirTakeaway'),
    pickTable: act(() => (sales?.onPickTable ? sales.onPickTable() : setTableOpen(true))),
    inc: (id: string) => send('cart/inc', id),
    dec: (id: string) => send('cart/dec', id),
    payments,
    actions,
    dialogs,
  };
}
