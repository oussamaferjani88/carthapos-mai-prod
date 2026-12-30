import type { ReactNode } from 'react';

import { cardStyle, targetStyle, toneColor, truncateStyle, type StatusTone } from './styles';

/**
 * The few structural pieces that appear in more than one widget.
 *
 * They live here so the widgets themselves stay close to their markup, and so an
 * empty widget is never mistaken for a broken one.
 */

/**
 * Reusable "nothing here yet" block.
 *
 * Every widget that can legitimately be empty (cart, order queue, customer list)
 * renders this rather than nothing, so "no items yet" is visibly different from
 * "this widget failed".
 */
export function EmptyState({ label }: { readonly label: string }) {
  return (
    <div
      data-testid="widget-empty"
      className="flex h-full w-full items-center justify-center p-2 text-center"
      style={{
        color: 'var(--pb-muted)',
        fontSize: 'calc(var(--pb-font-size) * 0.9)',
        ...truncateStyle,
      }}
    >
      {label}
    </div>
  );
}

/** A number badge: quantity, seat count, order age. */
export function Badge({ children }: { readonly children: ReactNode }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center"
      style={{
        minWidth: 20,
        height: 20,
        padding: '0 6px',
        borderRadius: 'var(--pb-radius)',
        background: 'var(--pb-primary)',
        color: 'var(--pb-on-primary, #FFFFFF)',
        fontSize: 'calc(var(--pb-font-size) * 0.75)',
        fontWeight: 600,
        lineHeight: 1,
      }}
    >
      {children}
    </span>
  );
}

/**
 * A non-interactive row that looks tappable.
 *
 * No `role` and no `tabIndex`, on purpose: these previews are static, and
 * advertising a hundred focusable controls that do nothing is worse for a
 * screen-reader user than a plain list. Phase 5 gives the real controls their
 * handlers and focus behaviour.
 */
export function ActionRow({
  glyph,
  label,
  trailing,
}: {
  readonly glyph: string;
  readonly label: string;
  readonly trailing?: ReactNode;
}) {
  return (
    <div style={targetStyle({ justifyContent: 'flex-start', padding: '0 var(--pb-pad)' })}>
      <span aria-hidden style={{ flexShrink: 0 }}>
        {glyph}
      </span>
      <span style={truncateStyle}>{label}</span>
      {trailing ? <span style={{ marginInlineStart: 'auto', flexShrink: 0 }}>{trailing}</span> : null}
    </div>
  );
}

/**
 * A legend chip: colour swatch plus the status word.
 *
 * Used wherever a colour carries meaning, so the meaning is never carried by the
 * colour alone.
 */
export function LegendItem({ color, label }: { readonly color: string; readonly label: string }) {
  return (
    <span className="inline-flex min-w-0 items-center" style={{ gap: 4 }}>
      <span
        aria-hidden
        className="inline-block shrink-0"
        style={{ width: 8, height: 8, borderRadius: 999, background: color, border: '1px solid var(--pb-border)' }}
      />
      <span className="truncate" style={{ fontSize: 'calc(var(--pb-font-size) * 0.75)' }}>
        {label}
      </span>
    </span>
  );
}

/** Label/value pair used in dense summary rows. */
export function SummaryRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="flex min-w-0 items-baseline" style={{ gap: 'var(--pb-gap)' }}>
      <span className="truncate" style={{ color: 'var(--pb-muted)' }}>
        {label}
      </span>
      <strong className="ms-auto truncate text-end">{value}</strong>
    </div>
  );
}

/**
 * A pill coloured by a semantic tone (`entity-table`, `record-cards`): the
 * same five colours `StockTable`'s own status pill already used, pulled out
 * once both widgets needed it so a cancelled appointment and a cancelled
 * prescription are the same colour by construction.
 */
export function StatusBadge({ text, tone }: { readonly text: string; readonly tone: StatusTone }) {
  const color = toneColor(tone);
  return (
    <span
      className="inline-flex w-fit items-center rounded-full truncate"
      style={{
        color,
        background: `color-mix(in srgb, ${color} 12%, var(--pb-surface))`,
        fontSize: 'calc(var(--pb-font-size) * 0.85)',
        fontWeight: 600,
        lineHeight: 1.7,
        padding: '0 8px',
        borderRadius: 'min(var(--pb-radius), 8px)',
      }}
    >
      {text}
    </span>
  );
}

/** Shared look for the compact stat block several widgets open with. */
export function StatHeader({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div
      className="flex shrink-0 items-baseline"
      style={{ ...cardStyle({ padding: 'calc(var(--pb-pad) / 2)' }), gap: 'var(--pb-gap)' }}
    >
      <span className="truncate" style={{ color: 'var(--pb-muted)', fontSize: 'calc(var(--pb-font-size) * 0.85)' }}>
        {label}
      </span>
      <strong
        className="ms-auto truncate"
        style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.2)' }}
      >
        {value}
      </strong>
    </div>
  );
}