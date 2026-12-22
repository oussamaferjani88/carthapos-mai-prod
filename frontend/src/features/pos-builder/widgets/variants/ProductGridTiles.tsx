import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { truncateStyle } from '../styles';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { FamilyIcon, InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { gridStyle, stockRow, twoLines, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `tiles`: the Tuiles model, touch-first and cheerful.
 *
 * Each tile is ENTIRELY its family's pastel, with the family's icon (or the product's
 * photo) in a white disc, then the name and the price in the same deep tone. A small dot
 * tells the stock. Every product is listed and the grid scrolls.
 */
export function ProductGridTiles(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="tiles" style={gridStyle(props.columns, 92 + photoPx(58, props.photoSize) + stockRow(props.showStock), 12)}>
      {tiles.map((tile) => {
        // In the ticket the tile is tinted deeper: its price needs more of the text colour.
        const deep = `color-mix(in srgb, ${tile.color} ${tile.inCart ? 45 : 62}%, var(--pb-text))`;
        return (
          <TileButton
            key={tile.id}
            tile={tile}
            showPrice={props.showPrices}
            className="relative flex flex-col items-center justify-center text-center"
            style={{
              gap: 10,
              padding: '14px 10px 12px',
              borderRadius: 'calc(var(--pb-radius) + 8px)',
              background: `color-mix(in srgb, ${tile.color} ${tile.inCart ? 34 : 19}%, var(--pb-surface))`,
              boxShadow: tile.inCart ? `inset 0 0 0 2px ${tile.color}` : undefined,
              color: deep,
              opacity: tile.inStock ? 1 : 0.45,
            }}
          >
            <span
              aria-hidden
              className="inline-flex shrink-0 items-center justify-center overflow-hidden"
              style={{ width: photoPx(58, props.photoSize), height: photoPx(58, props.photoSize), borderRadius: 999, background: 'var(--pb-surface)', color: `color-mix(in srgb, ${tile.color} 80%, var(--pb-text))` }}
            >
              {tile.image ? <ProductPhoto image={tile.image} /> : <FamilyIcon category={tile.category} size={photoPx(28, props.photoSize)} />}
            </span>
            <span className="flex w-full min-w-0 flex-col items-center" style={{ gap: 2 }}>
              <span style={{ ...twoLines, fontSize: 15, fontWeight: 700, lineHeight: 1.2, color: 'var(--pb-text)' }}>{tile.name}</span>
              {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
              {props.showPrices ? (
                <span className="tabular-nums" style={{ ...truncateStyle, maxWidth: '100%', fontSize: 15, fontWeight: 800 }}>
                  {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
                </span>
              ) : null}
            </span>
            {tile.inCart ? (
              <InCartBadge tile={tile} style={{ position: 'absolute', insetBlockStart: 10, insetInlineEnd: 10, background: tile.color, color: '#FFFFFF' }} />
            ) : (
              <span
                aria-hidden
                data-testid={`product-stock-dot-${tile.id}`}
                style={{
                  position: 'absolute',
                  insetBlockStart: 12,
                  insetInlineEnd: 12,
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: !tile.inStock ? 'var(--pb-danger)' : tile.lowStock ? 'var(--pb-warning)' : 'var(--pb-success)',
                  opacity: tile.inStock && !tile.lowStock ? 0.45 : 1,
                }}
              />
            )}
          </TileButton>
        );
      })}
    </div>
  );
}
