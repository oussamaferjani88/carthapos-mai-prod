import { Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { photoPx } from '../photoSize';
import { EmptyState } from '../primitives';
import type { ProductGridProps } from '../ProductGrid';
import { mutedTextStyle, truncateStyle } from '../styles';
import { lettersOf } from './initials';
import { vivid } from './palette';
import { FamilyIcon, InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { columnsThatFit, gridStyle, stockRow, twoLines, useProductTiles, type ProductTile } from './useProductTiles';

/** The product's photo, or its family's icon on a quiet ground. */
function Picture({ tile, icon }: { readonly tile: ProductTile; readonly icon: number }) {
  return tile.image ? <ProductPhoto image={tile.image} /> : <FamilyIcon category={tile.category} size={icon} style={{ strokeWidth: 1.4 }} />;
}

/**
 * `product-grid` / `showcase`: the Vitrine model. The photo is the tile; name and price on
 * one line under it, then what is left. No box around anything.
 */
export function ProductGridShowcase(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  const photo = photoPx(140, props.photoSize);
  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="showcase" style={{ ...gridStyle(props.columns, photo + 48, 16), padding: 4 }}>
      {tiles.map((tile) => (
        <TileButton key={tile.id} tile={tile} showPrice={props.showPrices} className="flex flex-col" style={{ background: 'transparent', opacity: tile.inStock ? 1 : 0.5 }}>
          <span
            className="relative flex w-full items-center justify-center overflow-hidden"
            style={{
              height: photo,
              flexShrink: 0,
              borderRadius: 'var(--pb-radius)',
              background: 'color-mix(in srgb, var(--pb-text) 6%, var(--pb-surface))',
              color: 'var(--pb-muted)',
              boxShadow: tile.inCart ? '0 0 0 3px var(--pb-primary)' : undefined,
            }}
          >
            <Picture tile={tile} icon={44} />
            <span style={{ position: 'absolute', insetBlockStart: 8, insetInlineEnd: 8 }}><InCartBadge tile={tile} /></span>
          </span>
          <span className="flex min-w-0 items-baseline justify-between" style={{ gap: 8, paddingTop: 8 }}>
            <span style={{ ...truncateStyle, fontSize: 15, fontWeight: 600 }}>{tile.name}</span>
            {props.showPrices ? <span className="shrink-0 tabular-nums" style={{ fontSize: 15, fontWeight: 700 }}>{tile.priceLabel}</span> : null}
          </span>
          {tile.inStock && props.showStock && tile.stock !== null
            ? <StockNote stock={tile.stock} low={tile.lowStock} />
            : <span style={mutedTextStyle({ ...truncateStyle, fontSize: 13 })}>{tile.inStock ? tile.category : t('widgets.productGrid.outOfStock')}</span>}
        </TileButton>
      ))}
    </div>
  );
}

/**
 * `product-grid` / `cards`: the Minute model. Very large photo cards for a hurried counter,
 * the count in a big round mark, a border in the brand colour once it is in the order.
 */
export function ProductGridCards(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  const photo = photoPx(196, props.photoSize);
  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="cards" style={gridStyle(props.columns, photo + 54 + stockRow(props.showStock), 14)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col overflow-hidden"
          style={{ borderRadius: 'calc(var(--pb-radius) + 2px)', border: `${tile.inCart ? 3 : 1}px solid ${tile.inCart ? 'var(--pb-primary)' : 'var(--pb-border)'}`, background: 'var(--pb-surface)', opacity: tile.inStock ? 1 : 0.5 }}
        >
          <span className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden" style={{ minHeight: photo - 6, maxHeight: photo, background: `color-mix(in srgb, ${vivid(tile.color)} 14%, var(--pb-surface))`, color: `color-mix(in srgb, ${vivid(tile.color)} 80%, var(--pb-text))` }}>
            <Picture tile={tile} icon={64} />
          </span>
          <span style={{ position: 'absolute', insetBlockStart: 12, insetInlineEnd: 12 }}><InCartBadge tile={tile} style={{ minWidth: 40, height: 40, fontSize: 18 }} /></span>
          <span className="flex min-w-0 shrink-0 items-center justify-between" style={{ gap: 8, minHeight: 50, padding: '6px 14px' }}>
            <span className="flex min-w-0 flex-col">
              <span style={{ ...twoLines, fontSize: 16, fontWeight: 700, lineHeight: 1.15 }}>{tile.name}</span>
              {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
            </span>
            {props.showPrices ? <span className="shrink-0 tabular-nums" style={{ fontSize: 16.5, fontWeight: 700 }}>{tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}</span> : null}
          </span>
        </TileButton>
      ))}
    </div>
  );
}

/**
 * `product-grid` / `letters`: the Initiales model. No photo to take: two large letters on
 * the family's colour, name and price under them. Found by eye from across the counter.
 */
export function ProductGridLetters(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="letters" style={gridStyle(props.columns, 112 + stockRow(props.showStock), 8)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col justify-between overflow-hidden"
          style={{ padding: '8px 12px 10px', borderRadius: 'calc(var(--pb-radius) - 2px)', background: vivid(tile.color), color: '#FFFFFF', opacity: tile.inStock ? 1 : 0.42 }}
        >
          <span aria-hidden style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.02em' }}>{lettersOf(tile.name)}</span>
          <span style={{ position: 'absolute', insetBlockStart: 10, insetInlineEnd: 10 }}>
            <InCartBadge tile={tile} style={{ background: '#FFFFFF', color: '#111317' }} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span style={{ ...twoLines, fontSize: 14, fontWeight: 600, lineHeight: 1.2 }}>{tile.name}</span>
            {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} style={{ color: '#FFFFFF' }} /> : null}
            {props.showPrices ? <span className="tabular-nums" style={{ fontSize: 14, fontWeight: 600 }}>{tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}</span> : null}
          </span>
        </TileButton>
      ))}
    </div>
  );
}

