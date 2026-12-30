import { useTranslation } from 'react-i18next';
import type { CSSProperties } from 'react';

import { formatCents, withCurrency } from '../../demo/money';
import { tilePrice } from '../../demo/quantity';
import type { ProductGridProps } from '../ProductGrid';
import { useSales, type ProductImage, unitsInCart } from '../salesData';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useSampleImages } from '../sampleImages';
import { useSampleShop } from '../tradeSamples';
import { categoryColor } from './palette';

/** What every product style draws: one product, ready to show and to tap. */
export interface ProductTile {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly color: string;
  readonly priceLabel: string;
  readonly inStock: boolean;
  readonly lowStock: boolean;
  /** Units on hand; null when the shop does not count this product. */
  readonly stock: number | null;
  readonly inCart: number;
  readonly image: ProductImage | null;
  readonly onSelect?: () => void;
}

/** The till's "not counted" stock is 99999 (LiveSalesProvider): from 90000 up it is no quantity. */
const COUNTED_BELOW = 90_000;

/** Units on hand, or null for a product the shop does not count. */
export const stockLeft = (stock: number): number | null => (stock < COUNTED_BELOW ? stock : null);
/** Believable numbers for the editor's sample products. */
export const sampleStock = (index: number): number => 24 + ((index * 17) % 60);

/**
 * The products a grid shows, from the live till, the editor's demo or the still sample,
 * in one shape. Every product is returned: the new styles scroll, none hides the end of
 * the catalogue because the screen is short.
 */
export function useProductTiles({ showOutOfStock, currency = 'EUR', currencyPosition = 'before' }: ProductGridProps): readonly ProductTile[] {
  const sales = useSales();
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const samples = useSampleShop();
  const sampleImages = useSampleImages();
  const tiles: readonly ProductTile[] = sales
    ? sales.filteredProducts.map((product) => {
        const inStock = product.stock > 0;
        return {
          id: product.id,
          name: product.name,
          category: product.category,
          color: categoryColor(product.category, sales.categories),
          priceLabel: tilePrice(formatCents(product.priceCents, currency, currencyPosition), product),
          inStock,
          lowStock: inStock && product.stock <= product.lowStockThreshold,
          stock: stockLeft(product.stock),
          inCart: unitsInCart(sales.cart, product.id),
          image: sales.images?.[product.id] ?? sampleImages(product.name),
          onSelect: inStock ? () => sales.dispatch({ type: 'cart/add', productId: product.id }) : undefined,
        };
      })
    : samples.products.map((product, index) => ({
        id: product.id,
        name: product.name,
        category: product.category,
        color: categoryColor(product.category, samples.categories.map((item) => item.label ?? t(item.key))),
        priceLabel: withCurrency(String(product.price), currency, currencyPosition),
        inStock: product.inStock,
        lowStock: false,
        stock: product.inStock ? sampleStock(index) : 0,
        inCart: samples.cart.find((line) => line.id === product.id)?.quantity ?? 0,
        image: sampleImages(product.name),
      }));
  return showOutOfStock ? tiles : tiles.filter((tile) => tile.inStock);
}

/** As many columns as asked, fewer when the card is too narrow for a product to be read. */
export function columnsThatFit(columns: number, gap: number, narrowest: number): string {
  return `repeat(auto-fill, minmax(max(${narrowest}px, calc((100% - ${(columns - 1) * gap}px) / ${columns} - 0.5px)), 1fr))`;
}

/** A scrolling grid of `columns`; `minRow` is the shortest a tile may be. */
/** Room for the « 12 en stock » line: a row of a full grid does not grow by itself. */
export const stockRow = (shown: boolean | undefined): number => (shown ? 20 : 0);

export function gridStyle(columns: number, minRow: number, gap: number): CSSProperties {
  return {
    display: 'grid',
    gridTemplateColumns: columnsThatFit(Math.max(1, Math.min(6, Math.round(columns))), gap, 104),
    gridAutoRows: `minmax(${minRow}px, auto)`,
    gap,
    alignContent: 'start',
    height: '100%',
    overflowY: 'auto',
    padding: 2,
  };
}

export const twoLines: CSSProperties = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  minWidth: 0,
};
