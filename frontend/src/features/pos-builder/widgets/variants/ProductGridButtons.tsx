import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import type { ProductGridProps } from '../ProductGrid';
import { INK_SURFACE } from '../surfaces';
import { InCartBadge, StockNote, TileButton } from './productTiles';
import { gridStyle, twoLines, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `buttons`: the Service model's kitchen pass.
 *
 * Charcoal buttons with a thick edge in the family's colour: text first (the dish in 17px
 * bold), the price under it, the quantity already ordered in the corner. High contrast,
 * no pictures, four across, for a waiter who knows the menu. Every dish is listed and
 * the grid scrolls; an out-of-stock one is struck through and refuses the tap.
 */
export function ProductGridButtons(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="buttons" style={gridStyle(props.columns, 96, 8)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col justify-between overflow-hidden"
          style={{
            ...INK_SURFACE,
            padding: '12px 12px 12px 18px',
            borderRadius: 'var(--pb-radius)',
            background: 'var(--pb-surface)',
            color: 'var(--pb-text)',
            boxShadow: `inset 7px 0 0 ${tile.color}`,
            opacity: tile.inStock ? 1 : 0.45,
          }}
        >
          <span style={{ ...twoLines, fontSize: 17, fontWeight: 700, lineHeight: 1.2, textDecoration: tile.inStock ? undefined : 'line-through' }}>{tile.name}</span>
          <span className="flex items-end justify-between" style={{ gap: 8, minHeight: 26 }}>
            {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} style={{ color: 'inherit', opacity: 0.85 }} /> : null}
            {props.showPrices ? (
              <span className="tabular-nums" style={{ fontSize: 15, color: 'var(--pb-muted)' }}>
                {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
              </span>
            ) : (
              <span />
            )}
            <InCartBadge tile={tile} style={{ height: 26, background: '#FFFFFF', color: '#14171A' }} />
          </span>
        </TileButton>
      ))}
    </div>
  );
}
