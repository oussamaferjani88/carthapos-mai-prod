import type { LayoutDocument, Page } from '../contract/layoutDocument';
import { isModuleSetAvailable, RETIRED_PAGE_IDS, type ModuleId, type PageId } from '../registry/moduleIds';

import { blankPage, blueprintPage, buildBlueprint, type Spec, USERS_PAGE_ID } from './posPages';

/**
 * Pages gated by a license module, as opposed to the three reference pages in
 * `posPages.ts` which every document always has regardless of module choice.
 *
 * WHAT THIS IS FOR. `posPages.ts` answers "what does every POS ship with
 * regardless of license". This answers "what else exists once a module is
 * turned on" — and it is SEEDED AUTOMATICALLY, never added by hand. There is
 * no "add a page" control anywhere in the builder: `addEnabledCatalogPages`
 * below runs once, at mount (`persistence/hydrate.ts`'s
 * `resolveInitialDocument`), and inserts the page for every enabled module
 * that has one, exactly mirroring how the real generated POS's own nav
 * follows the same module list — the operator's page set is a consequence of
 * their module choice in the wizard, never a separate decision. If a module
 * is later disabled, its page is never removed — the Pages panel flags it
 * `suspended` instead (mirrors `WidgetInstance.requiresModule`/`suspended`),
 * so turning the module back on restores it exactly as it was left — see
 * `Page.requiredModules` in `contract/layoutDocument.ts` for why that is a
 * distinct field from the `requiresModule` this module also sets (the POS
 * nav target, not a license gate).
 *
 * EACH PAGE SHOWS THE TILL'S OWN SCREEN. The POS opens its real page for these sections
 * (`pos-template/src/pages`), so the preview draws the same thing with sample records:
 * `entity-table` with `showHeader` (title, action, counters, search, list), `order-queue`
 * as the kitchen board, `table-map` as the floor plan. `entity-table` is ungated, because
 * it serves pages of different modules: the PAGE gate is what suspends it.
 *
 * `products` is NOT in this catalog: its POS nav target is already served by
 * the Stock page (`posPages.ts`'s `STOCK_PAGE_ID` targets
 * `requiresModule: 'products'`), so cataloguing it again would offer the
 * operator two pages for one nav slot.
 *
 * INVENTORY MOVED HERE FROM `posPages.ts`. It used to be seeded unconditionally
 * alongside Dashboard/Sales/Stock, which meant an operator saw it even with
 * the `inventory` module off — unlike the real POS, where "Stocks" is gated
 * exactly like every other item in `navigationConfig` that carries a
 * `modules` array. It belongs in this catalog, not the reference set.
 */
export interface PageCatalogEntry {
  readonly pageId: PageId;
  readonly name: string;
  /** Canonical nav id this page targets — same field `posPages.ts` sets. */
  readonly requiresModule: PageId;
  /** License module(s) that must be enabled before this page can be added. */
  readonly requiredModules: readonly ModuleId[];
  /** Builds a fresh `Page`, ready to dispatch via `page/upsert`. */
  build(): Page;
}

function catalogPage(pageId: PageId, name: string, module: ModuleId, specs: readonly Spec[]): PageCatalogEntry {
  return {
    pageId,
    name,
    requiresModule: pageId,
    requiredModules: [module],
    build: () => ({
      ...blueprintPage(blankPage(pageId, name), buildBlueprint(pageId, pageId, specs)),
      requiredModules: [module],
    }),
  };
}

/**
 * The Takeaway page: the five order-status KPI tiles from
 * `pos-template/src/pages/Takeaway.jsx`'s stats row (Total Commandes,
 * À emporter, Livraisons, En préparation, Prêtes — values match that page's
 * own seed data). The order list below is deliberately not represented: the
 * only widget shaped like an order list (`order-queue`) is hard-gated to the
 * `kitchen` module in the registry, and stamping that onto a Takeaway widget
 * would make it vanish whenever `kitchen` is off even though Takeaway does
 * not need it — a wrong gate is worse than an empty canvas the operator fills
 * from the palette themselves.
 */
