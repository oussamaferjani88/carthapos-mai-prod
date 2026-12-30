import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Minus, Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { quantityText } from '../../demo/quantity';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { CartProps } from '../Cart';
import { LineDetail } from '../LineDetail';
import { MeasureButton } from '../MeasureButton';
import { mutedTextStyle, truncateStyle } from '../styles';
import { FamilyIcon, ProductPhoto } from './productTiles';
import { useTicket, type TicketLine } from './useTicket';

export type CheckLook = 'check' | 'bag' | 'register' | 'counter';

const SOFT = 'color-mix(in srgb, var(--pb-text) 7%, var(--pb-surface))';

/**
 * The bright models' ticket: no card, a hairline beside the page, one filled button.
 * It does exactly what the Comptoir ticket does (same payments, buttons and settings).
 *
 *   check     Mosaïque: lines in one light frame, « Burger × 2 »
 *   bag       Vitrine: each line with its photo, the buttons always in sight
 *   register  Rayon: a wide table (price, quantity, amount) and a total read from afar
 *   counter   Minute: − and + on every line
 *
 * Elsewhere than in `counter`, the line just added (or the one touched) opens its − and +,
 * so the others stay short and a long ticket still fits.
 */
function CartCheck({ look, ...props }: CartProps & { readonly look: CheckLook }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const ticket = useTicket(props);
  const { live, lines, empty, disabled, totals } = ticket;
  const [picked, setPicked] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const last = lines[lines.length - 1]?.id;
  // A new product: its line is the one to see and to correct.
  useEffect(() => {
    setPicked(null);
    const list = listRef.current;
    if (live && list) list.scrollTop = list.scrollHeight;
  }, [lines.length, last, live]);
  const current = lines.some((line) => line.id === picked) ? picked : last;

  const register = look === 'register';
  const actionsShown = look === 'bag' || register || moreOpen;

  const step = (line: TicketLine, side: 'inc' | 'dec') => {
    const Icon = side === 'inc' ? Plus : Minus;
    return (
      <button
        type="button"
        aria-label={`${t(side === 'inc' ? 'widgets.cart.increase' : 'widgets.cart.decrease')} — ${line.name}`}
        data-testid={`check-${side}-${line.id}`}
        onClick={ticket[side](line.id)}
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: 44, height: 40, border: 'none', borderRadius: 'calc(var(--pb-radius) - 2px)', background: SOFT, color: 'var(--pb-text)', cursor: live ? 'pointer' : 'default' }}
      >
        <Icon aria-hidden style={{ width: 18, height: 18 }} />
      </button>
    );
  };
  const steppers = (line: TicketLine) =>
    line.measure ? (
      <MeasureButton text={quantityText(line.quantity, line.measure)} name={line.name} height={40} onClick={ticket.inc(line.id)} />
    ) : (
      <span className="flex shrink-0 items-center">
        {step(line, 'dec')}
        <span className="tabular-nums" style={{ minWidth: 34, textAlign: 'center', fontWeight: 700, fontSize: 16 }}>{line.quantity}</span>
        {step(line, 'inc')}
      </span>
    );
  const many = (line: TicketLine) => (line.measure ? ` · ${quantityText(line.quantity, line.measure)}` : line.quantity === 1 ? '' : ` × ${line.quantity}`);

  /** The touchable part of a line: opens its − and +. */
  const open = (line: TicketLine) => ({
    type: 'button' as const,
    'aria-expanded': current === line.id,
    onClick: live ? () => setPicked(line.id) : undefined,
    style: { border: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', padding: 0, cursor: live ? 'pointer' : 'default' },
  });

  const table = 'minmax(0, 1fr) 84px 126px 96px';
  const drawLine = (line: TicketLine, index: number) => {
    const isOpen = current === line.id;
    const rule = index < lines.length - 1 || look === 'bag' || look === 'counter' ? '1px solid var(--pb-border)' : undefined;
    if (register) {
      return (
        <div key={line.id} data-testid={`ticket-line-${line.id}`} style={{ borderBottom: isOpen ? undefined : '1px solid var(--pb-border)', borderRadius: isOpen ? 'var(--pb-radius)' : 0, background: isOpen ? 'color-mix(in srgb, var(--pb-primary) 11%, var(--pb-surface))' : undefined }}>
          <div className="grid w-full items-center" style={{ gridTemplateColumns: table, columnGap: 8, minHeight: 46, padding: '3px 10px', fontSize: 15.5 }}>
            <button {...open(line)} className="min-w-0 self-stretch text-start">
              <span className="block" style={{ ...truncateStyle, fontWeight: 600 }}>{line.name}</span>
              <LineDetail detail={line.detail} />
            </button>
            <span className="text-end tabular-nums" style={{ color: 'var(--pb-muted)' }}>{line.unit}</span>
            {isOpen ? (
              <span className="flex justify-center">{steppers(line)}</span>
            ) : (
              <button {...open(line)} className="self-stretch text-center tabular-nums">{quantityText(line.quantity, line.measure)}</button>
            )}
            <span className="text-end tabular-nums" style={{ fontWeight: 700 }}>{line.amount}</span>
          </div>
        </div>
      );
    }
    if (look === 'counter') {
      return (
        <div key={line.id} data-testid={`ticket-line-${line.id}`} style={{ padding: '10px 0', borderBottom: rule }}>
          <div className="flex min-w-0 justify-between" style={{ gap: 10, fontSize: 16, fontWeight: 600 }}>
            <span style={truncateStyle}>{line.name}</span>
            <span className="shrink-0 tabular-nums">{line.amount}</span>
          </div>
          <div className="flex min-w-0 items-center justify-between" style={{ gap: 10, paddingTop: 4 }}>
            <span className="min-w-0">{line.detail ? <LineDetail detail={line.detail} /> : <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13.5 })}>{line.unit}</span>}</span>
            {steppers(line)}
          </div>
        </div>
      );
    }
    return (
      <div key={line.id} data-testid={`ticket-line-${line.id}`} style={{ padding: look === 'bag' ? '10px 0' : '0 12px', borderBottom: rule }}>
        <button {...open(line)} className="flex w-full min-w-0 items-center text-start" style={{ ...open(line).style, gap: 12, minHeight: 46, fontSize: 15 }}>
          {look === 'bag' ? (
            <span aria-hidden className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: 48, height: 48, borderRadius: 'calc(var(--pb-radius) - 2px)', background: SOFT, color: 'var(--pb-muted)' }}>
              {line.image ? <ProductPhoto image={line.image} /> : <FamilyIcon category={line.category} size={22} />}
            </span>
          ) : null}
          <span className="min-w-0 flex-1" style={{ paddingBlock: 6 }}>
            <span className="block" style={{ ...truncateStyle, fontWeight: 600 }}>{line.name}<span className="tabular-nums">{many(line)}</span></span>
            <LineDetail detail={line.detail} />
          </span>
          <span className="shrink-0 tabular-nums" style={{ fontWeight: look === 'bag' ? 700 : 500 }}>{line.amount}</span>
        </button>
        {isOpen ? (
          <div className="flex items-center justify-between" style={{ gap: 8, paddingBottom: look === 'bag' ? 0 : 10, paddingInlineStart: look === 'bag' ? 60 : 0 }}>
            <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13.5 })}>{line.unit}</span>
            {steppers(line)}
          </div>
        ) : null}
      </div>
    );
  };

  const actions = actionsShown && ticket.actions.length > 0 ? (
    <div className={register ? 'grid min-w-0' : 'grid shrink-0'} data-testid="check-actions" style={{ gap: 8, flex: register ? '0 1 330px' : undefined, gridTemplateColumns: `repeat(${ticket.actions.length}, minmax(0, 1fr))` }}>
      {ticket.actions.map((action) => (
        <button
          key={action.id}
          type="button"
          data-testid={`comptoir-${action.id}`}
          aria-pressed={action.pressed}
          disabled={disabled}
          onClick={action.run}
          style={{ height: 44, minWidth: 0, padding: '0 8px', border: `1px solid ${action.pressed ? 'var(--pb-primary)' : 'transparent'}`, borderRadius: 'calc(var(--pb-radius) - 2px)', background: SOFT, color: action.pressed ? 'var(--pb-primary-text, var(--pb-primary))' : 'var(--pb-text)', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, cursor: live ? 'pointer' : 'default', opacity: disabled ? 0.55 : 1 }}
        >
          <span className="block" style={truncateStyle}>{action.label}</span>
        </button>
      ))}
    </div>
  ) : null;

  // The filled button is at the end, under the thumb: the first payment of the settings.
  const [main, ...others] = ticket.payments;
  const payStyle = { height: 58, minWidth: 0, padding: '0 10px', borderRadius: 'var(--pb-radius)', fontFamily: 'inherit', fontSize: 17, fontWeight: 700, cursor: disabled || !live ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 } as const;
  const pays = (
    <div className="flex shrink-0" style={{ gap: 10 }}>
      {others.map(({ method, label, pay }) => (
        <button key={method} type="button" data-testid={`comptoir-pay-${method}`} disabled={disabled} onClick={pay} style={{ ...payStyle, flex: '1 1 0', border: '2px solid var(--pb-text)', background: 'transparent', color: 'var(--pb-text)' }}>
          <span className="block" style={truncateStyle}>{label}</span>
        </button>
      ))}
      <button type="button" data-testid={`comptoir-pay-${main!.method}`} disabled={disabled} onClick={main!.pay} style={{ ...payStyle, flex: '1.4 1 0', border: 'none', background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)' }}>
        <span className="block" style={truncateStyle}>{main!.label}</span>
      </button>
    </div>
  );

  const small = (label: string, value: string) => (
    <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <div
      aria-label={t('widgets.cart.name')}
      data-pb-variant={look}
      className="flex h-full min-w-0 flex-col"
      style={{ gap: register ? 8 : 12, overflow: 'hidden', paddingBlock: 2, paddingInline: register ? '4px 14px' : '18px 2px', borderInlineStart: register ? undefined : '1px solid var(--pb-border)', borderInlineEnd: register ? '1px solid var(--pb-border)' : undefined, color: 'var(--pb-text)', fontFamily: 'var(--pb-font)', fontWeight: 'var(--pb-font-weight)' }}
    >
      <div className="flex shrink-0 items-center justify-between" style={{ gap: 8, minHeight: 44 }}>
        <span className="flex min-w-0 flex-col">
          {ticket.hasTables ? (
            <button type="button" data-testid="comptoir-table" onClick={ticket.pickTable} className="inline-flex min-w-0 items-center text-start" style={{ gap: 8, padding: 0, minHeight: 28, border: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 19, fontWeight: 700, cursor: live ? 'pointer' : 'default' }}>
              <span style={truncateStyle}>{ticket.tableLabel}</span>
              <Pencil aria-hidden style={{ width: 15, height: 15, flexShrink: 0, color: 'var(--pb-muted)' }} />
            </button>
          ) : (
            <strong style={{ ...truncateStyle, fontSize: 20 }}>{ticket.number ? t('widgets.variants.ticketNumber', { number: ticket.number }) : t('widgets.cart.name')}</strong>
          )}
          <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13.5 })}>{t('widgets.variants.comptoirArticles', { count: ticket.count })}</span>
        </span>
        {register ? actions : null}
        {(look === 'check' || look === 'counter') && ticket.actions.length > 0 ? (
          <button type="button" data-testid="check-more" aria-label={t('widgets.variants.more')} title={t('widgets.variants.more')} aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)} className="inline-flex shrink-0 items-center justify-center" style={{ width: 46, height: 44, border: 'none', borderRadius: 'calc(var(--pb-radius) - 2px)', background: SOFT, color: 'var(--pb-text)', cursor: 'pointer' }}>
            <Ellipsis aria-hidden style={{ width: 20, height: 20 }} />
          </button>
        ) : null}
      </div>
      {look === 'check' || look === 'counter' ? actions : null}

      {register ? (
        <div className="grid shrink-0" style={{ gridTemplateColumns: table, columnGap: 8, padding: '0 10px', color: 'var(--pb-muted)', fontSize: 13, fontWeight: 600 }}>
          <span>{t('widgets.variants.colItem')}</span>
          <span className="text-end">{t('widgets.variants.colPrice')}</span>
          <span className="text-center">{t('widgets.variants.colQuantity')}</span>
          <span className="text-end">{t('widgets.variants.colAmount')}</span>
        </div>
      ) : null}
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="comptoir-lines">
        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 4 }}>
            <span style={{ fontWeight: 700, fontSize: 16 }}>{t('widgets.cart.empty')}</span>
            <span style={mutedTextStyle({ fontSize: 14 })}>{t('widgets.cart.emptyHint')}</span>
          </div>
        ) : look === 'check' ? (
          <div className="shrink-0" style={{ border: '1px solid var(--pb-border)', borderRadius: 'var(--pb-radius)', background: 'var(--pb-surface)' }}>{lines.map(drawLine)}</div>
        ) : (
          lines.map(drawLine)
        )}
      </div>
      {look === 'bag' ? actions : null}

      <div className="grid shrink-0" style={{ gap: 4 }}>
        {totals.discount ? small(t('widgets.variants.discount'), `−${totals.discount}`) : null}
        {ticket.showVat && !register ? small(t('widgets.variants.comptoirVatIncluded'), totals.tax) : null}
        <div className="flex min-w-0 items-end justify-between tabular-nums" style={{ gap: 8 }}>
          {register ? (
            <span className="flex min-w-0 flex-col" style={{ fontSize: 17, fontWeight: 600 }}>
              {t('widgets.variants.toPay')}
              {ticket.showVat ? <span style={mutedTextStyle({ fontSize: 14, fontWeight: 500 })}>{t('widgets.variants.comptoirVatIncluded')} {totals.tax}</span> : null}
            </span>
          ) : (
            <span style={{ fontSize: 20, fontWeight: 700 }}>{t('widgets.cart.total')}</span>
          )}
          <span data-testid="ticket-total" style={{ fontSize: register ? 50 : 27, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1, whiteSpace: 'nowrap' }}>{totals.total}</span>
        </div>
      </div>
      {pays}
      {ticket.dialogs}
    </div>
  );
}

export const CartBoxed = (props: CartProps) => <CartCheck {...props} look="check" />;
export const CartBag = (props: CartProps) => <CartCheck {...props} look="bag" />;
export const CartRegister = (props: CartProps) => <CartCheck {...props} look="register" />;
export const CartCounter = (props: CartProps) => <CartCheck {...props} look="counter" />;
