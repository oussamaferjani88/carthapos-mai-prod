import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { FamilyIcon, InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { gridStyle, stockRow, twoLines, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `glow`: the Nuit model's bar cards.
 *
 * Made for a dim room: cards barely lighter than the page, lit from one corner by the
 * family's colour, with its icon as a large watermark and the price in the brand colour.
 * On a light theme the same light becomes a soft tint.
 */
export function ProductGridGlow(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="glow" style={gridStyle(props.columns, 72 + photoPx(46, props.photoSize) + stockRow(props.showStock), 10)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col justify-between overflow-hidden"
          style={{
            padding: 14,
            borderRadius: 'calc(var(--pb-radius) + 2px)',
            border: `1px solid ${tile.inCart ? 'var(--pb-primary)' : 'var(--pb-border)'}`,
            background: `radial-gradient(120% 110% at 100% 0%, color-mix(in srgb, ${tile.color} 44%, var(--pb-surface)) 0%, var(--pb-surface) 62%)`,
            opacity: tile.inStock ? 1 : 0.42,
          }}
        >
          {tile.image ? (
            <span aria-hidden style={{ position: 'absolute', insetBlockStart: 10, insetInlineEnd: 10, width: photoPx(46, props.photoSize), height: photoPx(46, props.photoSize), borderRadius: 10, overflow: 'hidden' }}>
              <ProductPhoto image={tile.image} />
            </span>
          ) : (
            <FamilyIcon
              category={tile.category}
              size={photoPx(38, props.photoSize)}
              style={{ position: 'absolute', insetBlockStart: 12, insetInlineEnd: 12, strokeWidth: 1.3, color: `color-mix(in srgb, ${tile.color} 42%, var(--pb-text))`, opacity: 0.75 }}
            />
          )}
          <span style={{ height: Math.max(28, photoPx(46, props.photoSize) - 8) }}>
            <InCartBadge tile={tile} />
          </span>
          <span className="flex min-w-0 flex-col" style={{ gap: 3 }}>
            <span style={{ ...twoLines, fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>{tile.name}</span>
            {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
            {props.showPrices ? (
              <span className="tabular-nums" style={{ fontSize: 16, fontWeight: 700, color: tile.inStock ? 'var(--pb-primary-text, var(--pb-primary))' : 'var(--pb-muted)' }}>
                {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
              </span>
            ) : null}
          </span>
        </TileButton>
      ))}
    </div>
  );
}
