import type { Page } from '../contract/layoutDocument';
import {
  blankPage,
  blueprintPage,
  buildBlueprint,
  DASHBOARD_PAGE_ID,
  DASHBOARD_PAGE_NAME,
  posPages,
  SALES_PAGE_ID,
  SALES_PAGE_NAME,
  type BlueprintProps,
  type Spec,
} from '../templates/posPages';

/** The reference pages with a model's own till screen (and Dashboard, when it has one). */
export function modelPages({ sales, dashboard }: { readonly sales: readonly Spec[]; readonly dashboard?: readonly Spec[] }): readonly Page[] {
  return posPages().map((page) => {
    if (page.pageId === SALES_PAGE_ID) {
      return blueprintPage(blankPage(SALES_PAGE_ID, SALES_PAGE_NAME), buildBlueprint(SALES_PAGE_ID, SALES_PAGE_ID, sales));
    }
    if (dashboard && page.pageId === DASHBOARD_PAGE_ID) {
      return blueprintPage(blankPage(DASHBOARD_PAGE_ID, DASHBOARD_PAGE_NAME), buildBlueprint(DASHBOARD_PAGE_ID, undefined, dashboard));
    }
    return page;
  });
}

type Box = readonly [x: number, y: number, w: number, h: number];

/* The till's blocks, placed. Every product and family is always listed. */
export const families = ([x, y, w, h]: Box, props?: BlueprintProps): Spec => ({
  id: 'categories', type: 'category-bar', x, y, w, h, props: { showGlyphs: true, maxItems: 8, ...props },
});
export const products = ([x, y, w, h]: Box, columns: number, props?: BlueprintProps): Spec => ({
  id: 'products', type: 'product-grid', x, y, w, h, props: { columns, showPrices: true, showGlyphs: true, showOutOfStock: true, ...props },
});
export const ticket = ([x, y, w, h]: Box, props?: BlueprintProps): Spec => ({
  id: 'cart', type: 'cart', x, y, w, h, props: { showTotals: true, showGlyphs: false, showEmptyState: true, showAutoPrint: false, ...props },
});
/** Gated by the barcode module: placed LAST on its row, so without it the row only ends sooner. */
export const search = ([x, y, w, h]: Box): Spec => ({
  id: 'search', type: 'search-barcode', x, y, w, h, props: { showScanButton: true, statusChip: false },
});
