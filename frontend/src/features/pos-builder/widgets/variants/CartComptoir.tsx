import { useTranslation } from 'react-i18next';
import { Minus, Pencil, Plus } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { quantityText } from '../../demo/quantity';
import type { CartProps } from '../Cart';
import { LineDetail } from '../LineDetail';
import { MeasureButton } from '../MeasureButton';
import { cardStyle, mutedTextStyle, truncateStyle } from '../styles';
import { INK_SURFACE } from '../surfaces';
import { useTicket } from './useTicket';

/** How the ticket is dressed; what it does never changes (see `CartSkins.tsx`). */
export type TicketSkin = 'plain' | 'bill' | 'ink' | 'dense' | 'line';

/** A torn paper edge: a row of small triangles cut out of the bottom. */
const TORN_EDGE =
  'conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%';

/**
 * `cart` / `comptoir`: the Comptoir model's ticket (the approved till screen).
 *
 * The table on top (tap to change it), every line with big − / + steppers and its
 * total, the VAT included and the total in large figures, then the two payments a
 * café takes all day, side by side: « Espèces » and « Carte » (each pays at once with
 * that method: `pay/checkout` carries it), and a row of small actions: Remise (the
 * house 10 %), En attente (`cart/hold`), Vider. No hidden payment step. The editor's
 * « Ticket » settings choose the payments, the buttons and the VAT line (`options`).
 */
