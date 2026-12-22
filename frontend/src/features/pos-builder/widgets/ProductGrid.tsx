import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';
import { useSales, type ProductImage } from './salesData';
import { categoryColor } from './variants/palette';
import { FamilyIcon, ProductPhoto, StockNote } from './variants/productTiles';
import { sampleStock, stockLeft } from './variants/useProductTiles';
import type { DemoProduct } from '../demo/demoData';
import { formatCents, withCurrency } from '../demo/money';
import { perUnit } from '../demo/quantity';
import type { MockProduct } from './mockData';
import { useSampleShop } from './tradeSamples';
import { EmptyState } from './primitives';
import { cardStyle, clampStyle, mutedTextStyle, truncateStyle } from './styles';
import { photoPx } from './photoSize';
import { useMeasuredBox } from './useMeasuredBox';
import {
  PRODUCT_GRID_MAX_COLUMNS,
  columnsForWidth,
  gridRowsThatFit,
} from './productGridLayout';

/**
 * `product-grid` — the sellable catalogue.
 *
 * COLUMN COUNT IS THE MINIMUM OF WHAT WAS ASKED FOR AND WHAT FITS.
 *
 * Phase 4 wrote `repeat(${safeColumns}, minmax(0, 1fr))` while the doc comment
 * above claimed `auto-fill`; the template never auto-filled, so a designer asking
 * for 6 columns in a 4-column-wide box got six 60px-wide cards with truncated
 * names and no visual indication that something was wrong. The measured box fixes
 * that: the column count is capped by what actually fits.
 *
 * IN PREVIEW the catalogue comes from the demo: it follows the active category
 * pill and the search box, dims an out-of-stock product and refuses its click, and
 * tags a low-stock one. A click dispatches `cart/add`. With no demo mounted the
 * cards are the static mock set, unchanged.
 */

/** How much room a product's photo takes, against the size its style was drawn for. */
export type PhotoSize = 'small' | 'medium' | 'large';

export interface ProductGridProps {
  readonly columns: number;
  readonly showPrices: boolean;
  readonly showGlyphs: boolean;
  readonly showOutOfStock: boolean;
  readonly photoSize?: PhotoSize;
  /** Units left under each name; offered to the shops that count their stock. */
  readonly showStock?: boolean;
  /** Brand currency code, e.g. `EUR`. */
  readonly currency?: string;
  readonly currencyPosition?: 'before' | 'after';
}

interface GridCard {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly glyph: string;
  readonly color: string;
  readonly image: ProductImage | null;
  readonly priceLabel: string;
  readonly inStock: boolean;
  readonly lowStock: boolean;
  readonly stock: number | null;
  readonly onSelect?: () => void;
}

export function ProductGrid({
  columns,
  showPrices,
  showGlyphs,
  showOutOfStock,
  photoSize = 'medium',
  showStock = false,
  currency = 'EUR',
  currencyPosition = 'before',
}: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();
  const requestedColumns = Math.max(1, Math.min(PRODUCT_GRID_MAX_COLUMNS, Math.round(columns)));
  const { ref, width, height } = useMeasuredBox<HTMLDivElement>();

  const products: readonly GridCard[] = sales
    ? demoCards(sales.filteredProducts, currency, currencyPosition, (productId) =>
        sales.dispatch({ type: 'cart/add', productId }),
        sales.categories,
        sales.images,
      )
    : samples.products.map((product, index) => staticCard(product, currency, currencyPosition, index));

  const visibleSource = showOutOfStock ? products : products.filter((product) => product.inStock);

  // Unmeasured (first paint, or no observer): honour the designer's intent rather
  // than flashing a single column until the callback lands.
  const resolvedColumns =
    width > 0 ? Math.min(requestedColumns, columnsForWidth(width)) : requestedColumns;

  // Whole rows only. `Infinity` (unmeasured) keeps the full catalogue.
  const rows = gridRowsThatFit(height);
  // On a till (and in Preview) the grid scrolls: a product past the last row must stay
  // reachable. Only the still picture of the editor is cut to whole rows.
  const visible = Number.isFinite(rows) && !sales
    ? visibleSource.slice(0, rows * resolvedColumns)
    : visibleSource;

  if (visibleSource.length === 0) {
    return <EmptyState label={t('widgets.productGrid.empty')} />;
  }

  return (
    <div
      ref={ref}
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-requested-columns={requestedColumns}
      data-pb-columns={resolvedColumns}
      style={{
        ...cardStyle({ padding: 'calc(var(--pb-pad) / 2)' }),
        display: 'grid',
        gridTemplateColumns: `repeat(${resolvedColumns}, minmax(0, 1fr))`,
        gap: 'var(--pb-gap)',
        height: '100%',
        alignContent: 'start',
        overflowX: 'hidden',
        overflowY: sales ? 'auto' : 'hidden',
      }}
    >
      {visible.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          showPrice={showPrices}
          showGlyph={showGlyphs}
          photoHeight={photoPx(56, photoSize)}
          showStock={showStock}
        />
      ))}
    </div>
  );
}

