import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { gridStyle, stockRow, twoLines, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `keys`: the Express model's big keys.
 *
 * For the rush: very large solid keys in the family's colour, a name readable from a
 * metre away, the price under it and a thick lower edge like a real key. White text at
 * AA on every family colour.
 */
export function ProductGridKeys(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="keys" style={gridStyle(props.columns, 80 + photoPx(48, props.photoSize) + stockRow(props.showStock), 10)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col justify-between overflow-hidden"
          style={{
            padding: '14px 16px 18px',
            borderRadius: 'calc(var(--pb-radius) + 4px)',
            background: tile.color,
            color: '#FFFFFF',
            boxShadow: 'inset 0 -6px 0 rgba(0, 0, 0, 0.2)',
            opacity: tile.inStock ? 1 : 0.4,
          }}
        >
          {tile.image ? (
            <span aria-hidden style={{ position: 'absolute', insetBlockEnd: 16, insetInlineEnd: 12, width: photoPx(48, props.photoSize), height: photoPx(48, props.photoSize), borderRadius: 999, overflow: 'hidden', border: '2px solid rgba(255,255,255,0.75)' }}>
              <ProductPhoto image={tile.image} />
            </span>
          ) : null}
          <span className="flex items-start justify-between" style={{ gap: 8 }}>
            <span style={{ ...twoLines, fontSize: 20, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.01em' }}>{tile.name}</span>
            <InCartBadge tile={tile} style={{ background: '#FFFFFF', color: '#14171A', flexShrink: 0 }} />
          </span>
          {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} style={{ color: 'inherit', opacity: 0.85 }} /> : null}
          {props.showPrices ? (
            <span className="tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
              {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
            </span>
          ) : null}
        </TileButton>
      ))}
    </div>
  );
}