export function CartComptoir({ skin = 'plain', ...props }: CartProps & { readonly skin?: TicketSkin }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { live, lines, empty, disabled, count, totals, showVat, hasTables, tableLabel, pickTable, inc, dec, payments, actions, dialogs } = useTicket(props);

  const dense = skin === 'dense';
  const bill = skin === 'bill';
  const ink = skin === 'ink';
  const hairline = skin === 'line';
  const rule = bill ? '1px dashed color-mix(in srgb, var(--pb-text) 34%, transparent)' : '1px solid var(--pb-border)';

  const stepper = {
    width: dense ? 32 : 44,
    height: dense ? 36 : 44,
    border: 'none',
    background: 'transparent',
    color: 'var(--pb-text)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: live ? 'pointer' : 'default',
  } as const;
  const pay = {
    height: dense ? 52 : 64,
    borderRadius: 'calc(var(--pb-radius) + 4px)',
    // On the dark ticket a dark brand colour still needs an edge to read as a button.
    border: ink ? '1px solid rgba(255, 255, 255, 0.22)' : 'none',
    background: 'var(--pb-primary)',
    color: 'var(--pb-on-primary, #FFFFFF)',
    fontFamily: 'inherit',
    fontSize: dense ? 16 : 18,
    fontWeight: 800,
    cursor: disabled || !live ? 'default' : 'pointer',
    opacity: disabled ? 0.5 : 1,
  } as const;
  const small = {
    height: dense ? 44 : 48,
    borderRadius: 'var(--pb-radius)',
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    fontFamily: 'inherit',
    fontSize: 14,
    fontWeight: 700,
    cursor: live ? 'pointer' : 'default',
    minWidth: 0,
  } as const;

  return (
    <div
      aria-label={t('widgets.cart.name')}
      data-pb-variant={skin === 'plain' ? 'comptoir' : skin}
      style={{
        ...(ink ? INK_SURFACE : null),
        ...cardStyle({ padding: dense ? 12 : 14 }),
        ...(ink ? { border: 'none' } : null),
        ...(bill
          ? {
              border: 'none',
              borderRadius: 0,
              padding: '16px 18px 24px',
              WebkitMask: TORN_EDGE,
              mask: TORN_EDGE,
              boxShadow: 'none',
            }
          : null),
        ...(hairline
          ? { border: 'none', borderInlineStart: '1px solid var(--pb-text)', borderRadius: 0, background: 'transparent', boxShadow: 'none', padding: '4px 4px 4px 22px' }
          : null),
        display: 'flex',
        flexDirection: 'column',
        gap: dense ? 8 : 12,
        height: '100%',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex shrink-0 items-center justify-between"
        style={{ gap: 8, ...(bill ? { borderBottom: '3px double color-mix(in srgb, var(--pb-text) 55%, transparent)', paddingBottom: 10 } : null) }}
      >
        {hasTables ? (
          <button
            type="button"
            data-testid="comptoir-table"
            onClick={pickTable}
            className="inline-flex min-w-0 items-center"
            style={{
              gap: 8,
              height: 44,
              padding: '0 14px',
              borderRadius: 'var(--pb-radius)',
              border: 'none',
              background: 'color-mix(in srgb, var(--pb-text) 6%, var(--pb-surface))',
              color: 'var(--pb-text)',
              fontFamily: 'inherit',
              fontSize: 15,
              fontWeight: 700,
              cursor: live ? 'pointer' : 'default',
            }}
          >
            <span style={truncateStyle}>
              {tableLabel}
            </span>
            <Pencil aria-hidden style={{ width: 14, height: 14, flexShrink: 0 }} />
          </button>
        ) : (
          <strong style={{ ...truncateStyle, fontSize: 16 }}>{t('widgets.cart.name')}</strong>
        )}
        <span className="shrink-0 tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
          {t('widgets.variants.comptoirArticles', { count })}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="comptoir-lines">
        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 4 }}>
            <span style={{ fontWeight: 700, fontSize: 16 }}>{t('widgets.cart.empty')}</span>
            <span style={mutedTextStyle({ fontSize: 14 })}>{t('widgets.cart.emptyHint')}</span>
          </div>
        ) : (
          lines.map((line) => (
            <div
              key={line.id}
              data-testid={`ticket-line-${line.id}`}
              className="flex min-w-0 items-center"
              style={{ gap: dense ? 8 : 10, padding: dense ? '4px 0' : '8px 0', borderBottom: rule }}
            >
              {line.measure ? (
                <MeasureButton text={quantityText(line.quantity, line.measure)} name={line.name} onClick={inc(line.id)} />
              ) : (
              <div className="flex shrink-0 items-center" style={{ border: '1px solid var(--pb-border)', borderRadius: 'var(--pb-radius)' }}>
                <button
                  type="button"
                  aria-label={`${t('widgets.cart.decrease')} — ${line.name}`}
                  data-testid={`comptoir-dec-${line.id}`}
                  style={stepper}
                  onClick={dec(line.id)}
                >
                  <Minus aria-hidden style={{ width: 18, height: 18 }} />
                </button>
                <span className="tabular-nums" style={{ minWidth: 22, textAlign: 'center', fontWeight: 800, fontSize: 16 }}>
                  {line.quantity}
                </span>
                <button
                  type="button"
                  aria-label={`${t('widgets.cart.increase')} — ${line.name}`}
                  data-testid={`comptoir-inc-${line.id}`}
                  style={stepper}
                  onClick={inc(line.id)}
                >
                  <Plus aria-hidden style={{ width: 18, height: 18 }} />
                </button>
              </div>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span style={{ ...truncateStyle, fontWeight: dense ? 600 : 700, fontSize: dense ? 14 : 15 }}>{line.name}</span>
                <LineDetail detail={line.detail} />
                {dense ? null : <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13 })}>{line.unit}</span>}
              </span>
              <span className="shrink-0 tabular-nums" style={{ fontWeight: 700, fontSize: 15 }}>{line.amount}</span>
            </div>
          ))
        )}
      </div>

      <div className="shrink-0" style={{ display: 'grid', gap: 4, ...(bill ? { borderTop: '3px double color-mix(in srgb, var(--pb-text) 55%, transparent)', paddingTop: 10 } : null) }}>
        {totals.discount ? (
          <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
            <span>{t('widgets.variants.discount')}</span>
            <span>−{totals.discount}</span>
          </div>
        ) : null}
        {showVat ? (
          <div className="flex justify-between tabular-nums" style={mutedTextStyle({ fontSize: 14 })}>
            <span>{t('widgets.variants.comptoirVatIncluded')}</span>
            <span>{totals.tax}</span>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between tabular-nums" style={{ gap: 8 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{t('widgets.cart.total')}</span>
          <span data-testid="ticket-total" style={{ fontSize: dense ? 26 : hairline ? 36 : 32, fontWeight: hairline ? 500 : 800, letterSpacing: '-0.01em', ...(ink ? { color: 'var(--pb-primary-text, var(--pb-primary))' } : null) }}>{totals.total}</span>
        </div>
      </div>

      <div className="grid shrink-0" style={{ gap: 10, gridTemplateColumns: `repeat(${payments.length}, minmax(0, 1fr))` }}>
        {payments.map(({ method, label, pay: run }, index) => (
          <button
            key={method}
            type="button"
            data-testid={`comptoir-pay-${method}`}
            disabled={disabled}
            // Épure: one filled button, the others outlined.
            style={hairline && index > 0 ? { ...pay, background: 'transparent', color: 'var(--pb-text)', border: '1px solid var(--pb-text)' } : pay}
            onClick={run}
          >
            <span style={truncateStyle}>{label}</span>
          </button>
        ))}
      </div>
      {actions.length > 0 ? (
        <div className="grid shrink-0" style={{ gap: 8, gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`comptoir-${action.id}`}
              aria-pressed={action.pressed}
              disabled={disabled}
              style={{ ...small, ...(action.pressed ? { borderColor: 'var(--pb-primary)', color: 'var(--pb-primary-text, var(--pb-primary))' } : null) }}
              onClick={action.run}
            >
              <span style={truncateStyle}>{action.label}</span>
            </button>
          ))}
        </div>
      ) : null}

      {dialogs}
    </div>
  );
}