const TAKEAWAY_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 3,
    props: { label: 'Total commandes', value: '3', icon: 'package', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-takeaway',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 3,
    props: { label: 'À emporter', value: '2', icon: 'package', tint: 'teal', showDelta: false },
  },
  {
    id: 'kpi-delivery',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 2,
    h: 3,
    props: { label: 'Livraisons', value: '1', icon: 'shopping-cart', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-preparing',
    type: 'kpi-tile',
    x: 8,
    y: 0,
    w: 2,
    h: 3,
    props: { label: 'En préparation', value: '1', icon: 'clock', tint: 'yellow', showDelta: false },
  },
  {
    id: 'kpi-ready',
    type: 'kpi-tile',
    x: 10,
    y: 0,
    w: 2,
    h: 3,
    props: { label: 'Prêtes', value: '1', icon: 'trending-up', tint: 'purple', showDelta: false },
  },
];

/** The Kitchen page: the till's board, one column per step (En attente, En cours, Prêt). */
const KITCHEN_SPECS: readonly Spec[] = [
  { id: 'queue', type: 'order-queue', x: 0, y: 0, w: 12, h: 18, props: { showTotals: true, showTimer: true, maxItems: 5 } },
];

/**
 * The Tables page: the floor plan takes the whole page, as in the till (zones, the room,
 * the selected table's order and its actions). See `widgets/floor/FloorPlan.tsx`.
 */
const TABLES_SPECS: readonly Spec[] = [
  {
    id: 'floor-plan',
    type: 'table-map',
    x: 0,
    y: 0,
    w: 12,
    h: 18,
    props: { columns: 6, showSeats: true },
  },
];

/** The Customers page, as the till opens it. */
const CUSTOMERS_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'customers', maxRows: 10, showHeader: true } },
];

/** The Loyalty page: the members and their points. The list is `entity-table` (no module of
 * its own), so the page works without `customer-management`. */
const LOYALTY_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'loyalty', maxRows: 10, showHeader: true } },
];

/**
 * The Menu page: four KPI tiles over `menuItems`' own sample data (4 articles,
 * 3 available, 1 unavailable, across 4 categories), then `entity-table` full
 * width — mirrors the Items tab of `pos-template/src/pages/MenuManagement.jsx`
 * (its Categories and Modifiers tabs are card grids, not tables, so they are
 * not represented).
 */
const MENU_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total articles', value: '4', icon: 'package', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-available',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Disponibles', value: '3', icon: 'trending-up', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-unavailable',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Indisponibles', value: '1', icon: 'alert-triangle', tint: 'red', showDelta: false },
  },
  {
    id: 'kpi-categories',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Catégories', value: '4', icon: 'tags', tint: 'purple', showDelta: false },
  },
  {
    id: 'table',
    type: 'entity-table',
    x: 0,
    y: 2,
    w: 12,
    h: 16,
    props: { title: '', dataset: 'menuItems', maxRows: 5 },
  },
];

/** The Appointments page, as the till opens it. */
const APPOINTMENTS_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'appointments', maxRows: 10, showHeader: true } },
];

/** The Services page, as the till opens it. */
const SERVICES_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'services', maxRows: 10, showHeader: true } },
];

/**
 * The Payment Advanced page: four KPI tiles over the page's own "Transactions"
 * tab — the only table-shaped part of
 * `pos-template/src/pages/PaymentAdvanced.jsx` (its primary view is a card
 * grid of payment methods) — then `entity-table` full width.
 */
const PAYMENT_ADVANCED_SPECS: readonly Spec[] = [
  {
    id: 'kpi-daily-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total journalier', value: '286.00', icon: 'wallet', tint: 'blue', isCurrency: true, showDelta: false },
  },
  {
    id: 'kpi-transactions',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Transactions', value: '4', icon: 'list-ordered', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-success-rate',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Taux succès', value: '50%', icon: 'trending-up', tint: 'teal', showDelta: false },
  },
  {
    id: 'kpi-pending',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'En attente', value: '1', icon: 'clock', tint: 'yellow', showDelta: false },
  },
  {
    id: 'table',
    type: 'entity-table',
    x: 0,
    y: 2,
    w: 12,
    h: 16,
    props: { title: '', dataset: 'paymentTransactions', maxRows: 5 },
  },
];

