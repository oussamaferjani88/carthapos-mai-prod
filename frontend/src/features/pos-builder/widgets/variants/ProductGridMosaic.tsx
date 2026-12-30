import type { CSSProperties } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { photoPx } from '../photoSize';
import { EmptyState } from '../primitives';
import type { ProductGridProps } from '../ProductGrid';
import { useSales } from '../salesData';
import { useMeasuredBox } from '../useMeasuredBox';
import { useFamilies } from './families';
import { familySpans, productSpans, type Span } from './mosaicLayout';
import { vivid } from './palette';
import { FamilyIcon, InCartBadge, ProductPhoto, StockNote, TileButton } from './productTiles';
import { gridStyle, stockRow, twoLines, useProductTiles, type ProductTile } from './useProductTiles';

const GAP = 8;
/** The dark foot of a photo, so that white words read on any picture. */
const PHOTO_SHADE = 'linear-gradient(180deg, rgba(10, 12, 16, 0) 22%, rgba(10, 12, 16, 0.5) 58%, rgba(10, 12, 16, 0.86) 100%)';
/** On a short tile the words cover most of the photo: darker all over. */
const SHORT_SHADE = 'linear-gradient(180deg, rgba(10, 12, 16, 0.42) 0%, rgba(10, 12, 16, 0.86) 100%)';

const spanStyle = ({ cols, rows }: Span): CSSProperties => ({ gridColumn: cols > 1 ? `span ${cols}` : undefined, gridRow: rows > 1 ? `span ${rows}` : undefined });

/** A product as a full tile: its photo under white words, or a plain tile when it has none. */
export function PhotoTile({ tile, showPrice, showStock, big = false, plain, style }: {
  readonly tile: ProductTile;
  readonly showPrice: boolean;
  readonly showStock?: boolean;
  readonly big?: boolean;
  /** What a product without a photo is painted with. */
  readonly plain: CSSProperties;
  readonly style?: CSSProperties;
}) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const photo = tile.image !== null;
  return (
    <TileButton
      tile={tile}
      showPrice={showPrice}
      className="relative flex flex-col justify-end overflow-hidden"
      style={{
        padding: big ? '12px 14px' : '9px 12px',
        borderRadius: 'calc(var(--pb-radius) - 2px)',
        ...(photo ? { background: '#15181D', color: '#FFFFFF' } : plain),
        boxShadow: tile.inCart ? 'inset 0 0 0 3px var(--pb-primary)' : undefined,
        opacity: tile.inStock ? 1 : 0.45,
        ...style,
      }}
    >
      {photo ? (
        <>
          <span aria-hidden className="absolute inset-0"><ProductPhoto image={tile.image!} /></span>
          <span aria-hidden className="absolute inset-0" style={{ background: big ? PHOTO_SHADE : SHORT_SHADE, boxShadow: tile.inCart ? 'inset 0 0 0 3px var(--pb-primary)' : undefined, borderRadius: 'inherit' }} />
        </>
      ) : null}
      <span style={{ position: 'absolute', insetBlockStart: 8, insetInlineEnd: 8 }}>
        <InCartBadge tile={tile} style={{ minWidth: 26, height: 26, fontSize: 13 }} />
      </span>
      <span className="relative" style={{ ...twoLines, WebkitLineClamp: big ? 2 : 1, overflowWrap: 'anywhere', fontSize: big ? 17 : 14.5, fontWeight: 700, lineHeight: 1.2 }}>{tile.name}</span>
      {showPrice || showStock ? (
        <span className="relative flex min-w-0 items-baseline justify-between" style={{ gap: 6 }}>
          {showPrice ? (
            <span className="tabular-nums" style={{ fontSize: big ? 14.5 : 13.5, fontWeight: 600, whiteSpace: 'nowrap', opacity: 0.92 }}>
              {tile.inStock ? tile.priceLabel : t('widgets.productGrid.outOfStock')}
            </span>
          ) : <span />}
          {showStock ? <StockNote stock={tile.stock} low={tile.lowStock} style={photo ? { color: '#FFFFFF', fontWeight: tile.lowStock ? 800 : 500 } : undefined} /> : null}
        </span>
      ) : null}
    </TileButton>
  );
}

/**
 * `product-grid` / `mosaic`: the Mosaïque model. Families and products in ONE grid: the
 * families first, whole tiles of colour in several sizes, then the products, on their photo.
 * Opening a family leaves only its products, with a tile to come back. So this grid needs
 * no families' bar beside it.
 */
