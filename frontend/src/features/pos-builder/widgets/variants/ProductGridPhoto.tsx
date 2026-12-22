import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { truncateStyle } from '../styles';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { FamilyIcon, InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { gridStyle, stockRow, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `photo`: the Galerie model's shop window.
 *
 * The photo first (the one set on the Produits page), the name and price under it. A
 * product without a photo gets a soft backdrop in its family's colour with the family's
 * icon, so the window looks finished from the first day.
 */
export function ProductGridPhoto(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="photo" style={{ ...gridStyle(props.columns, 66 + photoPx(122, props.photoSize) + stockRow(props.showStock), 14), padding: '4px 4px 10px' }}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="flex flex-col overflow-hidden"
          style={{
            borderRadius: 'calc(var(--pb-radius) + 6px)',
            background: 'var(--pb-surface)',
            boxShadow: tile.inCart
              ? '0 0 0 2px var(--pb-primary)'
              : '0 1px 2px rgba(20, 16, 18, 0.07), 0 6px 18px -8px rgba(20, 16, 18, 0.18)',
            opacity: tile.inStock ? 1 : 0.5,
          }}
        >
          <span
            className="relative flex w-full items-center justify-center overflow-hidden"
            style={{
              height: photoPx(122, props.photoSize),
              flexShrink: 0,
              color: `color-mix(in srgb, ${tile.color} 72%, var(--pb-text))`,
              background: `radial-gradient(circle at 50% 120%, color-mix(in srgb, ${tile.color} 40%, var(--pb-surface)) 0%, color-mix(in srgb, ${tile.color} 13%, var(--pb-surface)) 68%)`,
            }}
          >
            {tile.image ? <ProductPhoto image={tile.image} /> : <FamilyIcon category={tile.category} size={photoPx(46, props.photoSize)} style={{ strokeWidth: 1.4 }} />}
            <span style={{ position: 'absolute', insetBlockEnd: 8, insetInlineEnd: 8 }}>
              {tile.inCart ? (
                <InCartBadge tile={tile} style={{ height: 32, minWidth: 32 }} />
              ) : tile.inStock ? (
                <span
                  aria-hidden
                  className="inline-flex items-center justify-center"
                  style={{ width: 32, height: 32, borderRadius: 999, background: 'var(--pb-surface)', color: 'var(--pb-text)', boxShadow: '0 1px 4px rgba(0,0,0,0.18)' }}
                >
                  <Plus style={{ width: 17, height: 17 }} />
                </span>
              ) : null}
            </span>
          </span>
          <span className="flex min-w-0 flex-1 flex-col justify-center" style={{ padding: '9px 12px 11px', gap: 2 }}>
            <span style={{ ...truncateStyle, fontSize: 15, fontWeight: 600 }}>{tile.name}</span>
            {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
            {props.showPrices ? (
              <span className="tabular-nums" style={{ ...truncateStyle, fontSize: 15, fontWeight: 700, color: tile.inStock ? 'var(--pb-primary-text, var(--pb-primary))' : 'var(--pb-muted)' }}>
                {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
              </span>
            ) : null}
          </span>
        </TileButton>
      ))}
    </div>
  );
}