/**
 * `product-grid` / `quick`: the Rayon model's touch keys, for what has no barcode (bread,
 * fruit, bags). Short tiles of colour: the scanner does the rest.
 */
export function ProductGridQuick(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="quick" style={gridStyle(props.columns, 62 + stockRow(props.showStock), 8)}>
      {tiles.map((tile) => (
        <TileButton
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          className="relative flex flex-col justify-center overflow-hidden"
          style={{ padding: '6px 10px', borderRadius: 'calc(var(--pb-radius) - 2px)', background: `color-mix(in srgb, ${vivid(tile.color)} 13%, var(--pb-surface))`, borderInlineStart: `5px solid ${vivid(tile.color)}`, boxShadow: tile.inCart ? `inset 0 0 0 2px ${vivid(tile.color)}` : undefined, opacity: tile.inStock ? 1 : 0.45 }}
        >
          <span style={{ ...twoLines, fontSize: 13.5, fontWeight: 700, lineHeight: 1.2 }}>{tile.name}</span>
          {props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} /> : null}
          {props.showPrices ? <span className="tabular-nums" style={mutedTextStyle({ fontSize: 13, fontWeight: 600 })}>{tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}</span> : null}
        </TileButton>
      ))}
    </div>
  );
}

/**
 * Whole rows to tap, with a mark at the end that says « add » then « added ».
 *   services  Rendez-vous: airy, a round mark, a tick once chosen
 *   results   Officine: more to read (stock on its own column), the chosen rows tinted
 */
function Rows({ look, ...props }: ProductGridProps & { readonly look: 'services' | 'results' }) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  const results = look === 'results';
  const columns = Math.max(1, Math.min(3, Math.round(props.columns)));
  const photo = photoPx(results ? 40 : 46, props.photoSize);
  const mark = results ? 38 : 42;
  return (
    <div
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant={look}
      style={{ display: 'grid', gridTemplateColumns: columnsThatFit(columns, 24, 260), columnGap: 24, gridAutoRows: `minmax(${Math.max(photo + 14, results ? 58 : 66)}px, auto)`, alignContent: 'start', height: '100%', overflowY: 'auto', paddingInline: 4 }}
    >
      {tiles.map((tile) => {
        const chosen = tile.inCart > 0;
        return (
          <TileButton
            key={tile.id}
            tile={tile}
            showPrice={props.showPrices}
            className="flex w-full items-center"
            style={{
              gap: 12,
              padding: results ? '6px 10px' : '8px 4px',
              background: results && chosen ? 'color-mix(in srgb, var(--pb-primary) 12%, var(--pb-surface))' : 'transparent',
              borderRadius: results && chosen ? 'var(--pb-radius)' : 0,
              boxShadow: results && chosen ? undefined : 'inset 0 -1px 0 var(--pb-border)',
              opacity: tile.inStock ? 1 : 0.5,
            }}
          >
            {tile.image ? <span aria-hidden className="shrink-0 overflow-hidden" style={{ width: photo, height: photo, borderRadius: 'calc(var(--pb-radius) - 2px)' }}><ProductPhoto image={tile.image} /></span> : null}
            <span className="flex min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
              <span style={{ ...truncateStyle, fontSize: results ? 15.5 : 16.5, fontWeight: 600 }}>{tile.name}</span>
              <span style={mutedTextStyle({ ...truncateStyle, fontSize: 13 })}>{tile.category}</span>
            </span>
            {!tile.inStock ? <span className="shrink-0" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--pb-danger)' }}>{t('widgets.productGrid.outOfStock')}</span>
              : props.showStock ? <StockNote stock={tile.stock} low={tile.lowStock} style={{ fontSize: 13.5 }} /> : null}
            {props.showPrices ? <span className="shrink-0 text-end tabular-nums" style={{ minWidth: 74, fontSize: 16, fontWeight: 700 }}>{tile.priceLabel}</span> : null}
            <span
              aria-hidden
              className="inline-flex shrink-0 items-center justify-center tabular-nums"
              style={{ width: mark, height: mark, borderRadius: results ? 'var(--pb-radius)' : 999, background: chosen ? 'var(--pb-primary)' : 'color-mix(in srgb, var(--pb-text) 7%, var(--pb-surface))', color: chosen ? 'var(--pb-on-primary, #FFFFFF)' : 'var(--pb-text)', fontSize: 15, fontWeight: 700 }}
            >
              {tile.inCart > 1 || (chosen && results) ? <span data-testid={`product-in-cart-${tile.id}`}>{tile.inCart}</span>
                : chosen ? <span data-testid={`product-in-cart-${tile.id}`}><Check style={{ width: 20, height: 20 }} /></span>
                : <Plus style={{ width: 19, height: 19 }} />}
            </span>
          </TileButton>
        );
      })}
    </div>
  );
}
export const ProductGridServices = (props: ProductGridProps) => <Rows {...props} look="services" />;
export const ProductGridResults = (props: ProductGridProps) => <Rows {...props} look="results" />;
