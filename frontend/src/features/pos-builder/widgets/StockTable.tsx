import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { StockActions } from './StockActions';
import { useStock, type StockView } from './stockData';
import { formatCents } from '../demo/money';
import { quantityText } from '../demo/quantity';
import type { MockStockRow } from './mockData';
import { useSampleShop } from './tradeSamples';
import { EmptyState } from './primitives';
import { cardStyle, mutedTextStyle, targetStyle, truncateStyle } from './styles';

/**
 * The stock table: the product catalogue with its on-hand quantity, its low-stock
 * threshold and a status.
 *
 * WHY IT EXISTS. The rest of the builder's widgets all look at a ticket, a table
 * plan or a sale. Running a shop also means seeing what is running out, and the
 * reference Dashboard's "Inventaire" card only summarises it. This widget is the
 * page that lists it.
 *
 * PREVIEW vs EDIT. With a demo mounted this is the LIVE inventory: the search
 * box, the category filter, the sortable headers, the +/- steppers, the numeric
 * restock field and the restock buttons all dispatch `stock/*` actions, and a
 * refusal (a quantity below zero, a fraction) surfaces as the demo's toast. With
 * no demo it renders the static sample rows and every control is inert, so the
 * edit canvas is unchanged by anything typed here.
 */

export interface StockTableProps {
  readonly title: string;
  readonly showSearch: boolean;
  readonly showRestock: boolean;
  /** Brand currency code, e.g. `EUR` — formats the Valeur column. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
  /** Lines, or striped with a coloured heading. */
  readonly look?: 'classic' | 'striped';
}

interface StockRow {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly stock: number;
  readonly threshold: number;
  readonly unit?: string;
  /** `stock * priceCents`: the real Inventory page's "Valeur" column. */
  readonly valueCents: number;
}

type StockStatus = 'ok' | 'low' | 'out';

type SortKey = 'name' | 'category' | 'stock' | 'threshold' | 'value' | 'status';

interface SortState {
  readonly key: SortKey;
  readonly dir: 'asc' | 'desc';
}

const DATA_COLUMNS = 'minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 0.6fr) minmax(0, 0.6fr) minmax(0, 0.9fr) minmax(0, 1fr)';
/** Header and rows are separate grids: the actions need one fixed width to stay aligned. */
const columnsFor = (actions: boolean) => `${DATA_COLUMNS} ${actions ? '380px' : '0px'}`;

function statusOf(row: StockRow): StockStatus {
  if (row.stock <= 0) return 'out';
  if (row.stock <= row.threshold) return 'low';
  return 'ok';
}

/** Out ranks before low before ok, so ascending surfaces what needs attention. */
const STATUS_RANK: Record<StockStatus, number> = { out: 0, low: 1, ok: 2 };

const STATUS_TOKENS: Record<StockStatus, string> = {
  ok: 'var(--pb-success)',
  low: 'var(--pb-warning)',
  out: 'var(--pb-danger)',
};

const STATUS_KEY: Record<StockStatus, string> = {
  ok: 'statusOk',
  low: 'statusLow',
  out: 'statusOut',
};

