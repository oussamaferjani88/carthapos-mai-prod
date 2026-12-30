import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChefHat, Minus, Pencil, Plus, Split, StickyNote } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales } from '../salesData';
import { useShopFeatures } from '../shopFeatures';
import { TICKET_DEFAULTS } from '../ticketOptions';
import { DEMO_TABLE } from '../../demo/demoData';
import { formatCents, withCurrency } from '../../demo/money';
import { articlesOf, lineCents, quantityText, roundQuantity } from '../../demo/quantity';
import { MOCK_CART_SUBTOTAL, MOCK_CART_TAX, MOCK_CART_TOTAL } from '../mockData';
import { useSampleShop } from '../tradeSamples';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { ReceiptDialog, type CartProps } from '../Cart';
import { LineDetail } from '../LineDetail';
import { MeasureButton } from '../MeasureButton';
import { NoteDialog, TableDialog } from './ServiceDialogs';
import { clockTime, COURSE_KEYS, COURSES, courseOf, SERVICE_COLORS, type Course } from './service';

interface OrderLine {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly course: Course;
  readonly quantity: number;
  /** Sold by measure: « kg ». */
  readonly measure?: string;
  /** Units already sent to the kitchen. */
  readonly sent: number;
  readonly note: string;
  readonly amount: string;
}

/** The static (no demo) order: the mock cart, its first line already sent. */
const MOCK_COURSES: Readonly<Record<string, Course>> = { p1: 'drinks', p13: 'mains', p12: 'desserts' };

/** A control the POS cannot honour (split bill, send before payment): shown, never faked. */

/** Under this height (px) the ticket has no room for its two rows of buttons and its dishes. */
const SHORT_TICKET = 340;

/**
 * `cart` / `order`: a restaurant order.
 *
 * A header with the table and its covers (tap to change them), the lines grouped
 * by course (Entrées / Plats / Desserts / Boissons) with big steppers, a tick on
 * what the kitchen already has and a note line per dish, the totals, then three
 * big buttons: "Envoyer en cuisine" (`order/sendToKitchen`), "Diviser"
 * (`pay/split`, two equal payments), and the payment: "Espèces" or "Carte" (`pay/checkout`
 * with its method; one button alone recorded every sale as cash). Stock,
 * receipts and the dashboard follow the same demo rules as every cart.
 */
