import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { cardStyle, truncateStyle } from '../styles';
import type { ProductGridProps } from '../ProductGrid';
import { StockNote, TileButton } from './productTiles';
import { useProductTiles, type ProductTile } from './useProductTiles';

/**
 * `product-grid` / `menu`: the Bistrot model's carte.
 *
 * The products as a printed menu: one block per family with its title between two rules,
 * then name, dotted leader and price, in as many columns as asked. Each line is a 48px
 * button; what is already on the bill shows as "2 ×" before the name.
 */
export function ProductGridMenu(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;

  const families = new Map<string, ProductTile[]>();
  for (const tile of tiles) families.set(tile.category, [...(families.get(tile.category) ?? []), tile]);

  return (
    <div
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="menu"
      style={{ ...cardStyle({ padding: 8 }), height: '100%', minWidth: 0 }}
    >
      {/* The double frame of a printed carte. */}
      <div
        className="h-full overflow-y-auto"
        style={{
          border: '1px solid color-mix(in srgb, var(--pb-primary) 45%, var(--pb-border))',
          borderRadius: 'calc(var(--pb-radius) - 2px)',
          padding: '14px 22px',
        }}
      >
        <div style={{ columnCount: Math.max(1, Math.min(3, Math.round(props.columns))), columnWidth: 210, columnGap: 40 }}>
          {[...families].map(([family, products]) => (
            <section key={family} aria-label={family} style={{ breakInside: products.length <= 8 ? 'avoid' : undefined, marginBottom: 16 }}>
              <h3 className="flex items-center" style={{ gap: 12, margin: '2px 0 4px', breakAfter: 'avoid', color: 'var(--pb-primary-text, var(--pb-primary))' }}>
                <span aria-hidden style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.35 }} />
                <span style={{ ...truncateStyle, fontSize: 19, fontWeight: 700, fontStyle: 'italic', letterSpacing: '0.01em' }}>{family}</span>
                <span aria-hidden style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.35 }} />
              </h3>
              {products.map((tile) => (
                <TileButton
                  key={tile.id}
                  tile={tile}
                  showPrice={props.showPrices}
                  className="flex w-full items-baseline"
                  style={{
                    gap: 8,
                    minHeight: 46,
                    padding: '11px 8px',
                    margin: '0 -8px',
                    width: 'calc(100% + 16px)',
                    breakInside: 'avoid',
                    borderRadius: 'var(--pb-radius)',
                    background: tile.inCart ? 'color-mix(in srgb, var(--pb-primary) 9%, transparent)' : 'transparent',
                    opacity: tile.inStock ? 1 : 0.5,
                    fontSize: 16,
                  }}
                >
                  {tile.inCart ? (
                    <span data-testid={`product-in-cart-${tile.id}`} className="shrink-0 tabular-nums" style={{ fontWeight: 700, color: 'var(--pb-primary-text, var(--pb-primary))' }}>
                      {tile.inCart} ×
                    </span>
                  ) : null}
                  <span style={{ ...truncateStyle, fontWeight: 600, textDecoration: tile.inStock ? undefined : 'line-through' }}>{tile.name}</span>
                  <span aria-hidden style={{ flex: 1, minWidth: 16, borderBottom: '2px dotted color-mix(in srgb, var(--pb-text) 32%, transparent)', transform: 'translateY(-3px)' }} />
                  {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
                  {props.showPrices ? (
                    <span className="shrink-0 tabular-nums" style={{ fontWeight: 600 }}>
                      {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
                    </span>
                  ) : null}
                </TileButton>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
