import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { figures, formatCents } from '../demo/money';
import { fitsUnit, perUnit, quantityText } from '../demo/quantity';
import type { MockStockRow } from './mockData';
import { useSampleShop } from './tradeSamples';
import { EmptyState, StatusBadge } from './primitives';
import { cardStyle, mutedTextStyle, truncateStyle } from './styles';
import { StockActions } from './StockActions';
import { categoryColor, vivid } from './variants/palette';
import { useLiveStock, type StockView } from './stockData';

/**
 * `product-cards` — the product catalogue as a CARD GRID, not a table.
 *
 * WHY IT EXISTS. `stock-table` (the plain data-grid) is a faithful match for
 * `pos-template/src/pages/Inventory.jsx`'s "Stocks" screen and `Barcode.jsx`'s
 * scanned list — both are genuinely tables there. But the Stock page's real nav
 * target, `Products.jsx` ("Produits"), defaults to a CARD grid
 * (`viewMode === 'cards'`): an image band, a stock/status badge, a family tag,
 * price + cost + margin, then a stock bar. Rendering it as a plain table was a
 * visible mismatch from the actual generated POS, which is what this phase's
 * preview is supposed to read like.
 *
 * STATIC ONLY, same reasoning as `entity-table`/`record-cards`: no demo branch,
 * no family filter, no view toggle, no "Nouveau produit" — a preview that reads
 * like the real screen, not a working catalogue editor. It reuses
 * `MOCK_STOCK_ROWS` (the same sample products `stock-table` draws from) rather
 * than a parallel dataset, so the builder's "Produits" page and its Dashboard
 * "Inventaire" summary never disagree about what is in stock.
 */

export interface ProductCardsProps {
  readonly title: string;
  readonly maxCards: number;
  /** Brand currency code, e.g. `EUR` — formats price, cost and margin. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
  /** Cards, or one product per line. */
  readonly look?: 'classic' | 'rows';
}

type StockStatus = 'ok' | 'low' | 'out';

function statusOf(row: MockStockRow): StockStatus {
  if (row.stock <= 0) return 'out';
  if (row.stock <= row.threshold) return 'low';
  return 'ok';
}

/** The shop's own families in their order, so that each keeps one colour. */
function toneOf(row: { readonly category: string }, rows: readonly { readonly category: string }[]): string {
  return vivid(categoryColor(row.category, ['', ...[...new Set(rows.map((entry) => entry.category))].sort((a, b) => a.localeCompare(b))]));
}

export function ProductCards({ title, maxCards, currency = 'EUR', currencyPosition = 'before', look = 'classic' }: ProductCardsProps) {
  const live = useLiveStock();
  if (live) return <LiveProductCards look={look} title={title} view={live} currency={currency} currencyPosition={currencyPosition} />;
  return <StaticProductCards look={look} title={title} maxCards={maxCards} currency={currency} currencyPosition={currencyPosition} />;
}