/**
 * The Gift Cards page: four KPI tiles over the page's own "Transactions" tab
 * — the only table-shaped part of `pos-template/src/pages/GiftCards.jsx` (its
 * primary view is a card grid of gift cards plus a redeem form) — then
 * `entity-table` full width.
 */
const GIFT_CARDS_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total-cards',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total cartes', value: '2', icon: 'tags', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-active-cards',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Cartes actives', value: '2', icon: 'trending-up', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-remaining-value',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Valeur restante', value: '118.00', icon: 'wallet', tint: 'purple', isCurrency: true, showDelta: false },
  },
  {
    id: 'kpi-usage-rate',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: "Taux d'utilisation", value: '50%', icon: 'gauge', tint: 'teal', showDelta: false },
  },
  {
    id: 'table',
    type: 'entity-table',
    x: 0,
    y: 2,
    w: 12,
    h: 16,
    props: { title: '', dataset: 'giftCardTransactions', maxRows: 5 },
  },
];

/** The Suppliers page, as the till opens it. */
const SUPPLIERS_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'suppliers', maxRows: 10, showHeader: true } },
];

/** The User Management page, as the till opens it. */
const USER_MANAGEMENT_SPECS: readonly Spec[] = [
  { id: 'list', type: 'entity-table', x: 0, y: 0, w: 12, h: 18, props: { title: '', dataset: 'users', maxRows: 10, showHeader: true } },
];

/**
 * The Prescription page: the five KPI tiles from
 * `pos-template/src/pages/Prescription.jsx`'s stats row (Total/En Attente/
 * Partielles/Terminées/Valeur Totale), then `record-cards` full width over
 * the `prescriptions` dataset.
 */
const PRESCRIPTION_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total', value: '3', icon: 'list-ordered', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-pending',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'En attente', value: '1', icon: 'clock', tint: 'yellow', showDelta: false },
  },
  {
    id: 'kpi-partial',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'Partielles', value: '1', icon: 'gauge', tint: 'purple', showDelta: false },
  },
  {
    id: 'kpi-completed',
    type: 'kpi-tile',
    x: 8,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'Terminées', value: '1', icon: 'trending-up', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-value',
    type: 'kpi-tile',
    x: 10,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'Valeur totale', value: '80.70', icon: 'wallet', tint: 'teal', isCurrency: true, showDelta: false },
  },
  {
    id: 'cards',
    type: 'record-cards',
    x: 0,
    y: 2,
    w: 12,
    h: 20,
    props: { title: '', dataset: 'prescriptions', maxCards: 2 },
  },
];

/**
 * The Production page: the five KPI tiles from
 * `pos-template/src/pages/Production.jsx`'s stats row (Total Ordres/En
 * Attente/En Cours/Terminés/Coût Total), then `record-cards` full width over
 * the `production` dataset. The page's own second tab (Recettes, a card grid
 * with no stats and no status) is not represented — this phase previews the
 * page's primary view, not every tab.
 */
const PRODUCTION_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total ordres', value: '3', icon: 'list-ordered', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-pending',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'En attente', value: '1', icon: 'clock', tint: 'yellow', showDelta: false },
  },
  {
    id: 'kpi-in-progress',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'En cours', value: '1', icon: 'trending-up', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-completed',
    type: 'kpi-tile',
    x: 8,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'Terminés', value: '1', icon: 'trending-up', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-cost',
    type: 'kpi-tile',
    x: 10,
    y: 0,
    w: 2,
    h: 2,
    props: { label: 'Coût total', value: '56.40', icon: 'wallet', tint: 'purple', isCurrency: true, showDelta: false },
  },
  {
    id: 'cards',
    type: 'record-cards',
    x: 0,
    y: 2,
    w: 12,
    h: 20,
    props: { title: '', dataset: 'production', maxCards: 2 },
  },
];

