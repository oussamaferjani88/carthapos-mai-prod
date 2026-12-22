import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { MOCK_QUICK_ACTIONS } from './mockData';
import { iconFor } from './icons';
import { cardStyle, targetStyle } from './styles';

/**
 * `quick-actions` — the operator's shortcut row (park, open till, discount…).
 *
 * Drawn for the designs that hold one; it is not offered any more (`isBlockOffered`).
 *
 * `items` and `glyph` are the operator-facing row: a non-empty `items` list
 * REPLACES the built-in mock set (labels are operator text, not translations), and
 * `glyph` becomes the uniform icon shown over each cell. With no `items` the row
 * renders the curated mock set exactly as before, so a default document is
 * unchanged by these props.
 *
 * Labels collapse to glyphs below ~14rem per column; glyphs alone are enough to
 * recognise these, and a two-word label truncated to one character is not.
 */
export interface QuickActionsProps {
  readonly columns: number;
  readonly showLabels: boolean;
  /** Operator labels for the shortcut row; empty means the built-in mock set. */
  readonly items?: readonly string[];
  /** Icon name for `items`. Unknown or unset names fall back to `zap`. */
  readonly glyph?: string;
}

const GLYPH_FALLBACK = 'zap';

export function QuickActions({ columns, showLabels, items, glyph }: QuickActionsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const safeColumns = Math.max(1, Math.min(4, Math.round(columns)));
  const custom = items !== undefined && items.length > 0;
  const Icon = iconFor(glyph ?? GLYPH_FALLBACK) ?? (iconFor(GLYPH_FALLBACK) as NonNullable<ReturnType<typeof iconFor>>);
  // One uniform row shape so the render below never widens over a union of
  // "mock rows" ({glyph,labelKey}) and "operator rows" ({label}).
  const rows: ReadonlyArray<{ id: string; graphic: ReactNode; label: string }> = custom
    ? items!.map((label, i) => ({ id: `action-${i}`, graphic: <Icon style={{ width: '1.2em', height: '1.2em' }} />, label }))
    : MOCK_QUICK_ACTIONS.map((action) => ({
        id: action.id,
        graphic: <span aria-hidden style={{ fontSize: 'calc(var(--pb-font-size) * 1.2)', lineHeight: 1 }}>{action.glyph}</span>,
        label: t(action.labelKey),
      }));

  return (
    <div
      aria-label={t('widgets.quickActions.name')}
      style={{
        ...cardStyle(),
        display: 'grid',
        gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))`,
        gap: 'var(--pb-gap)',
        height: '100%',
        alignContent: 'start',
        overflow: 'hidden',
      }}
    >
      {rows.map((action) => (
        <div
          key={action.id}
          className="flex min-w-0 flex-col items-center justify-center"
          style={targetStyle({ flexDirection: 'column', gap: 2, padding: 'calc(var(--pb-pad) / 2)' })}
        >
          {action.graphic}
          {showLabels ? (
            <span
              className="@[14rem]:block hidden w-full truncate text-center"
              style={{ fontSize: 'calc(var(--pb-font-size) * 0.8)' }}
            >
              {action.label}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}