/** The editor, the gallery and the Preview: the static sample, unchanged. */
function StaticProductCards({ title, maxCards, currency = 'EUR', currencyPosition = 'before', look = 'classic' }: ProductCardsProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const shown = samples.stockRows.slice(0, Math.max(1, maxCards));

  return (
    <div
      aria-label={t('widgets.productCards.name')}
      data-testid="product-cards"
      className="flex flex-col overflow-hidden"
      style={cardStyle({
        height: '100%',
        padding: 12,
        gap: 12,
      })}
    >
      <div className="flex shrink-0 items-center justify-between" style={{ gap: 8 }}>
        <strong className="min-w-0 truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)' }}>
          {title}
        </strong>
        <StockActions />
      </div>

      {shown.length === 0 ? (
        <EmptyState label={t('widgets.productCards.empty')} />
      ) : (
        <div
          data-pg={look === 'rows' ? 'list' : 'products'}
          className="grid min-h-0 flex-1 overflow-hidden"
          style={{
            gridTemplateColumns: look === 'rows' ? 'minmax(0, 1fr)' : 'repeat(auto-fill, minmax(var(--pg-product-width, 220px), 1fr))',
            gap: look === 'rows' ? 0 : 'var(--pb-gap)',
            alignContent: 'start', gridAutoRows: 'max-content',
          }}
        >
          {shown.map((row) => (
            <ProductCardItem key={row.id} look={look} tone={toneOf(row, samples.stockRows)} row={row} currency={currency} currencyPosition={currencyPosition} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProductCardItem({
  row,
  currency,
  currencyPosition,
  controls,
  look,
  tone,
}: {
  readonly look: 'classic' | 'rows';
  /** The colour of its family, for the models that show it. */
  readonly tone?: string;
  readonly row: MockStockRow;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
  /** The live Stock page's controls (quantity, restock, threshold); absent in the editor. */
  readonly controls?: ReactNode;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const status = statusOf(row);
  const margin =
    row.costCents && row.costCents > 0 && row.priceCents > 0
      ? Math.round(((row.priceCents - row.costCents) / row.costCents) * 100)
      : null;
  const ratio = row.threshold > 0 ? row.stock / row.threshold : row.stock > 0 ? 1 : 0;

  const stockColor = status === 'out' ? 'var(--pb-danger)' : status === 'low' ? 'var(--pb-warning)' : 'var(--pb-text)';

  if (look === 'rows') {
    return (
      <article
        data-testid={`product-card-${row.id}`}
        data-pb-variant="rows"
        data-pg="row"
        className="flex min-w-0 flex-wrap items-center"
        style={{ gap: 12, minHeight: 56, padding: '6px 12px' }}
      >
        <span className="flex min-w-0 flex-col" style={{ flex: '1 1 180px' }}>
          <strong className="truncate" style={{ fontSize: 15 }}>{row.name}</strong>
          <span className="truncate" style={mutedTextStyle({ fontSize: 13 })}>{row.category}</span>
        </span>
        {status !== 'ok' ? (
          <StatusBadge text={t(`widgets.productCards.${status === 'out' ? 'statusOut' : 'statusLow'}`)} tone={status === 'out' ? 'danger' : 'warn'} />
        ) : null}
        <span className="shrink-0 tabular-nums" style={{ minWidth: 88, textAlign: 'end', fontWeight: 600 }}>
          {figures(`${formatCents(row.priceCents, currency, currencyPosition)}${perUnit(row.unit)}`)}
        </span>
        <strong className="shrink-0 tabular-nums" data-testid={`product-card-stock-${row.id}`} style={{ minWidth: 44, textAlign: 'end', fontSize: 17, color: stockColor }}>
          {quantityText(row.stock, row.unit)}
        </strong>
        {controls}
      </article>
    );
  }

  return (
    <article
      data-testid={`product-card-${row.id}`}
      data-pg="product"
      data-stock="true"
      className="flex min-w-0 flex-col overflow-hidden"
      style={{ gap: 4, '--pg-tone': tone } as CSSProperties}
    >
      <div className="flex min-w-0 flex-1 flex-col" style={{ gap: 4, padding: 14 }}>
        <div className="flex items-start justify-between" style={{ gap: 8 }}>
          <strong data-pg="product-name" className="truncate" style={{ fontSize: 16 }}>
            {row.name}
          </strong>
          {status !== 'ok' ? (
            <span className="shrink-0">
              <StatusBadge
                text={t(`widgets.productCards.${status === 'out' ? 'statusOut' : 'statusLow'}`)}
                tone={status === 'out' ? 'danger' : 'warn'}
              />
            </span>
          ) : null}
        </div>
        <span
          className="truncate"
          style={mutedTextStyle({ fontSize: 13 })}
        >
          {row.category}
        </span>

        <div className="flex items-end justify-between" style={{ gap: 4 }}>
          <div className="min-w-0">
            {/* An ingredient has a cost and no price: nobody buys it. */}
            {row.priceCents > 0 || !row.costCents ? (
              <span className="truncate" style={{ ...truncateStyle, fontWeight: 700, fontSize: 18 }}>
                {figures(`${formatCents(row.priceCents, currency, currencyPosition)}${perUnit(row.unit)}`)}
              </span>
            ) : null}
            {row.costCents ? (
              <span className="block truncate" style={mutedTextStyle({ fontSize: 13 })}>
                {t('widgets.productCards.cost')}: {figures(`${formatCents(row.costCents, currency, currencyPosition)}${row.priceCents > 0 ? '' : perUnit(row.unit)}`)}
              </span>
            ) : null}
          </div>
          {margin !== null ? (
            <span
              className="shrink-0"
              style={{
                fontSize: 13,
                color: margin > 0 ? 'var(--pb-success)' : 'var(--pb-danger)',
                fontWeight: 600,
              }}
            >
              {figures(`${margin > 0 ? '+' : ''}${margin} %`)}
            </span>
          ) : null}
        </div>

        <div className="flex items-center" style={{ gap: 10, marginTop: 4 }}>
          <div
            className="h-1.5 flex-1 overflow-hidden"
            style={{ borderRadius: 999, background: 'color-mix(in srgb, var(--pb-muted) 16%, var(--pb-surface))' }}
          >
            <div
              className="h-full"
              style={{
                borderRadius: 999,
                width: `${Math.min(100, Math.round(ratio * 100))}%`,
                background:
                  status === 'out' ? 'var(--pb-danger)' : status === 'low' ? 'var(--pb-warning)' : 'var(--pb-success)',
              }}
            />
          </div>
          <span
            className="shrink-0"
            data-testid={`product-card-stock-${row.id}`}
            style={{ fontSize: 16, fontWeight: 700, color: stockColor }}
          >
            {quantityText(row.stock, row.unit)}
          </span>
        </div>
        {controls}
      </div>
    </article>
  );
}

type LiveSort = 'name' | 'stock' | 'status';
const STATUS_ORDER: Record<StockStatus, number> = { out: 0, low: 1, ok: 2 };

/** Lowercase, accents folded, so "the" matches "Thé". */
function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * The generated POS's Stock page: every product with its live quantity, a search box
 * and a sort, and — with Écriture on inventory — the quantity steppers, the restock
 * button and the low-stock threshold on each card. Every change goes to the provider
 * (checked IPC); the card shows the quantity the main process returns.
 */
function LiveProductCards({
  title,
  look,
  view,
  currency,
  currencyPosition,
}: {
  readonly title: string;
  readonly look: 'classic' | 'rows';
  readonly view: StockView;
  readonly currency: string;
  readonly currencyPosition: 'before' | 'after';
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LiveSort>('name');
  const needle = fold(query.trim());
  const rows = view.rows
    .filter((row) => needle === '' || fold(row.name).includes(needle) || fold(row.category).includes(needle))
    .slice()
    .sort((a, b) =>
      sort === 'stock'
        ? a.stock - b.stock || a.name.localeCompare(b.name)
        : sort === 'status'
          ? STATUS_ORDER[statusOf(a)] - STATUS_ORDER[statusOf(b)] || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name),
    );
  const disabled = !view.canWrite || view.busy;
  const smallButton = {
    minWidth: 40,
    height: 40,
    borderRadius: 'var(--pb-radius)',
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontSize: 14,
    fontWeight: 600,
    padding: '0 10px',
  } as const;
  const fieldStyle = {
    borderRadius: 'var(--pb-radius)',
    border: '1px solid var(--pb-border)',
    background: 'var(--pb-surface)',
    color: 'var(--pb-text)',
  } as const;

  return (
    <div
      aria-label={t('widgets.productCards.name')}
      data-testid="product-cards"
      data-live="true"
      className="flex flex-col overflow-hidden"
      style={cardStyle({ height: '100%', padding: 12, gap: 12 })}
    >
      <div className="flex shrink-0 items-center" style={{ gap: 8 }}>
        {title ? (
          <strong className="truncate" style={{ fontSize: 'calc(var(--pb-font-size) * var(--pb-type-scale) * 1.1)' }}>
            {title}
          </strong>
        ) : null}
        <input
          type="search"
          data-testid="product-cards-search"
          aria-label={t('widgets.stockTable.searchPlaceholder')}
          placeholder={t('widgets.stockTable.searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1"
          style={{ ...fieldStyle, height: 44, padding: '0 14px' }}
        />
        <label
          className="flex shrink-0 items-center"
          style={{ gap: 8, ...mutedTextStyle({ fontSize: 14 }) }}
        >
          {t('widgets.productCards.sortBy')}
          <select
            data-testid="product-cards-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value as LiveSort)}
            style={{ ...fieldStyle, height: 44, padding: '0 10px' }}
          >
            <option value="name">{t('widgets.stockTable.columnProduct')}</option>
            <option value="stock">{t('widgets.stockTable.columnStock')}</option>
            <option value="status">{t('widgets.stockTable.columnStatus')}</option>
          </select>
        </label>
        <StockActions />
      </div>
      {rows.length === 0 ? (
        <EmptyState label={t('widgets.productCards.empty')} />
      ) : (
        <div
          data-pg={look === 'rows' ? 'list' : 'products'}
          className="grid min-h-0 flex-1 overflow-y-auto"
          data-testid="product-cards-grid"
          style={{ gridTemplateColumns: look === 'rows' ? 'minmax(0, 1fr)' : 'repeat(auto-fill, minmax(var(--pg-product-width, 232px), 1fr))', gap: look === 'rows' ? 0 : 'var(--pb-gap)', alignContent: 'start', gridAutoRows: 'max-content' }}
        >
          {rows.map((row) => (
            <ProductCardItem
              key={row.id}
              look={look}
              tone={toneOf(row, view.rows)}
              row={row}
              currency={currency}
              currencyPosition={currencyPosition}
              controls={
                view.canWrite ? (
                  <div className="flex flex-wrap items-center" style={{ gap: 6, marginTop: 8 }}>
                    <button
                      type="button"
                      data-testid={`product-card-dec-${row.id}`}
                      aria-label={t('widgets.stockTable.decrease')}
                      disabled={disabled || row.stock < 1}
                      style={smallButton}
                      onClick={() => view.dispatch({ type: 'stock/adjust', productId: row.id, delta: -1 })}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      data-testid={`product-card-inc-${row.id}`}
                      aria-label={t('widgets.stockTable.increase')}
                      disabled={disabled}
                      style={smallButton}
                      onClick={() => view.dispatch({ type: 'stock/adjust', productId: row.id, delta: 1 })}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      data-testid={`product-card-restock-${row.id}`}
                      disabled={disabled || row.threshold <= 0}
                      style={smallButton}
                      onClick={() => view.dispatch({ type: 'stock/restock', productId: row.id })}
                    >
                      {t('widgets.stockTable.restock')}
                    </button>
                    <label
                      className="flex items-center"
                      style={{ gap: 6, ...mutedTextStyle({ fontSize: 13 }) }}
                    >
                      {t('widgets.stockTable.columnThreshold')}
                      <ThresholdInput
                        id={row.id}
                        value={row.threshold}
                        unit={row.unit}
                        disabled={disabled}
                        onCommit={(threshold) => view.dispatch({ type: 'product/setThreshold', productId: row.id, threshold })}
                      />
                    </label>
                  </div>
                ) : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** A threshold field committed on Enter or blur; anything but a whole number reverts. */
function ThresholdInput({
  id,
  value,
  unit,
  disabled,
  onCommit,
}: {
  readonly id: string;
  readonly value: number;
  readonly unit?: string;
  readonly disabled: boolean;
  readonly onCommit: (value: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const next = Number(text.replace(',', '.'));
    setText(null);
    if (text.trim() !== '' && fitsUnit(next, unit) && next >= 0 && next !== value) onCommit(next);
  };
  return (
    <input
      data-testid={`product-card-threshold-${id}`}
      inputMode="decimal"
      disabled={disabled}
      value={text ?? String(value)}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
      style={{
        width: 52,
        height: 40,
        padding: '0 8px',
        borderRadius: 'var(--pb-radius)',
        border: '1px solid var(--pb-border)',
        background: 'var(--pb-surface)',
        color: 'var(--pb-text)',
      }}
    />
  );
}
