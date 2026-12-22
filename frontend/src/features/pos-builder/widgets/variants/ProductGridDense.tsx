import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { cardStyle, truncateStyle } from '../styles';
import type { ProductGridProps } from '../ProductGrid';
import { TileButton } from './productTiles';
import { columnsThatFit, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `dense`: the Analytique model's catalogue.
 *
 * The most products on one screen: two (or three) columns of 46px lines, each with its
 * family's colour mark, the units on hand (orange when low) and the price aligned on the
 * right. For shops with a long catalogue: grocery, pharmacy, retail.
 */
export function ProductGridDense(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  const columns = Math.max(1, Math.min(3, Math.round(props.columns)));

  return (
    <div
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="dense"
      style={{ ...cardStyle({ padding: 0 }), height: '100%', overflowX: 'hidden', overflowY: 'auto' }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: columnsThatFit(columns, 0, 220), marginInlineEnd: -1 }}>
        {tiles.map((tile) => (
          <TileButton
            key={tile.id}
            tile={tile}
            showPrice={props.showPrices}
            className="flex items-center"
            style={{
              height: 46,
              gap: 10,
              padding: '0 14px 0 0',
              borderBottom: '1px solid var(--pb-border)',
              borderInlineEnd: '1px solid var(--pb-border)',
              background: tile.inCart ? 'color-mix(in srgb, var(--pb-primary) 9%, var(--pb-surface))' : 'transparent',
              opacity: tile.inStock ? 1 : 0.5,
              fontSize: 14,
            }}
          >
            <span aria-hidden style={{ width: 4, height: 24, flexShrink: 0, borderRadius: '0 3px 3px 0', background: tile.color }} />
            <span className="flex-1" style={{ ...truncateStyle, fontWeight: 600 }}>{tile.name}</span>
            {tile.inCart ? (
              <span
                data-testid={`product-in-cart-${tile.id}`}
                className="inline-flex shrink-0 items-center justify-center tabular-nums"
                style={{ minWidth: 22, height: 22, padding: '0 6px', borderRadius: 6, background: 'var(--pb-primary)', color: 'var(--pb-on-primary, #FFFFFF)', fontSize: 12, fontWeight: 700 }}
              >
                {tile.inCart}
              </span>
            ) : null}
            {tile.stock !== null && tile.inStock ? (
              <span
                className="shrink-0 tabular-nums"
                title={t(tile.lowStock ? 'widgets.productGrid.lowStock' : 'widgets.variants.inStock')}
                style={{ fontSize: 12, fontWeight: tile.lowStock ? 700 : 400, color: tile.lowStock ? 'var(--pb-warning)' : 'var(--pb-muted)' }}
              >
                {tile.stock}
              </span>
            ) : null}
            {props.showPrices ? (
              <span className="shrink-0 text-right tabular-nums" style={{ minWidth: 72, fontWeight: 600 }}>
                {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
              </span>
            ) : null}
          </TileButton>
        ))}
      </div>
    </div>
  );
}
