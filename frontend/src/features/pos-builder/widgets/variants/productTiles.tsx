import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { ProductImage } from '../salesData';
import { categoryIcon } from './categoryIcon';
import type { ProductTile } from './useProductTiles';

/** The whole tile is the button: same test ids, spoken text and tap in every style. */
export function TileButton({
  tile,
  showPrice,
  className = '',
  style,
  children,
}: {
  readonly tile: ProductTile;
  readonly showPrice: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const spoken = [
    tile.name,
    showPrice ? tile.priceLabel : null,
    tile.inStock ? null : t('widgets.productGrid.outOfStock'),
    tile.inCart ? t('widgets.variants.inTicket', { count: tile.inCart }) : null,
  ].filter(Boolean);
  return (
    <button
      type="button"
      data-testid={`product-card-${tile.id}`}
      data-pb-card={tile.id}
      data-in-stock={tile.inStock ? 'true' : 'false'}
      aria-label={spoken.join(', ')}
      onClick={tile.onSelect}
      aria-disabled={tile.inStock ? undefined : true}
      className={`min-w-0 text-start transition-transform active:scale-[0.97] ${className}`}
      style={{ fontFamily: 'inherit', color: 'var(--pb-text)', border: 'none', cursor: tile.onSelect ? 'pointer' : 'default', ...style }}
    >
      {children}
    </button>
  );
}

/** How many of this product are already in the ticket. */
export function InCartBadge({ tile, style }: { readonly tile: ProductTile; readonly style?: CSSProperties }) {
  if (tile.inCart === 0) return null;
  return (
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
        ...style,
      }}
    >
      {tile.inCart}
    </span>
  );
}

/** « 12 en stock », in the warning colour when it runs low; nothing for a product not counted. */
export function StockNote({ stock, low, style }: { readonly stock: number | null; readonly low: boolean; readonly style?: CSSProperties }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  if (stock === null || stock <= 0) return null;
  return (
    <span
      data-testid="product-stock"
      className="shrink-0 tabular-nums"
      style={{ fontSize: 12.5, fontWeight: low ? 700 : 500, whiteSpace: 'nowrap', color: low ? 'var(--pb-warning)' : 'var(--pb-muted)', ...style }}
    >
      {t('widgets.variants.stockLeft', { count: stock })}
    </span>
  );
}

/** The product's own photo, framed as the shop set it on its Produits page. */
export function ProductPhoto({ image }: { readonly image: ProductImage }) {
  return (
    <img
      src={image.src}
      alt=""
      loading="lazy"
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        objectFit: image.fit ?? 'cover',
        objectPosition: `${image.posX ?? 50}% ${image.posY ?? 50}%`,
        transform: image.zoom && image.zoom !== 1 ? `scale(${image.zoom})` : undefined,
      }}
    />
  );
}

/** The family's line icon: what a product without a photo is recognised by. */
export function FamilyIcon({ category, size, style }: { readonly category: string; readonly size: number; readonly style?: CSSProperties }) {
  const Icon = categoryIcon(category);
  return <Icon aria-hidden style={{ width: size, height: size, flexShrink: 0, ...style }} />;
}