/**
 * The Inventory page: a four-tile KPI row, then the full product/stock table.
 * Mirrors `pos-template/src/pages/Inventory.jsx`'s own stats row (Total
 * produits, Stock faible, Ruptures, Valeur stock), gated on the `inventory`
 * module exactly like the real "Stocks" nav item (`moduleRoutes.js`'s
 * `modules: ['inventory']`) — unlike Stock/`products`, which has no module
 * gate and is always present via `posPages.ts`. It used to be one of
 * `posPages.ts`'s unconditional four reference pages, which meant it showed
 * up for every operator regardless of their module selection; it belongs
 * here instead, seeded only when `inventory` is actually enabled.
 */
const INVENTORY_SPECS: readonly Spec[] = [
  {
    id: 'kpi-total',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total produits', metric: 'totalProducts', icon: 'package', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-low-stock',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Stock faible', metric: 'lowStock', icon: 'trending-down', tint: 'yellow', showDelta: false },
  },
  {
    id: 'kpi-out-of-stock',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Ruptures', metric: 'outOfStock', icon: 'alert-triangle', tint: 'red', showDelta: false },
  },
  {
    id: 'kpi-value',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Valeur stock', metric: 'stockValue', isCurrency: true, icon: 'dollar-sign', tint: 'purple', showDelta: false },
  },
  {
    id: 'table',
    type: 'stock-table',
    x: 0,
    y: 2,
    w: 12,
    h: 20,
    props: { title: '', showSearch: true, showRestock: true },
  },
];

/** The Takeaway catalog entry, targeted at the canonical `takeaway` nav page. */
export const TAKEAWAY_PAGE_ID: PageId = 'takeaway';
export const TAKEAWAY_PAGE_NAME = 'Vente à emporter';

/** The Kitchen catalog entry, targeted at the canonical `kitchen` nav page. */
export const KITCHEN_PAGE_ID: PageId = 'kitchen';
export const KITCHEN_PAGE_NAME = 'Cuisine';

/** The Tables catalog entry, targeted at the canonical `tables` nav page. */
export const TABLES_PAGE_ID: PageId = 'tables';
export const TABLES_PAGE_NAME = 'Gestion des tables';

/** The Customers catalog entry, targeted at the canonical `customers` nav page. */
export const CUSTOMERS_PAGE_ID: PageId = 'customers';
export const CUSTOMERS_PAGE_NAME = 'Clients';

/** The Loyalty catalog entry, targeted at the canonical `loyalty` nav page. */
export const LOYALTY_PAGE_ID: PageId = 'loyalty';
export const LOYALTY_PAGE_NAME = 'Programme de fidélité';

/** The Menu catalog entry, targeted at the canonical `menu` nav page. */
export const MENU_PAGE_ID: PageId = 'menu';
export const MENU_PAGE_NAME = 'Menu';

/** The Appointments catalog entry, targeted at the canonical `appointments` nav page. */
export const APPOINTMENTS_PAGE_ID: PageId = 'appointments';
export const APPOINTMENTS_PAGE_NAME = 'Rendez-vous';

/** The Services catalog entry, targeted at the canonical `services` nav page. */
export const SERVICES_PAGE_ID: PageId = 'services';
export const SERVICES_PAGE_NAME = 'Services';

/** The Payment Advanced catalog entry, targeted at the canonical `payment-advanced` nav page. */
export const PAYMENT_ADVANCED_PAGE_ID: PageId = 'payment-advanced';
export const PAYMENT_ADVANCED_PAGE_NAME = 'Paiements avancés';

/** The Gift Cards catalog entry, targeted at the canonical `gift-cards` nav page. */
export const GIFT_CARDS_PAGE_ID: PageId = 'gift-cards';
export const GIFT_CARDS_PAGE_NAME = 'Cartes cadeaux';