export function ProductGridMosaic(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { ref, width, measured } = useMeasuredBox<HTMLDivElement>();
  const tiles = useProductTiles(props);
  const families = useFamilies();
  const searching = Boolean(useSales()?.searchQuery.trim());
  const asked = Math.max(2, Math.min(6, Math.round(props.columns)));
  const columns = measured ? Math.max(2, Math.min(asked, Math.floor(width / 128))) : asked;

  const all = families.find((family) => family.all);
  const open = families.find((family) => family.active && !family.all);
  const shown = searching || open ? [] : families.filter((family) => !family.all);
  const familySizes = familySpans(shown.length, columns);
  const productSizes = productSpans(tiles.length, columns);
  const row = photoPx(66, props.photoSize) + stockRow(false);

  return (
    <div
      ref={ref}
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="mosaic"
      style={{ ...gridStyle(columns, row, GAP), gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoFlow: 'dense' }}
    >
      {open && all && !searching ? (
        <button
          type="button"
          data-testid={`category-pill-${all.key}`}
          onClick={all.onSelect}
          className="flex min-w-0 items-center text-start"
          style={{ gridColumn: '1 / -1', gap: 10, padding: '0 14px', border: 'none', borderRadius: 'calc(var(--pb-radius) - 2px)', background: vivid(open.color), color: '#FFFFFF', fontFamily: 'inherit', cursor: 'pointer' }}
        >
          <ChevronLeft aria-hidden className="rtl:rotate-180" style={{ width: 22, height: 22, flexShrink: 0 }} />
          <span style={{ fontSize: 17, fontWeight: 700 }}>{open.label}</span>
          <span style={{ fontSize: 13.5, fontWeight: 500, marginInlineStart: 'auto' }}>{t('widgets.variants.allFamilies')}</span>
        </button>
      ) : null}
      {shown.map((family, index) => {
        const size = familySizes[index]!;
        const big = size.rows > 1;
        return (
          <button
            key={family.key}
            type="button"
            data-testid={`category-pill-${family.key}`}
            onClick={family.onSelect}
            className={`flex min-w-0 text-start transition-transform active:scale-[0.97] ${big ? 'flex-col justify-between' : 'items-center'}`}
            style={{
              ...spanStyle(size),
              gap: 10,
              padding: big ? '12px 14px' : '0 14px',
              border: 'none',
              borderRadius: 'calc(var(--pb-radius) - 2px)',
              background: vivid(family.color),
              color: '#FFFFFF',
              fontFamily: 'inherit',
              cursor: family.onSelect ? 'pointer' : 'default',
            }}
          >
            <FamilyIcon category={family.label} size={big ? 24 : 20} style={{ strokeWidth: 1.8 }} />
            <span className="flex min-w-0 max-w-full flex-col">
              <span style={{ ...twoLines, WebkitLineClamp: big ? 2 : 1, fontSize: big ? 18 : 15, fontWeight: 700, lineHeight: 1.2 }}>{family.label}</span>
              {family.count > 0 ? <span style={{ fontSize: 13, fontWeight: 500 }}>{t('widgets.variants.itemCount', { count: family.count })}</span> : null}
            </span>
          </button>
        );
      })}
      {tiles.map((tile, index) => {
        const size = productSizes[index]!;
        return (
          <PhotoTile
            key={tile.id}
            tile={tile}
            showPrice={props.showPrices}
            showStock={props.showStock}
            big={size.rows > 1}
            plain={{ background: 'color-mix(in srgb, var(--pb-text) 6%, var(--pb-surface))' }}
            style={spanStyle(size)}
          />
        );
      })}
      {tiles.length === 0 ? <div style={{ gridColumn: '1 / -1' }}><EmptyState label={t('widgets.productGrid.empty')} /></div> : null}
    </div>
  );
}

/**
 * `product-grid` / `poster`: the Nocturne model. Tall photo tiles for a dark room, the first
 * two larger; a product without a photo glows faintly in its family's colour.
 */
export function ProductGridPoster(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { ref, width, measured } = useMeasuredBox<HTMLDivElement>();
  const tiles = useProductTiles(props);
  const asked = Math.max(2, Math.min(6, Math.round(props.columns)));
  const columns = measured ? Math.max(2, Math.min(asked, Math.floor(width / 128))) : asked;
  const sizes = productSpans(tiles.length, columns);

  return (
    <div
      ref={ref}
      aria-label={t('widgets.productGrid.name')}
      data-testid="product-grid"
      data-pb-variant="poster"
      style={{ ...gridStyle(columns, photoPx(96, props.photoSize), 10), gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoFlow: 'dense' }}
    >
      {tiles.length === 0 ? <div style={{ gridColumn: '1 / -1' }}><EmptyState label={t('widgets.productGrid.empty')} /></div> : null}
      {tiles.map((tile, index) => (
        <PhotoTile
          key={tile.id}
          tile={tile}
          showPrice={props.showPrices}
          showStock={props.showStock}
          big={sizes[index]!.rows > 1}
          plain={{ background: `linear-gradient(150deg, color-mix(in srgb, ${vivid(tile.color)} 46%, var(--pb-surface)) 0%, var(--pb-surface) 78%)`, border: '1px solid var(--pb-border)' }}
          style={spanStyle(sizes[index]!)}
        />
      ))}
    </div>
  );
}

/**
 * `product-grid` / `studio`: the Studio model. Large even photo tiles, what is left in stock
 * in a corner; a product without a photo shows its family's icon.
 */
export function ProductGridStudio(props: ProductGridProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const tiles = useProductTiles(props);
  if (tiles.length === 0) return <EmptyState label={t('widgets.productGrid.empty')} />;
  return (
    <div aria-label={t('widgets.productGrid.name')} data-testid="product-grid" data-pb-variant="studio" style={gridStyle(props.columns, photoPx(138, props.photoSize), 12)}>
      {tiles.map((tile) => (
        <div key={tile.id} className="relative grid min-w-0">
          <PhotoTile tile={tile} showPrice={props.showPrices} big plain={{ background: 'var(--pb-surface)', border: '1px solid var(--pb-border)' }} />
          {tile.image ? null : (
            <span aria-hidden className="pointer-events-none absolute" style={{ insetBlockStart: 14, insetInlineStart: 14, color: 'var(--pb-primary-text, var(--pb-primary))' }}>
              <FamilyIcon category={tile.category} size={26} />
            </span>
          )}
          {props.showStock && tile.stock !== null && tile.stock > 0 && !tile.inCart ? (
            <span
              data-testid="product-stock"
              className="pointer-events-none absolute tabular-nums"
              style={{ insetBlockStart: 8, insetInlineEnd: 8, padding: '3px 8px', borderRadius: 6, background: tile.lowStock ? 'var(--pb-warning)' : 'rgba(15, 18, 23, 0.74)', color: tile.lowStock ? '#1A1405' : '#FFFFFF', fontSize: 12.5, fontWeight: 700 }}
            >
              {tile.stock}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