function staticCard(
  product: MockProduct,
  currency: string,
  currencyPosition: 'before' | 'after',
  index: number,
): GridCard {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    glyph: product.glyph,
    color: categoryColor(product.category),
    image: null,
    priceLabel: formatAmount(product.price, currency, currencyPosition),
    inStock: product.inStock,
    stock: product.inStock ? sampleStock(index) : 0,
    lowStock: false,
  };
}

function demoCards(
  filtered: readonly DemoProduct[],
  currency: string,
  currencyPosition: 'before' | 'after',
  add: (productId: string) => void,
  categories: readonly string[],
  images: Readonly<Record<string, ProductImage>> | undefined,
): readonly GridCard[] {
  return filtered.map((product) => {
    const inStock = product.stock > 0;
    return {
      id: product.id,
      name: product.name,
      category: product.category,
      glyph: product.emoji,
      color: categoryColor(product.category, categories),
      image: images?.[product.id] ?? null,
      priceLabel: `${formatCents(product.priceCents, currency, currencyPosition)}${perUnit(product.unit)}`,
      inStock,
      stock: stockLeft(product.stock),
      lowStock: inStock && product.stock <= product.lowStockThreshold,
      // Out of stock is announced and inert: no handler, so the click does nothing.
      onSelect: inStock ? () => add(product.id) : undefined,
    };
  });
}

function formatAmount(value: string, currency: string, position: 'before' | 'after'): string {
  return withCurrency(String(value), currency, position);
}

function ProductCard({
  product,
  showPrice,
  showGlyph,
  photoHeight,
  showStock,
}: {
  readonly product: GridCard;
  readonly showPrice: boolean;
  readonly showGlyph: boolean;
  readonly photoHeight: number;
  readonly showStock: boolean;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const clickable = Boolean(product.onSelect);

  return (
    <article
      data-testid={`product-card-${product.id}`}
      data-pb-card={product.id}
      data-in-stock={product.inStock}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={product.onSelect}
      onKeyDown={
        product.onSelect
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                product.onSelect?.();
              }
            }
          : undefined
      }
      className="flex min-w-0 flex-col"
      style={{
        gap: 2,
        padding: 'calc(var(--pb-pad) / 2)',
        border: '1px solid var(--pb-border)',
        borderRadius: 'var(--pb-radius)',
        background: 'var(--pb-surface)',
        // Out-of-stock is announced, not greyed: a whole-card 55% opacity made the
        // "Out of stock" label itself unreadable (2.8:1 in dark). Only the decorative
        // glyph fades; the price is struck through and the label is in the danger colour.
        cursor: clickable ? 'pointer' : undefined,
      }}
    >
      {/* The image band is always drawn; `showGlyphs` only removes the stand-in
          image inside it, so the card keeps its shape without a photo. */}
      <div
        className="flex w-full items-center justify-center"
        style={{
          height: photoHeight,
          flexShrink: 0,
          overflow: 'hidden',
          color: `color-mix(in srgb, ${product.color} 72%, var(--pb-text))`,
          borderRadius: 'calc(var(--pb-radius) * 0.6)',
          background: `color-mix(in srgb, ${product.color} 14%, var(--pb-surface))`,
          fontSize: 'calc(var(--pb-font-size) * 1.6)',
          lineHeight: 1,
        }}
      >
        {product.image ? (
          <ProductPhoto image={product.image} />
        ) : showGlyph ? (
          <FamilyIcon category={product.category} size={Math.round(photoHeight * 0.43)} style={product.inStock ? undefined : { opacity: 0.4 }} />
        ) : null}
      </div>
      <span style={{ ...truncateStyle, fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.85)' }}>
        {product.name}
      </span>
      <span
        className="w-fit"
        style={mutedTextStyle({
          ...truncateStyle,
          padding: '0 6px',
          borderRadius: 9999,
          background: 'color-mix(in srgb, var(--pb-muted) 12%, var(--pb-surface))',
          fontSize: 'calc(var(--pb-font-size) * 0.66)',
        })}
      >
        {product.category}
      </span>
      {showStock ? <StockNote stock={product.stock} low={product.lowStock} /> : null}
      {showPrice ? (
        <span
          style={{
            ...truncateStyle,
            fontWeight: 700,
            color: product.inStock ? 'var(--pb-primary-text, var(--pb-primary))' : 'var(--pb-muted)',
            textDecoration: product.inStock ? undefined : 'line-through',
            fontSize: 'calc(var(--pb-font-size) * 0.85)',
          }}
        >
          {product.priceLabel}
        </span>
      ) : null}
      {!product.inStock ? (
        <span style={{ ...clampStyle(1), color: 'var(--pb-danger)', fontWeight: 600, fontSize: 'calc(var(--pb-font-size) * 0.7)' }}>
          {t('widgets.productGrid.outOfStock')}
        </span>
      ) : null}
      {product.lowStock ? (
        <span
          data-testid={`product-low-stock-${product.id}`}
          style={{
            ...truncateStyle,
            ...clampStyle(1),
            fontSize: 'calc(var(--pb-font-size) * 0.7)',
            color: 'var(--pb-warning)',
            fontWeight: 600,
          }}
        >
          {t('widgets.productGrid.lowStock')}
        </span>
      ) : null}
    </article>
  );
}