/** The Suppliers catalog entry, targeted at the canonical `suppliers` nav page. */
export const SUPPLIERS_PAGE_ID: PageId = 'suppliers';
export const SUPPLIERS_PAGE_NAME = 'Fournisseurs';

/** The User Management catalog entry, targeted at the canonical `user-management` nav page. */
export const USER_MANAGEMENT_PAGE_ID: PageId = 'user-management';
export const USER_MANAGEMENT_PAGE_NAME = 'Utilisateurs';

/** The Prescription catalog entry, targeted at the canonical `prescription` nav page. */
export const PRESCRIPTION_PAGE_ID: PageId = 'prescription';
export const PRESCRIPTION_PAGE_NAME = 'Ordonnances';

/** The Production catalog entry, targeted at the canonical `production` nav page. */
export const PRODUCTION_PAGE_ID: PageId = 'production';
export const PRODUCTION_PAGE_NAME = 'Production';

/** The Inventory catalog entry, targeted at the canonical `inventory` nav page. */
export const INVENTORY_PAGE_ID: PageId = 'inventory';
export const INVENTORY_PAGE_NAME = 'Inventaire';

/**
 * Every module-gated page that exists so far, in seeding order.
 *
 * `pageId` doubles as the document's `pageId`: a document can hold at most
 * one of each, which is also why `addEnabledCatalogPages` checks presence by
 * id before building one — seeding never duplicates a page that is already
 * there (from an earlier mount, or a hand-edited document).
 */
export const PAGE_CATALOG: readonly PageCatalogEntry[] = [
  catalogPage(TAKEAWAY_PAGE_ID, TAKEAWAY_PAGE_NAME, 'takeaway', TAKEAWAY_SPECS),
  catalogPage(KITCHEN_PAGE_ID, KITCHEN_PAGE_NAME, 'kitchen', KITCHEN_SPECS),
  catalogPage(TABLES_PAGE_ID, TABLES_PAGE_NAME, 'tables', TABLES_SPECS),
  catalogPage(CUSTOMERS_PAGE_ID, CUSTOMERS_PAGE_NAME, 'customer-management', CUSTOMERS_SPECS),
  catalogPage(LOYALTY_PAGE_ID, LOYALTY_PAGE_NAME, 'loyalty', LOYALTY_SPECS),
  catalogPage(MENU_PAGE_ID, MENU_PAGE_NAME, 'menu-management', MENU_SPECS),
  catalogPage(APPOINTMENTS_PAGE_ID, APPOINTMENTS_PAGE_NAME, 'appointments', APPOINTMENTS_SPECS),
  catalogPage(SERVICES_PAGE_ID, SERVICES_PAGE_NAME, 'services', SERVICES_SPECS),
  catalogPage(PAYMENT_ADVANCED_PAGE_ID, PAYMENT_ADVANCED_PAGE_NAME, 'payment-advanced', PAYMENT_ADVANCED_SPECS),
  catalogPage(GIFT_CARDS_PAGE_ID, GIFT_CARDS_PAGE_NAME, 'gift-cards', GIFT_CARDS_SPECS),
  catalogPage(SUPPLIERS_PAGE_ID, SUPPLIERS_PAGE_NAME, 'suppliers', SUPPLIERS_SPECS),
  catalogPage(USER_MANAGEMENT_PAGE_ID, USER_MANAGEMENT_PAGE_NAME, 'user-management', USER_MANAGEMENT_SPECS),
  catalogPage(PRESCRIPTION_PAGE_ID, PRESCRIPTION_PAGE_NAME, 'prescription', PRESCRIPTION_SPECS),
  catalogPage(PRODUCTION_PAGE_ID, PRODUCTION_PAGE_NAME, 'production', PRODUCTION_SPECS),
  catalogPage(INVENTORY_PAGE_ID, INVENTORY_PAGE_NAME, 'inventory', INVENTORY_SPECS),
];

/** The catalog entry for a page id, or `undefined` when it names no catalog page. */
export function catalogEntryFor(pageId: string): PageCatalogEntry | undefined {
  return PAGE_CATALOG.find((entry) => entry.pageId === pageId);
}

