import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { EmptyState } from '../primitives';
import { mutedTextStyle, truncateStyle } from '../styles';
import { photoPx } from '../photoSize';
import type { ProductGridProps } from '../ProductGrid';
import { ProductPhoto, StockNote } from './productTiles';
import { columnsThatFit, useProductTiles } from './useProductTiles';

/**
 * `product-grid` / `list`: the Épure model's catalogue, type and hairlines only.
 *
 * No boxes and no family colours: the name in 17px, its family in small muted text, the
 * price, and a round "+" that fills with the brand colour once the product is in the
 * ticket. A photo appears only when the product has one. The whole list scrolls.
 */
export function ProductGridList(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  const columns = Math.max(1, Math.min(3, Math.round(props.columns)));

  return (
    <div
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="list"
      style={{ height: '100%', overflowY: 'auto', color: 'var(--pb-text)', fontFamily: 'var(--pb-font)', paddingInlineEnd: 8 }}
    >
      <ul className="m-0 grid list-none p-0" style={{ gridTemplateColumns: columnsThatFit(columns, 28, 230), columnGap: 28 }}>
        {tiles.map((tile) => (
          <li
            key={tile.id}
            data-testid={`product-card-${tile.id}`}
            data-pb-card={tile.id}
            data-in-stock={tile.inStock}
            className="flex min-w-0 items-center"
            style={{ height: 24 + photoPx(44, props.photoSize), gap: 12, borderBottom: '1px solid var(--pb-border)' }}
          >
            {tile.image ? (
              <span aria-hidden className="shrink-0 overflow-hidden" style={{ width: photoPx(44, props.photoSize), height: photoPx(44, props.photoSize), borderRadius: 'var(--pb-radius)' }}>
                <ProductPhoto image={tile.image} />
              </span>
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
              <span style={{ ...truncateStyle, fontSize: 16, fontWeight: 500 }}>{tile.name}</span>
              <span style={mutedTextStyle({ ...truncateStyle, fontSize: 12.5 })}>
                {tile.inStock ? tile.category : `${tile.category} · ${t('widgets.productGrid.outOfStock')}`}
              </span>
            </span>
            {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
            {props.showPrices ? (
              <span
                className="shrink-0 tabular-nums"
                style={{ fontSize: 16, fontWeight: 500, ...(tile.inStock ? {} : { color: 'var(--pb-muted)', textDecoration: 'line-through' }) }}
              >
                {tile.priceLabel}
              </span>
            ) : null}
            <button
              type="button"
              data-testid={`product-add-${tile.id}`}
              aria-label={`${t('widgets.variants.add')} — ${tile.name}${tile.inCart ? `, ${t('widgets.variants.inTicket', { count: tile.inCart })}` : ''}`}
              disabled={!tile.inStock}
              onClick={tile.onSelect}
              className="inline-flex shrink-0 items-center justify-center tabular-nums"
              style={{
                width: 44,
                height: 44,
                borderRadius: 999,
                border: `1px solid ${tile.inCart ? 'var(--pb-primary)' : 'color-mix(in srgb, var(--pb-text) 28%, var(--pb-surface))'}`,
                background: tile.inCart ? 'var(--pb-primary)' : 'transparent',
                color: tile.inCart ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)',
                fontFamily: 'inherit',
                fontSize: 15,
                fontWeight: 600,
                opacity: tile.inStock ? 1 : 0.35,
                cursor: tile.onSelect ? 'pointer' : 'default',
              }}
            >
              {tile.inCart ? tile.inCart : <Plus aria-hidden style={{ width: 18, height: 18 }} />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