export function CartOrder({ options = TICKET_DEFAULTS, currency, currencyPosition }: CartProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const features = useShopFeatures(sales);
  const canSend = features.sendToKitchen;
  const canSplit = features.splitBill;
  // On a small till the height goes to the dishes: every button on one row, the total alone.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [short, setShort] = useState(false);
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setShort(box.clientHeight > 0 && box.clientHeight < SHORT_TICKET));
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  const [tableOpen, setTableOpen] = useState(false);
  const [noteFor, setNoteFor] = useState<OrderLine | null>(null);
  const money = (cents: number) => formatCents(cents, currency, currencyPosition);
  const amount = (value: string) => (withCurrency(String(value), currency, currencyPosition));

  const lines: readonly OrderLine[] = sales
    ? sales.cart.map((line) => ({
        id: line.productId,
        name: line.name,
        detail: line.detail,
        course: courseOf(sales.products.find((product) => product.id === line.productId.split('~')[0])?.category),
        quantity: line.quantity,
        measure: line.unit,
        sent: line.sent ?? 0,
        note: line.note ?? '',
        amount: money(lineCents(line)),
      }))
    : samples.cart.map((line, index) => ({
        id: line.id,
        name: line.name,
        course: MOCK_COURSES[line.id] ?? 'mains',
        quantity: line.quantity,
        sent: index === 0 ? line.quantity : 0,
        note: '',
        amount: amount((Number(line.price) * line.quantity).toFixed(2)),
      }));
  const table = sales ? sales.table : DEMO_TABLE;
  const hasTables = features.tables !== false && options.showTable && (Boolean(table.number) || (sales?.order?.type ?? 'dine_in') === 'dine_in');
  const totals = sales
    ? (() => {
        const value = sales.totals;
        return {
          subtotal: money(value.subtotalCents),
          discount: value.discountCents > 0 ? money(value.discountCents) : null,
          tax: money(value.taxCents),
          total: money(value.totalCents),
        };
      })()
    : { subtotal: amount(MOCK_CART_SUBTOTAL), discount: null, tax: amount(MOCK_CART_TAX), total: amount(MOCK_CART_TOTAL) };
  const empty = lines.length === 0;
  const disabled = Boolean(sales) && empty;
  const act = (action: () => void) => (sales ? action : undefined);

  const stepper = {
    width: 36,
    height: 36,
    borderRadius: 10,
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: sales ? 'pointer' : 'default',
  } as const;
  const bigButton = (background: string) =>
    ({
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minWidth: 0,
      borderRadius: 'var(--pb-radius)',
      border: 'none',
      background,
      color: '#FFFFFF',
      fontWeight: 800,
      fontFamily: 'inherit',
      cursor: disabled || !sales ? 'default' : 'pointer',
      opacity: disabled ? 0.5 : 1,
    }) as const;

  return (
    <div
      ref={setBox}
      data-short={short || undefined}
      aria-label={t('widgets.cart.name')}
      data-pb-variant="order"
      style={{ ...cardStyle({ padding: 12 }), display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      {hasTables ? (
        <button
          type="button"
          data-testid="order-table"
          onClick={act(() => (sales?.onPickTable ? sales.onPickTable() : setTableOpen(true)))}
          className="flex shrink-0 items-center justify-between text-start"
          style={{
            gap: 8,
            padding: '6px 10px',
            borderRadius: 'var(--pb-radius)',
            border: 'none',
            background: 'var(--pb-text)',
            color: 'var(--pb-surface)',
            fontFamily: 'inherit',
            cursor: sales ? 'pointer' : 'default',
          }}
        >
          <strong style={{ ...truncateStyle, fontSize: 17 }}>
            {table.number
              ? table.covers
                ? t('widgets.variants.tableCovers', { table: table.number, count: table.covers })
                : t('widgets.variants.comptoirTable', { table: table.number })
              : t(sales?.onPickTable ? 'widgets.variants.chooseTable' : 'widgets.variants.comptoirTakeaway')}
          </strong>
          <Pencil aria-hidden style={{ width: 15, height: 15, flexShrink: 0 }} />
        </button>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" style={{ gap: 6 }} data-testid="order-lines">
        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 4 }}>
            <span style={{ fontWeight: 700 }}>{t('widgets.cart.empty')}</span>
            <span style={mutedTextStyle({ fontSize: 13 })}>{t('widgets.cart.emptyHint')}</span>
          </div>
        ) : (
          COURSES.filter((course) => lines.some((line) => line.course === course)).map((course) => (
            <section key={course} aria-label={t(COURSE_KEYS[course])} data-testid={`order-course-${course}`}>
              <h3
                className={short ? 'sr-only' : undefined}
                style={{
                  margin: '2px 0 4px',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--pb-muted)',
                }}
              >
                {t(COURSE_KEYS[course])}
              </h3>
              <ul className="m-0 flex list-none flex-col p-0" style={{ gap: 6 }}>
                {lines
                  .filter((line) => line.course === course)
                  .map((line) => {
                    const pending = articlesOf(Math.max(0, roundQuantity(line.quantity - line.sent)), line.measure);
                    return (
                      <li key={line.id} data-testid={`order-line-${line.id}`} className="flex min-w-0 flex-col" style={{ gap: 2 }}>
                        <div className="flex min-w-0 items-center" style={{ gap: 6 }}>
                          <span className="flex min-w-0 flex-1 items-center" style={{ gap: 6 }}>
                            {line.sent > 0 ? (
                              <span
                                role="img"
                                aria-label={t('widgets.variants.sent')}
                                data-testid={`order-sent-${line.id}`}
                                className="inline-flex shrink-0 items-center justify-center"
                                style={{ width: 20, height: 20, borderRadius: 999, background: SERVICE_COLORS.pay, color: '#FFFFFF' }}
                              >
                                <Check aria-hidden style={{ width: 13, height: 13 }} />
                              </span>
                            ) : null}
                            <span className="flex min-w-0 flex-col">
                              <span style={{ ...truncateStyle, fontWeight: 700, fontSize: 15 }}>{line.name}</span>
                              <LineDetail detail={line.detail} />
                              <span className="flex min-w-0 items-center" style={{ gap: 6 }}>
                                <span className="shrink-0 tabular-nums" style={mutedTextStyle({ fontSize: 12 })}>
                                  {line.amount}
                                  {line.sent > 0 && pending > 0 ? ` · ${t('widgets.variants.toSend', { count: pending })}` : ''}
                                </span>
                                <NoteButton line={line} onOpen={act(() => setNoteFor(line))} />
                              </span>
                            </span>
                          </span>
                          {line.measure ? (
                            <MeasureButton text={quantityText(line.quantity, line.measure)} name={line.name} onClick={act(() => sales!.dispatch({ type: 'cart/inc', productId: line.id }))} />
                          ) : (<>
                          <button
                            type="button"
                            aria-label={`${t('widgets.cart.decrease')} — ${line.name}`}
                            style={stepper}
                            onClick={act(() => sales!.dispatch({ type: 'cart/dec', productId: line.id }))}
                          >
                            <Minus aria-hidden style={{ width: 16, height: 16 }} />
                          </button>
                          <span className="tabular-nums" style={{ minWidth: 22, textAlign: 'center', fontWeight: 800, fontSize: 17 }}>
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`${t('widgets.cart.increase')} — ${line.name}`}
                            data-testid={`order-inc-${line.id}`}
                            style={stepper}
                            onClick={act(() => sales!.dispatch({ type: 'cart/inc', productId: line.id }))}
                          >
                            <Plus aria-hidden style={{ width: 16, height: 16 }} />
                          </button>
                          </>)}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="shrink-0" style={{ borderTop: '1px solid var(--pb-border)', paddingTop: 8, display: 'grid', gap: 2 }}>
        <div className={short ? 'hidden' : 'flex flex-wrap justify-between tabular-nums'} style={{ ...mutedTextStyle({ fontSize: 13 }), columnGap: 12 }}>
          <span>{t('widgets.cart.subtotal')} {totals.subtotal}</span>
          <span>{t('widgets.cart.tax')} {totals.tax}</span>
        </div>
        {totals.discount ? (
          <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 13 })}>
            <span>{t('widgets.variants.discount')}</span>
            <span>−{totals.discount}</span>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between tabular-nums" style={{ fontSize: 22, fontWeight: 800 }}>
          <span style={{ fontSize: 15 }}>{t('widgets.cart.total')}</span>
          <span data-testid="order-total">{totals.total}</span>
        </div>
      </div>

      <div className={short ? 'flex shrink-0' : 'flex shrink-0 flex-col'} style={{ gap: 8 }}>
      {canSend || canSplit ? (
        <div className={short ? 'flex min-w-0 flex-1' : 'flex'} style={{ gap: 8 }}>
          {canSend ? (
            <button
              type="button"
              data-testid="order-send"
              disabled={disabled}
              onClick={act(() => sales!.dispatch({ type: 'order/sendToKitchen' }))}
              style={{ ...bigButton(SERVICE_COLORS.kitchen), flex: 1, minWidth: 0, height: short ? 46 : 48, fontSize: short ? 13 : 14 }}
            >
              {short ? null : <ChefHat aria-hidden style={{ width: 18, height: 18, flexShrink: 0 }} />}
              <span style={short ? { lineHeight: 1.15 } : truncateStyle}>{t('widgets.variants.sendToKitchen')}</span>
            </button>
          ) : null}
          {canSplit ? (
            <button
              type="button"
              data-testid="order-split"
              disabled={disabled}
              onClick={act(() => sales!.dispatch({ type: 'pay/split', time: clockTime(), parts: 2 }))}
              style={{ ...bigButton(SERVICE_COLORS.split), flex: 1, minWidth: 0, height: short ? 46 : 48, fontSize: 14 }}
            >
              <Split aria-hidden style={{ width: 18, height: 18, flexShrink: 0 }} />
              <span style={truncateStyle}>{t('widgets.variants.split')}</span>
            </button>
          ) : null}
        </div>
      ) : null}
      <div className={short ? 'grid min-w-0 flex-[1.5] grid-cols-2' : 'grid grid-cols-2'} style={{ gap: 8 }} role="group" aria-label={t('widgets.variants.payTotal', { total: totals.total })}>
        {(['cash', 'card'] as const).map((method) => (
          <button
            key={method}
            type="button"
            data-testid={method === 'cash' ? 'order-pay' : 'order-pay-card'}
            disabled={disabled}
            onClick={act(() => sales!.dispatch({ type: 'pay/checkout', time: clockTime(), method }))}
            style={{ ...bigButton(SERVICE_COLORS.pay), height: short ? 46 : 56, fontSize: short ? 15 : 18 }}
          >
            <span style={truncateStyle}>{t(method === 'cash' ? 'widgets.variants.comptoirCash' : 'widgets.variants.comptoirCard')}</span>
          </button>
        ))}
      </div>
      </div>

      {sales ? (
        <>
          <TableDialog
            open={tableOpen}
            onOpenChange={setTableOpen}
            table={table}
            onSave={(number, covers) => sales.dispatch({ type: 'order/setTable', table: number, covers })}
          />
          <NoteDialog
            open={noteFor !== null}
            onOpenChange={(open) => {
              if (!open) setNoteFor(null);
            }}
            itemName={noteFor?.name ?? ''}
            note={noteFor?.note ?? ''}
            onSave={(note) => {
              if (noteFor) sales.dispatch({ type: 'cart/setNote', productId: noteFor.id, note });
            }}
          />
          <ReceiptDialog
            open={sales.receiptOpen}
            receipt={sales.lastReceipt}
            onClose={() => sales.dispatch({ type: 'receipt/close' })}
            currency={currency}
            currencyPosition={currencyPosition}
          />
        </>
      ) : null}
    </div>
  );
}

/** The line's kitchen note, or "Ajouter une note"; opens the note dialog. */
function NoteButton({ line, onOpen }: { readonly line: OrderLine; readonly onOpen?: () => void }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  return (
    <button
      type="button"
      data-testid={`order-note-${line.id}`}
      onClick={onOpen}
      className="inline-flex min-w-0 items-center text-start"
      style={{
        gap: 4,
        padding: 0,
        border: 'none',
        background: 'transparent',
        color: line.note ? 'var(--pb-text)' : 'var(--pb-muted)',
        fontSize: 12,
        fontStyle: line.note ? 'italic' : 'normal',
        fontFamily: 'inherit',
        cursor: onOpen ? 'pointer' : 'default',
      }}
    >
      <StickyNote aria-hidden style={{ width: 12, height: 12, flexShrink: 0 }} />
      <span style={truncateStyle}>{line.note || t('widgets.variants.addNote')}</span>
    </button>
  );
}