export function StockTable({
  title,
  showSearch,
  showRestock,
  currency = 'EUR',
  currencyPosition = 'before',
  look = 'classic',
}: StockTableProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const stock = useStock();
  // Live and allowed to act (the demo always is; a live POS: the session's Écriture).
  const demo = stock && stock.canWrite ? stock : null;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<SortState | null>(null);

  const source: readonly StockRow[] = stock
    ? viewRows(stock)
    : samples.stockRows.map((row) => staticRow(row));
  const categories = uniqueCategories(source);
  const filtered = source.filter(
    (row) => (category === '' || row.category === category) && matchesQuery(row, query),
  );
  const rows = sortRows(filtered, sort);

  function toggleSort(key: SortKey): void {
    setSort((current) => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  }

  return (
    <div
      data-pb-variant={look}
      aria-label={t('widgets.stockTable.name')}
      data-testid="stock-table"
      className="flex flex-col overflow-hidden"
      style={cardStyle({
        height: '100%',
        padding: 'calc(var(--pb-pad) / 2)',
        gap: 'calc(var(--pb-gap) / 2)',
      })}
    >
      {title ? (
        <strong className="shrink-0 truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)' }}>
          {title}
        </strong>
      ) : null}

      {showSearch || showRestock || categories.length > 0 ? (
        <div className="flex shrink-0 items-center" style={{ gap: 'calc(var(--pb-gap) / 2)' }}>
          {showSearch ? (
            <input
              type="search"
              aria-label={t('widgets.stockTable.searchPlaceholder')}
              placeholder={t('widgets.stockTable.searchPlaceholder')}
              value={query}
              readOnly={!demo}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1"
              style={{
                ...mutedTextStyle({}),
                padding: '0 calc(var(--pb-pad) / 2)',
                height: 'calc(var(--pb-target) * 0.8)',
                borderRadius: 'var(--pb-radius)',
                border: '1px solid var(--pb-border)',
                background: 'var(--pb-bg)',
              }}
            />
          ) : null}

          {categories.length > 0 ? (
            <select
              aria-label={t('widgets.stockTable.filterCategory')}
              data-testid="stock-category-filter"
              value={category}
              disabled={!demo}
              onChange={(event) => setCategory(event.target.value)}
              className="shrink-0"
              style={{
                ...mutedTextStyle({}),
                padding: '0 calc(var(--pb-pad) / 2)',
                height: 'calc(var(--pb-target) * 0.8)',
                borderRadius: 'var(--pb-radius)',
                border: '1px solid var(--pb-border)',
                background: 'var(--pb-bg)',
              }}
            >
              <option value="">{t('widgets.stockTable.allCategories')}</option>
              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : null}
          {showRestock ? <StockActions /> : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState label={t('widgets.stockTable.empty')} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className="grid shrink-0 items-center"
            style={{
              ...mutedTextStyle({ fontSize: 13 }),
              gridTemplateColumns: columnsFor(showRestock),
              gap: 'var(--pb-gap)',
              padding: '6px 12px',
              borderBottom: '1px solid var(--pb-border)',
              ...(look === 'striped'
                ? { padding: '10px 12px', borderRadius: 'var(--pb-radius)', borderBottom: 'none', background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)' }
                : null),
            }}
          >
            <SortHeader
              label={t('widgets.stockTable.columnProduct')}
              sortKey="name"
              sort={sort}
              disabled={!demo}
              onSort={toggleSort}
            />
            <SortHeader
              label={t('widgets.stockTable.columnCategory')}
              sortKey="category"
              sort={sort}
              disabled={!demo}
              onSort={toggleSort}
            />
            <SortHeader
              label={t('widgets.stockTable.columnStock')}
              sortKey="stock"
              sort={sort}
              align="right"
              disabled={!demo}
              onSort={toggleSort}
            />
            <SortHeader
              label={t('widgets.stockTable.columnThreshold')}
              sortKey="threshold"
              sort={sort}
              align="right"
              disabled={!demo}
              onSort={toggleSort}
            />
            <SortHeader
              label={t('widgets.stockTable.columnValue')}
              sortKey="value"
              sort={sort}
              align="right"
              disabled={!demo}
              onSort={toggleSort}
            />
            <SortHeader
              label={t('widgets.stockTable.columnStatus')}
              sortKey="status"
              sort={sort}
              disabled={!demo}
              onSort={toggleSort}
            />
            <span aria-hidden />
          </div>

          {/* On a till every product must be reachable; the editor's picture stays still. */}
          <div className={`min-h-0 flex-1 ${stock ? 'overflow-y-auto' : 'overflow-hidden'}`} data-testid="stock-rows">
            {rows.map((row, index) => (
              <StockTableRow
                key={row.id}
                row={row}
                striped={look === 'striped' && index % 2 === 1}
                showRestock={showRestock}
                live={demo !== null}
                labelFor={t}
                currency={currency}
                currencyPosition={currencyPosition}
                onAdjust={
                  demo
                    ? (delta) =>
                        demo.dispatch({ type: 'stock/adjust', productId: row.id, delta })
                    : undefined
                }
                onRestock={
                  demo ? () => demo.dispatch({ type: 'stock/restock', productId: row.id }) : undefined
                }
                onRupture={
                  demo ? () => demo.dispatch({ type: 'stock/set', productId: row.id, quantity: 0 }) : undefined
                }
                onSetQuantity={
                  demo
                    ? (quantity) =>
                        demo.dispatch({ type: 'stock/set', productId: row.id, quantity })
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface SortHeaderProps {
  readonly label: string;
  readonly sortKey: SortKey;
  readonly sort: SortState | null;
  readonly align?: 'left' | 'right';
  readonly disabled: boolean;
  readonly onSort: (key: SortKey) => void;
}

function SortHeader({ label, sortKey, sort, align = 'left', disabled, onSort }: SortHeaderProps) {
  const active = sort?.key === sortKey;
  const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <button
      type="button"
      aria-sort={ariaSort}
      data-testid={`stock-sort-${sortKey}`}
      data-sort-dir={active ? sort.dir : ''}
      disabled={disabled}
      onClick={() => onSort(sortKey)}
      className="truncate"
      style={{
        border: 'none',
        background: 'transparent',
        padding: 0,
        margin: 0,
        textAlign: align === 'right' ? 'end' : 'start',
        fontWeight: active ? 600 : 500,
        color: 'inherit',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      {label}
      {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </button>
  );
}

interface StockTableRowProps {
  readonly row: StockRow;
  readonly striped: boolean;
  readonly showRestock: boolean;
  readonly live: boolean;
  readonly labelFor: (key: string) => string;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
  readonly onAdjust?: (delta: number) => void;
  readonly onRestock?: () => void;
  readonly onRupture?: () => void;
  readonly onSetQuantity?: (quantity: number) => void;
}

function StockTableRow({
  row,
  striped,
  showRestock,
  live,
  labelFor,
  currency,
  currencyPosition,
  onAdjust,
  onRestock,
  onRupture,
  onSetQuantity,
}: StockTableRowProps) {
  const status = statusOf(row);
  const statusLabel = labelFor(`widgets.stockTable.${STATUS_KEY[status]}`);

  return (
    <div
      className="items-center"
      data-testid="stock-row"
      data-stock-status={status}
      style={{
        display: 'grid',
        gridTemplateColumns: columnsFor(showRestock),
        gap: 'var(--pb-gap)',
        minHeight: 48,
        padding: '0 12px',
        borderBottom: '1px solid var(--pb-border)',
        background: striped ? 'color-mix(in srgb, var(--pb-primary) 7%, var(--pb-surface))' : undefined,
      }}
    >
      <span className="truncate font-semibold">{row.name}</span>
      <span className="truncate" style={mutedTextStyle()}>
        {row.category}
      </span>
      <span className="truncate text-end" data-testid="stock-row-quantity">
        {quantityText(row.stock, row.unit)}
      </span>
      <span className="truncate text-end" style={mutedTextStyle()}>
        {quantityText(row.threshold, row.unit)}
      </span>
      <span className="truncate text-end" style={mutedTextStyle()}>
        {formatCents(row.valueCents, currency, currencyPosition)}
      </span>
      <span
        aria-label={statusLabel}
        className="inline-flex w-fit items-center rounded-full truncate"
        style={{
          color: STATUS_TOKENS[status],
          background: `color-mix(in srgb, ${STATUS_TOKENS[status]} 12%, var(--pb-surface))`,
          fontSize: 13,
          fontWeight: 600,
          lineHeight: 1.7,
          padding: '0 8px',
          borderRadius: 'min(var(--pb-radius), 8px)',
        }}
      >
        {statusLabel}
      </span>
      {showRestock ? (
        <span className="flex min-w-0 items-center justify-end" style={{ gap: 4 }}>
          <StockButton
            label={labelFor('widgets.stockTable.decrease')}
            glyph="-"
            disabled={!live}
            onClick={onAdjust ? () => onAdjust(-1) : undefined}
          />
          <StockButton
            label={labelFor('widgets.stockTable.increase')}
            glyph="+"
            disabled={!live}
            onClick={onAdjust ? () => onAdjust(1) : undefined}
          />
          <StockQuantityField
            live={live}
            label={labelFor('widgets.stockTable.setQuantity')}
            confirmLabel={labelFor('common.ok')}
            onSubmit={onSetQuantity}
          />
          <StockButton
            label={labelFor('widgets.stockTable.restock')}
            glyph={labelFor('widgets.stockTable.restock')}
            disabled={!live}
            onClick={onRestock}
          />
          <StockButton
            label={labelFor('widgets.stockTable.rupture')}
            glyph={labelFor('widgets.stockTable.rupture')}
            disabled={!live}
            onClick={onRupture}
          />
        </span>
      ) : (
        <span aria-hidden />
      )}
    </div>
  );
}

function StockQuantityField({
  live,
  label,
  confirmLabel,
  onSubmit,
}: {
  readonly live: boolean;
  readonly label: string;
  readonly confirmLabel: string;
  readonly onSubmit?: (quantity: number) => void;
}) {
  const [value, setValue] = useState('');
  const submit = () => {
    if (!onSubmit || value.trim() === '') return;
    onSubmit(Number(value.replace(',', '.')));
    setValue('');
  };
  return (
    <span className="inline-flex shrink-0 items-center" style={{ gap: 2 }}>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        data-testid="stock-quantity-input"
        value={value}
        readOnly={!live}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') submit();
        }}
        style={{
          ...targetStyle({ padding: '0 4px', minHeight: 'calc(var(--pb-target) * 0.8)' }),
          width: 40,
          border: '1px solid var(--pb-border)',
          borderRadius: 'var(--pb-radius)',
          background: 'var(--pb-bg)',
          color: 'var(--pb-text)',
          textAlign: 'end',
        }}
      />
      <StockButton label={confirmLabel} glyph="✓" disabled={!live} onClick={submit} />
    </span>
  );
}

function StockButton({
  label,
  glyph,
  disabled,
  onClick,
}: {
  readonly label: string;
  readonly glyph: string;
  readonly disabled: boolean;
  readonly onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...targetStyle({ padding: '0 10px', minWidth: 34, minHeight: 'calc(var(--pb-target) * 0.8)', fontSize: 13 }),
        border: '1px solid var(--pb-border)',
        borderRadius: 'var(--pb-radius)',
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
        ...truncateStyle,
      }}
    >
      {glyph}
    </button>
  );
}

function staticRow(row: MockStockRow): StockRow {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    stock: row.stock,
    threshold: row.threshold,
    unit: row.unit,
    valueCents: Math.round(row.stock * (row.priceCents || row.costCents || 0)),
  };
}

function viewRows(view: StockView): readonly StockRow[] {
  return view.rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    stock: row.stock,
    threshold: row.threshold,
    unit: row.unit,
    valueCents: Math.round(row.stock * (row.priceCents || row.costCents || 0)),
  }));
}

/** Lowercase, accents folded, so "the" matches "Thé". */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function matchesQuery(row: StockRow, query: string): boolean {
  const needle = fold(query.trim());
  return needle === '' || fold(row.name).includes(needle);
}

function uniqueCategories(rows: readonly StockRow[]): readonly string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.category !== '' && !out.includes(row.category)) out.push(row.category);
  }
  return out;
}

/** Sorts a copy of the rows; a null sort keeps the source order. */
function sortRows(rows: readonly StockRow[], sort: SortState | null): readonly StockRow[] {
  if (!sort) return rows;
  const direction = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const delta = compareBy(a, b, sort.key);
    // A stable, deterministic tiebreak keeps equal rows from reordering on every
    // render (JS `Array.sort` is stable, but the key compare must be total).
    return delta !== 0 ? delta * direction : compareStrings(a.id, b.id);
  });
}

function compareBy(a: StockRow, b: StockRow, key: SortKey): number {
  switch (key) {
    case 'name':
      return compareStrings(a.name, b.name);
    case 'category':
      return compareStrings(a.category, b.category);
    case 'stock':
      return a.stock - b.stock;
    case 'threshold':
      return a.threshold - b.threshold;
    case 'value':
      return a.valueCents - b.valueCents;
    case 'status':
      return STATUS_RANK[statusOf(a)] - STATUS_RANK[statusOf(b)];
    default:
      return 0;
  }
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b);
}