/**
 * Adds the catalog page for every enabled module that has one and is not
 * already on the document, in catalog order after the document's own pages.
 * Pure: returns the SAME array reference when nothing needs adding, so a
 * document with no eligible module keeps structural sharing with its caller.
 *
 * Never removes anything — a page for a module that is NOT enabled is simply
 * left alone if it is already present (the Pages panel flags it `suspended`),
 * and never seeded if it is not. This is the only place a module-gated page
 * is ever added to a document; see the module docstring for why there is no
 * manual "add a page" path.
 */
export function addEnabledCatalogPages(
  pages: readonly Page[],
  enabledModules: readonly string[],
): readonly Page[] {
  const present = new Set(pages.map((page) => page.pageId));
  // Every template already has the Users page (`users`), and the POS opens one and the
  // same user screen for both: adding the `user-management` catalog page next to it
  // showed « Utilisateurs » twice in the page list.
  if (present.has(USERS_PAGE_ID)) present.add(USER_MANAGEMENT_PAGE_ID);
  const toAdd = PAGE_CATALOG.filter(
    (entry) => !present.has(entry.pageId) && isModuleSetAvailable(entry.requiredModules, enabledModules),
  );
  if (toAdd.length === 0) return pages;
  return [...pages, ...toAdd.map((entry) => entry.build())];
}

/**
 * The module pages as they were seeded before they showed the till's own screens: a row of
 * counters above a block. Nobody composed them, so a saved design gets the new page. A
 * page that was edited (a block added, removed or retitled) is left as it is.
 */
const FORMER_PAGES: Readonly<Record<string, readonly string[]>> = {
  [TABLES_PAGE_ID]: ['Libres', 'Occupées', 'En commande', 'Addition', 'table-map'],
  [KITCHEN_PAGE_ID]: ['Nouvelles', 'En préparation', 'Prêtes', 'En retard', 'order-queue'],
  [CUSTOMERS_PAGE_ID]: ['Total clients', 'Niveau Or', 'Visites moyennes', 'Visites totales', 'customer-panel'],
  [LOYALTY_PAGE_ID]: ['Clients fidèles', 'Points totaux', 'Moyenne points', 'Clients VIP'],
  [APPOINTMENTS_PAGE_ID]: ['Programmés', 'Confirmés', 'Terminés', 'Annulés', 'entity-table'],
  [SERVICES_PAGE_ID]: ['Total', 'Actifs', 'Catégories', 'Prix moyen', 'entity-table'],
  [SUPPLIERS_PAGE_ID]: ['Total', 'Actifs', 'Inactifs', 'entity-table'],
  [USER_MANAGEMENT_PAGE_ID]: ['Total', 'Actifs', 'Admins', 'Serveurs', 'entity-table'],
};
function isFormerPage(page: Page): boolean {
  const former = FORMER_PAGES[page.pageId];
  return former !== undefined
    && page.instances.length === former.length
    && page.instances.every((instance, index) => (instance.type === 'kpi-tile' ? instance.props.label : instance.type) === former[index]);
}

const isRetiredPage = (page: Page): boolean => (RETIRED_PAGE_IDS as readonly string[]).includes(page.pageId);

/**
 * `addEnabledCatalogPages` applied to a whole document's `pages`, without the pages the POS
 * no longer has.
 */
export function withEnabledCatalogPages(
  document: LayoutDocument,
  enabledModules: readonly string[],
): LayoutDocument {
  const kept = document.pages.some(isRetiredPage)
    ? document.pages.filter((page) => !isRetiredPage(page))
    : document.pages;
  const current = kept.some(isFormerPage)
    ? kept.map((page) => (isFormerPage(page) ? catalogEntryFor(page.pageId)!.build() : page))
    : kept;
  const pages = addEnabledCatalogPages(current, enabledModules);
  if (pages === document.pages) return document;
  const activePageId = pages.some((page) => page.pageId === document.activePageId) ? document.activePageId : pages[0]!.pageId;
  return { ...document, pages: [...pages], activePageId };
}
