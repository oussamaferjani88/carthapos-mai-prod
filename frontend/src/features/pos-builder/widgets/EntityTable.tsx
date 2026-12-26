import { MoreHorizontal, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { formatCents } from '../demo/money';
import {
  MOCK_ENTITY_TABLES,
  MOCK_SECTION_SCREENS,
  type EntityTableBadge,
  type EntityTableCell,
  type EntityTableColumn,
  type EntityTableDatasetKey,
} from './mockData';
import { EmptyState, StatusBadge } from './primitives';
import { cardStyle, mutedTextStyle } from './styles';

/**
 * The entity table: a generic record list for the module-gated pages that have
 * no bespoke widget of their own — Appointments, Services, Suppliers, User
 * management, and the table-shaped tab of Payment Advanced, Gift Cards and
 * Menu. `dataset` picks which of `MOCK_ENTITY_TABLES`' seven payloads to show,
 * the same way `key-value-card`'s `variant` picks one of three.
 *
 * STATIC ONLY, on purpose. Every other widget that can go "live" does so
 * through `demo/demoState.ts`, which models one business (products, stock,
 * tables, till). These seven pages have no such model and the builder's own
 * brief for them is a close-to-real PREVIEW, not a working appointment book or
 * user directory — so unlike `StockTable`, this widget has no demo branch,
 * no sort and no row actions. The sample rows are picked to visibly justify
 * their own badge colours (a cancelled appointment, an inactive supplier), not
 * to be edited.
 */

export interface EntityTableProps {
  readonly title: string;
  readonly dataset: EntityTableDatasetKey;
  readonly maxRows: number;
  /** The whole section as the till opens it: title, main action, counters, search, then the list. */
  readonly showHeader?: boolean;
  /** Brand currency code, e.g. `EUR` — formats any `currency`-typed column. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

export function EntityTable({
  title,
  dataset,
  maxRows,
  showHeader = false,
  currency = 'EUR',
  currencyPosition = 'before',
}: EntityTableProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { columns, rows } = MOCK_ENTITY_TABLES[dataset];
  const shown = rows.slice(0, Math.max(1, maxRows));
  const gridTemplateColumns = columns
    .map((column, index): string => (index === 0 ? 'minmax(0, 1.5fr)' : column.type === 'badge' ? 'minmax(0, 0.9fr)' : 'minmax(0, 1fr)'))
    .concat(showHeader ? ['32px'] : [])
    .join(' ');
  const screen = showHeader ? MOCK_SECTION_SCREENS[dataset] : undefined;

  const list = shown.length === 0 ? (
    <EmptyState label={t('widgets.entityTable.empty')} />
  ) : (
    <div className="flex min-h-0 flex-col overflow-hidden">
      <div
        className="grid shrink-0 items-center"
        style={{ ...mutedTextStyle({ fontSize: 13, fontWeight: 500 }), gridTemplateColumns, columnGap: 16, height: 40, padding: '0 14px', borderBottom: '1px solid var(--pb-border)' }}
      >
        {columns.map((column) => (
          <span key={column.key} className="truncate" style={{ textAlign: column.align === 'right' ? 'end' : column.align ?? 'start' }}>
            {t(`widgets.entityTable.${column.labelKey}`)}
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {shown.map((row, rowIndex) => (
          <div
            key={row.id}
            className="grid items-center"
            data-testid="entity-row"
            style={{
              gridTemplateColumns,
              columnGap: 16,
              minHeight: showHeader ? 52 : 40,
              padding: '0 14px',
              fontSize: 14,
              borderBottom: rowIndex < shown.length - 1 ? '1px solid var(--pb-border)' : undefined,
            }}
          >
            {columns.map((column, index) => (
              <EntityCell key={column.key} column={column} value={row.cells[column.key]} lead={index === 0} currency={currency} currencyPosition={currencyPosition} />
            ))}
            {showHeader ? <MoreHorizontal aria-hidden size={18} style={{ color: 'var(--pb-muted)', justifySelf: 'end' }} /> : null}
          </div>
        ))}
      </div>
    </div>
  );

  if (screen) {
    return (
      <div
        aria-label={t('widgets.entityTable.name')}
        data-testid="entity-table"
        data-entity-dataset={dataset}
        className="flex flex-col overflow-hidden"
        style={{ height: '100%', gap: 12, padding: 4, color: 'var(--pb-text)', fontFamily: 'var(--pb-font)' }}
      >
        <SectionHeader title={title || screen.title} subtitle={screen.subtitle} action={screen.action} stats={screen.stats} />
        {screen.search ? (
          <div
            className="flex shrink-0 items-center"
            style={{ ...cardStyle({ padding: '0 14px' }), ...mutedTextStyle({ fontSize: 14 }), gap: 10, height: 44, width: 'min(420px, 100%)' }}
          >
            <Search aria-hidden size={16} className="shrink-0" />
            <span className="truncate">{screen.search}</span>
          </div>
        ) : null}
        <div className="flex min-h-0 flex-col overflow-hidden" style={cardStyle({ padding: 0 })}>{list}</div>
      </div>
    );
  }

  return (
    <div
      aria-label={t('widgets.entityTable.name')}
      data-testid="entity-table"
      data-entity-dataset={dataset}
      className="flex flex-col overflow-hidden"
      style={cardStyle({ height: '100%', padding: 0 })}
    >
      {title ? (
        <strong className="shrink-0 truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)', padding: '12px 14px 4px' }}>
          {title}
        </strong>
      ) : null}
      {list}
    </div>
  );
}

/** The top of a section of the till: one line for the title and its action, one strip of figures. */
export function SectionHeader({
  title,
  subtitle,
  action,
  stats = [],
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly action?: string;
  readonly stats?: readonly { readonly label: string; readonly value: string }[];
}) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between" style={{ gap: 16 }}>
        <div className="min-w-0">
          <strong className="block truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.6)', lineHeight: 1.2 }}>{title}</strong>
          {subtitle ? <span className="block truncate" style={mutedTextStyle({ fontSize: 14 })}>{subtitle}</span> : null}
        </div>
        {action ? (
          <span
            className="inline-flex shrink-0 items-center font-semibold"
            style={{ gap: 6, height: 44, padding: '0 16px', fontSize: 14, borderRadius: 'var(--pb-radius)', background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #ffffff)' }}
          >
            <Plus aria-hidden size={16} /> {action}
          </span>
        ) : null}
      </div>
      {stats.length > 0 ? (
        <div className="grid shrink-0 overflow-hidden" style={{ ...cardStyle({ padding: 0 }), gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map((stat, index) => (
            <div key={stat.label} className="min-w-0" style={{ padding: '10px 16px', borderInlineStart: index > 0 ? '1px solid var(--pb-border)' : undefined }}>
              <span className="block truncate" style={mutedTextStyle({ fontSize: 13 })}>{stat.label}</span>
              <strong className="block truncate tabular-nums" style={{ fontSize: 20, lineHeight: 1.3 }}>{stat.value}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

function EntityCell({
  column,
  value,
  lead,
  currency,
  currencyPosition,
}: {
  readonly lead: boolean;
  readonly column: EntityTableColumn;
  readonly value: EntityTableCell | undefined;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}) {
  const align = column.align ?? 'left';

  if (column.type === 'badge' && isBadge(value)) {
    return (
      <span className={align === 'right' ? 'flex justify-end' : undefined}>
        <StatusBadge text={value.text} tone={value.tone} />
      </span>
    );
  }

  const text =
    column.type === 'currency' && typeof value === 'number'
      ? formatCents(value, currency, currencyPosition)
      : typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : '';

  return <span className={`truncate tabular-nums ${align === 'right' ? 'text-end' : ''} ${lead ? 'font-semibold' : ''}`}>{text}</span>;
}

function isBadge(value: EntityTableCell | undefined): value is EntityTableBadge {
  return typeof value === 'object' && value !== null && 'tone' in value;
}
