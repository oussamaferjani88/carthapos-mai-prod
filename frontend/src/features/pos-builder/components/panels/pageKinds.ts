import type { WidgetType } from '../../contract/widgetTypes';
import {
  DASHBOARD_PAGE_ID,
  REPORTS_PAGE_ID,
  SALES_PAGE_ID,
  SETTINGS_PAGE_ID,
  STOCK_PAGE_ID,
  USERS_PAGE_ID,
} from '../../templates/posPages';
import { catalogEntryFor } from '../../templates/pageCatalog';

/**
 * WHAT CAN BE ARRANGED WHERE. The till draws three pages from the design: the dashboard, the
 * sale screen and the stock. A block it has no real data for makes it drop the whole designed
 * page (`designNavigation.js` LIVE_WIDGET_TYPES), so each page only offers its own blocks.
 *
 * The other pages are the till's own finished screens: they take the colours and the font,
 * and their layout is not up for editing.
 */
const ANYWHERE: readonly WidgetType[] = ['text-block', 'clock-date', 'logo-image'];

const BLOCKS: Readonly<Record<string, readonly WidgetType[]>> = {
  [SALES_PAGE_ID]: ['product-grid', 'category-bar', 'search-barcode', 'cart', 'payment-pad', ...ANYWHERE],
  [DASHBOARD_PAGE_ID]: [
    'greeting-header',
    'kpi-tile',
    'revenue-panel',
    'ranked-list',
    'recent-transactions',
    'key-value-card',
    ...ANYWHERE,
  ],
  [STOCK_PAGE_ID]: ['kpi-tile', 'product-cards', 'stock-table', ...ANYWHERE],
};

/** The frame of the till (header, menu) is set in « Apparence »; an empty block is no block; the shortcuts
 * (`quick-actions`) are a drawing, their buttons do nothing in the till. */
const NEVER: readonly WidgetType[] = ['header-bar', 'nav-bar', 'spacer', 'quick-actions'];

export function isBlockOffered(pageId: string, type: WidgetType): boolean {
  return BLOCKS[pageId]?.includes(type) ?? !NEVER.includes(type);
}

/** A page whose layout is the till's own. */
export function isReadyMadePage(pageId: string): boolean {
  return (
    [REPORTS_PAGE_ID, SETTINGS_PAGE_ID, USERS_PAGE_ID].includes(pageId) || catalogEntryFor(pageId) !== undefined
  );
}

/** The inventory route of the till opens « Stock »: a second page with that name has no use. */
export function isPageShown(pageId: string, pageIds: readonly string[]): boolean {
  return pageId !== 'inventory' || !pageIds.includes(STOCK_PAGE_ID);
}
