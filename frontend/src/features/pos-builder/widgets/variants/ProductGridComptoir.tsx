import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSales, unitsInCart } from '../salesData';
import { formatCents, withCurrency } from '../../demo/money';
import { perUnit } from '../../demo/quantity';
import { useSampleShop } from '../tradeSamples';
import { EmptyState } from '../primitives';
import { truncateStyle } from '../styles';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { categoryColor } from './palette';
import { initialsOf } from './initials';
import { ProductPhoto, StockNote } from './productTiles';
import { columnsThatFit, sampleStock, stockLeft, stockRow } from './useProductTiles';

interface Tile {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly priceLabel: string;
  readonly inStock: boolean;
  readonly stock: number | null;
  readonly lowStock: boolean;
  readonly inCart: number;
  readonly onSelect?: () => void;
}

/**
 * `product-grid` / `comptoir`: the Comptoir model's till tiles.
 *
 * Large calm tiles on the card colour: a mark tinted with the product family's colour
 * (its initials), how many are already in the ticket, then the name and the price in
 * tabular figures. Every product is listed and the grid scrolls (a till never hides a
 * product because the screen is short). Same data and the same `cart/add` as every grid.
 */
export function ProductGridComptoir({
  columns,
  showPrices,
  showOutOfStock,
  photoSize,
  showStock = false,
  currency = 'EUR',
  currencyPosition = 'before',
}: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sales = useSales();

  const tiles: readonly Tile[] = sales
    ? sales.filteredProducts.map((product) => {
        const inStock = product.stock > 0;
        return {
          id: product.id,
          name: product.name,
          category: product.category,
          priceLabel: `${formatCents(product.priceCents, currency, currencyPosition)}${perUnit(product.unit)}`,
          inStock,
          stock: stockLeft(product.stock),
          lowStock: inStock && product.stock <= product.lowStockThreshold,
          inCart: unitsInCart(sales.cart, product.id),
          onSelect: inStock ? () => sales.dispatch({ type: 'cart/add', productId: product.id }) : undefined,
        };
      })
    : samples.products.map((product, index) => ({
        id: product.id,
        name: product.name,
        category: product.category,
        priceLabel: withCurrency(String(product.price), currency, currencyPosition),
        inStock: product.inStock,
        stock: product.inStock ? sampleStock(index) : 0,
        lowStock: false,
        inCart: samples.cart.find((line) => line.id === product.id)?.quantity ?? 0,
      }));

  const visible = showOutOfStock ? tiles : tiles.filter((tile) => tile.inStock);
  const cols = Math.max(2, Math.min(6, Math.round(columns)));

  if (visible.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="comptoir"
      className="h-full overflow-y-auto"
      style={{
        display: 'grid',
        gridTemplateColumns: columnsThatFit(cols, 12, 110),
        gridAutoRows: `minmax(${84 + photoPx(40, photoSize) + stockRow(showStock)}px, auto)`,
        gap: 12,
        alignContent: 'start',
        padding: 2,
      }}
    >
      {visible.map((tile) => {
        const color = categoryColor(tile.category, sales?.categories);
        return (
          <button
            key={tile.id}
            type="button"
            data-testid={`product-card-${tile.id}`}
            data-in-stock={tile.inStock ? 'true' : 'false'}
            aria-label={`${tile.name}${showPrices ? `, ${tile.priceLabel}` : ''}${tile.inCart ? `, ${t('widgets.variants.inTicket', { count: tile.inCart })}` : ''}`}
            onClick={tile.onSelect}
            disabled={!tile.inStock}
            className="flex min-w-0 flex-col justify-between text-left transition-transform active:scale-[0.97]"
            style={{
              gap: 10,
              padding: 12,
              borderRadius: 'calc(var(--pb-radius) + 4px)',
              border: '1px solid var(--pb-border)',
              background: 'var(--pb-surface)',
              color: 'var(--pb-text)',
              fontFamily: 'inherit',
              cursor: tile.onSelect ? 'pointer' : 'default',
              opacity: tile.inStock ? 1 : 0.45,
            }}
          >
            <span className="flex items-start justify-between" style={{ gap: 8 }}>
              <span
                aria-hidden
                className="inline-flex items-center justify-center overflow-hidden"
                style={{
                  width: photoPx(40, photoSize),
                  height: photoPx(40, photoSize),
                  borderRadius: 'var(--pb-radius)',
                  background: `color-mix(in srgb, ${color} 18%, var(--pb-surface))`,
                  color: `color-mix(in srgb, ${color} 60%, var(--pb-text))`,
                  fontWeight: 800,
                  fontSize: 14,
                }}
              >
                {sales?.images?.[tile.id] ? <ProductPhoto image={sales.images[tile.id]!} /> : initialsOf(tile.name)}
              </span>
              {tile.inCart > 0 ? (
                <span
                  data-testid={`product-in-cart-${tile.id}`}
                  className="inline-flex items-center justify-center tabular-nums"
                  style={{
                    minWidth: 28,
                    height: 28,
                    padding: '0 8px',
                    borderRadius: 999,
                    background: 'var(--pb-primary)',
                    color: 'var(--pb-on-primary, #FFFFFF)',
                    fontWeight: 800,
                    fontSize: 14,
                  }}
                >
                  {tile.inCart}
                </span>
              ) : null}
            </span>
            <span className="flex min-w-0 flex-col" style={{ gap: 2 }}>
              <span style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{tile.name}</span>
              {showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
              {showPrices ? (
                <span className="tabular-nums" style={{ ...truncateStyle, fontSize: 15, color: 'var(--pb-muted)' }}>
                  {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
