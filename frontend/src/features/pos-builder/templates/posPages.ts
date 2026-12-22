import type { Breakpoint } from '../contract/breakpoints';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import type { Page, Placement, WidgetInstance } from '../contract/layoutDocument';
import type { PageId } from '../registry/moduleIds';
import type { WidgetType } from '../contract/widgetTypes';
import { widgetDefinition } from '../widgets/registry';

/**
 * The POS pages the builder ships with: Dashboard, Sales, Stock, Reports and
 * Settings.
 *
 * WHAT THIS IS FOR. Dashboard and Sales are authored cell-by-cell against the
 * exact geometry in `FIDELITY_SPEC.md` §F.2/§F.3; Stock and Reports are each a
 * KPI row over their own page's main content (see `STOCK_SPECS`/
 * `REPORTS_SPECS` below); Settings is a single full-width widget with no KPI
 * row (see `SETTINGS_SPECS`), matching its own reference, which has no stats
 * strip either — rather than a hand-tiled reference layout:
 *
 *   - Dashboard: a greeting band, a six-tile KPI row, then two balanced columns
 *     (left `x0 w8`, right `x8 w4`) that both bottom out at row 27 — 27 rows,
 *     `30·27 − 8 = 802px`, taller than the 684px grid area, so it scrolls.
 *   - Sales: three full-height panels `3 / 2 / 7` columns worth 22 rows,
 *     `30·22 − 8 = 652px`, which with the frame padding is exactly 684px, so it
 *     fills the frame without scrolling.
 *
 * WHY EVERY PLACEMENT IS EXPLICIT. The reference is defined by those exact spans,
 * so the desktop grid is written out literally and only the narrow breakpoints
 * (tablet, mobile) are derived as a hole-free fallback — the reference has no
 * tablet/mobile design, and a valid fallback beats none.
 *
 * HOW THE SECTOR PANEL USES IT. `sectorTemplates.applyTemplate` calls `posPages()`
 * so every sector entry in the Templates panel seeds these same two pages; the
 * sector id then only selects the catalog row, not a different layout. The
 * row-based apportionment engine that used to live in `sectorTemplates.ts` is gone
 * with it — the reference geometry is authored, not solved.
 *
 * KEEPING IT A SEPARATE MODULE. The two pages are neither a sector nor
 * chrome-bearing, so they live here rather than in `sectorTemplates.ts`; the pure
 * `blueprintPage` merge and the `Spec` list can then be exercised by
 * `posPages.test.ts` without going through the sector catalog.
 */

/** Canonical page id for the Dashboard page. */
export const DASHBOARD_PAGE_ID: PageId = 'dashboard';

/** Canonical page id for the Sales page. */
export const SALES_PAGE_ID: PageId = 'sales';

/**
 * The Stock page's own id. Not a canonical nav id: the reference sidebar reaches
 * it through the `products` nav item (`sidebarNav.ts` maps that item to
 * `pageId: 'stock'`), so the page targets the `products` nav page with
 * `requiresModule` while keeping its own identity.
 */
export const STOCK_PAGE_ID = 'stock';

/** Canonical page id for the Reports page. */
export const REPORTS_PAGE_ID: PageId = 'reports';

/** Canonical page id for the Settings page. */
export const SETTINGS_PAGE_ID: PageId = 'settings';

/**
 * Display names for the reference pages. French, matching the reference
 * screens; a page `name` is editable content, so it travels in the document
 * rather than being re-resolved from `pageSettings.pageIds` on every render.
 */
export const DASHBOARD_PAGE_NAME = 'Tableau de bord';
export const SALES_PAGE_NAME = 'Ventes';
export const STOCK_PAGE_NAME = 'Stock';
export const REPORTS_PAGE_NAME = 'Rapports';
export const SETTINGS_PAGE_NAME = 'Paramètres';

/**
 * A widget instance's props. Scalars cover every reference-page spec so far;
 * `readonly string[]` is here for `list`-control props like `quick-actions`'s
 * `items`, which a catalog page (`pageCatalog.ts`) is the first to override.
 */
export type BlueprintProps = Readonly<Record<string, string | number | boolean | readonly string[]>>;

/** A page's widgets and their placements, ready to merge into a `Page`. */
export interface PageBlueprint {
  readonly pageId: string;
  /** Canonical nav page this layout targets; `undefined` for the ungated Dashboard. */
  readonly requiresModule: PageId | undefined;
  readonly instances: readonly WidgetInstance[];
  readonly placements: Readonly<Record<Breakpoint, readonly Placement[]>>;
}

/**
 * Registry lookup that throws rather than returning `undefined`.
 *
 * A blueprint naming a type the registry has never heard of is a build-time
 * mistake: silently skipping it would ship a page with a hole and a widget the
 * palette cannot explain.
 */
function definitionFor(type: WidgetType) {
  const definition = widgetDefinition(type);
  if (!definition) throw new Error(`[pos-builder] pos page uses unknown widget type "${type}"`);
  return definition;
}

/** Instance id for a spec on a given page, e.g. `dashboard-kpi-sales`. */
function instanceIdFor(pageId: string, id: string): string {
  return `${pageId}-${id}`;
}

/**
 * One `WidgetInstance`, carrying the registry's `requiresModule` / `singleton` /
 * `required` rather than the page author's, so the two can never disagree about a
 * widget's licensing or uniqueness.
 */
function instantiate(pageId: string, spec: Spec): WidgetInstance {
  const definition = definitionFor(spec.type);
  return {
    instanceId: instanceIdFor(pageId, spec.id),
    type: spec.type,
    props: { ...(spec.props ?? {}) },
    ...(definition.requiresModule ? { requiresModule: [...definition.requiresModule] } : {}),
    ...(definition.singleton ? { singleton: true } : {}),
    ...(definition.required ? { required: true } : {}),
  };
}

export interface Spec {
  readonly id: string;
  readonly type: WidgetType;
  readonly props?: BlueprintProps;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The desktop half of a spec, as a `Placement`. */
function placementFor(pageId: string, spec: Spec): Placement {
  return {
    instanceId: instanceIdFor(pageId, spec.id),
    x: spec.x,
    y: spec.y,
    w: spec.w,
    h: spec.h,
  };
}

/**
 * A breakpoint fallback: keep the desktop reading order (top-to-bottom, then
 * left-to-right), narrow each widget to the breakpoint's columns and flow them
 * left-to-right, wrapping to a new band when one no longer fits.
 *
 * The height is preserved, not reproportioned: a `cart` that is 22 rows tall on
 * the desktop grid still needs those rows to show a line item and a total, and
 * columns and rows are independent axes. Only the desktop layout is pinned by the
 * reference; this just guarantees tablet and mobile are valid and hole-free.
 */
function flowPlacements(
  pageId: string,
  specs: readonly Spec[],
  columns: number,
): Placement[] {
  const ordered = [...specs].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Placement[] = [];
  let x = 0;
  let y = 0;
  let bandHeight = 0;

  for (const spec of ordered) {
    const min = Math.min(definitionFor(spec.type).minSize.w, columns);
    const w = Math.max(min, Math.min(spec.w, columns));
    if (x > 0 && x + w > columns) {
      y += bandHeight;
      x = 0;
      bandHeight = 0;
    }
    out.push({ instanceId: instanceIdFor(pageId, spec.id), x, y, w, h: spec.h });
    x += w;
    bandHeight = Math.max(bandHeight, spec.h);
  }

  return out;
}

export function buildBlueprint(
  pageId: string,
  requiresModule: PageId | undefined,
  specs: readonly Spec[],
): PageBlueprint {
  return {
    pageId,
    // Present-but-undefined on the Dashboard is deliberate: it CLEARS any target
    // the page had, rather than inheriting one that does not describe this layout.
    requiresModule,
    instances: specs.map((spec) => instantiate(pageId, spec)),
    placements: {
      desktop: specs.map((spec) => placementFor(pageId, spec)),
      tablet: flowPlacements(pageId, specs, BREAKPOINT_COLUMNS.tablet),
      mobile: flowPlacements(pageId, specs, BREAKPOINT_COLUMNS.mobile),
    },
  };
}

/**
 * Merge a blueprint onto an existing page, keeping its id, name, gutter and
 * background and replacing only the widget content — the same contract as
 * `applyTemplate`, so applying a POS page is an ordinary undoable
 * `document/replace`.
 */
export function blueprintPage(page: Page, blueprint: PageBlueprint): Page {
  return {
    ...page,
    pageId: blueprint.pageId,
    requiresModule: blueprint.requiresModule,
    instances: blueprint.instances.map((instance) => ({ ...instance })),
    placements: {
      desktop: [...blueprint.placements.desktop],
      tablet: [...blueprint.placements.tablet],
      mobile: [...blueprint.placements.mobile],
    },
  };
}

/**
 * The Dashboard blueprints, laid out to `FIDELITY_SPEC.md` §F.2.
 *
 * KPI NOTE. Six tiles — Revenus du jour, Commandes, Ticket moyen, Profit du jour,
 * Clients, Stock faible — each carrying a fixed `label`, a `value` (currency-
 * branded by `isCurrency`, so the tenant's `tokens.locale` alone decides the
 * symbol and its position), a Lucide `icon` and one of the six reference `tint`s
 * (§A.1). The per-tile delta is suppressed: the reference strip is a single
 * figure per tile, not a trend, so `showDelta` is off on every one.
 */
const DASHBOARD_SPECS: readonly Spec[] = [
  { id: 'greeting', type: 'greeting-header', x: 0, y: 0, w: 12, h: 2 },

  {
    id: 'kpi-revenus',
    type: 'kpi-tile',
    x: 0,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, icon: 'euro', tint: 'green', showDelta: false },
  },
  {
    id: 'kpi-commandes',
    type: 'kpi-tile',
    x: 2,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Commandes', metric: 'orders', icon: 'shopping-cart', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-ticket',
    type: 'kpi-tile',
    x: 4,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, icon: 'dollar-sign', tint: 'purple', showDelta: false },
  },
  {
    id: 'kpi-profit',
    type: 'kpi-tile',
    x: 6,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Profit du jour', metric: 'profit', isCurrency: true, icon: 'trending-up', tint: 'teal', showDelta: false },
  },
  {
    id: 'kpi-clients',
    type: 'kpi-tile',
    x: 8,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Clients', metric: 'clients', icon: 'users', tint: 'yellow', showDelta: false },
  },
  {
    id: 'kpi-stock',
    type: 'kpi-tile',
    x: 10,
    y: 2,
    w: 2,
    h: 2,
    props: { label: 'Stock faible', metric: 'lowStock', icon: 'alert-triangle', tint: 'red', showDelta: false },
  },

  {
    id: 'revenus',
    type: 'revenue-panel',
    x: 0,
    y: 4,
    w: 8,
    h: 5,
    props: { defaultPeriod: 'month', showGrid: true },
  },
  { id: 'sante', type: 'key-value-card', x: 8, y: 4, w: 4, h: 13, props: { variant: 'status-icon', source: 'health' } },

  { id: 'meilleures-ventes', type: 'ranked-list', x: 0, y: 9, w: 8, h: 10, props: { maxItems: 5, showCurrency: true } },
  { id: 'inventaire', type: 'key-value-card', x: 8, y: 17, w: 4, h: 5, props: { variant: 'key-value', source: 'inventory' } },

  { id: 'transactions', type: 'recent-transactions', x: 0, y: 19, w: 8, h: 8, props: { maxRows: 5, showPaymentPills: true } },
  { id: 'caisse', type: 'key-value-card', x: 8, y: 22, w: 4, h: 5, props: { variant: 'status', source: 'register' } },
];

/**
 * The Sales blueprints, laid out to `FIDELITY_SPEC.md` §F.3.
 *
 * Cart `3`, keypad `2`, products `7` columns — `12` exactly — each 22 rows, so the
 * content is `652px`, which is the grid area minus its padding: the page fills the
 * frame and must not scroll. The search, category pills and open-till chip live
 * INSIDE the product / keypad panels (D.1c / E.4), not as separate cells.
 */
const SALES_SPECS: readonly Spec[] = [
  {
    id: 'cart',
    type: 'cart',
    x: 0,
    y: 0,
    w: 3,
    h: 22,
    props: { showTotals: true, showGlyphs: true, showEmptyState: false, showAutoPrint: true },
  },
  {
    id: 'keypad',
    type: 'payment-pad',
    x: 3,
    y: 0,
    w: 2,
    h: 22,
    props: { columns: 2, showTotal: true, quickActions: true, showOperators: true },
  },
  {
    id: 'products',
    type: 'product-grid',
    x: 5,
    y: 0,
    w: 7,
    h: 22,
    props: { columns: 4, showPrices: true, showGlyphs: true, showOutOfStock: true },
  },
];

/**
 * The Stock page: a four-tile KPI row, then the catalogue as a card grid.
 *
 * Mirrors `pos-template/src/pages/Products.jsx` — the real "Produits" screen
 * the sidebar's `products` item opens, and the one this page is a real
 * template for (applying it writes a `document/replace` like Dashboard or
 * Sales). That page defaults to `viewMode === 'cards'`, not a table (its
 * table view is an alternate mode, toggled by hand); `product-cards` matches
 * that default. Its KPI row shows the four stock figures the POS computes live
 * from the same list (Total, Stock faible, Ruptures, Valeur du stock): typed
 * sample values (Familles 3, Marge 190 %) showed as « — » in a generated POS,
 * where a tile shows only a figure it can compute.
 *
 * Row budget: KPI row `h2` + cards `h20` = 22 rows, the same exact-fit height
 * as Sales and Inventory (`FIDELITY_SPEC.md` §F.3).
 */
const STOCK_SPECS: readonly Spec[] = [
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
    id: 'kpi-families',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Stock faible', metric: 'lowStock', icon: 'alert-triangle', tint: 'purple', showDelta: false },
  },
  {
    id: 'kpi-margin',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Ruptures', metric: 'outOfStock', icon: 'boxes', tint: 'teal', showDelta: false },
  },
  {
    id: 'kpi-avg-price',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Valeur du stock', metric: 'stockValue', icon: 'wallet', tint: 'green', isCurrency: true, showDelta: false },
  },
  {
    id: 'stock',
    type: 'product-cards',
    x: 0,
    y: 2,
    w: 12,
    h: 20,
    props: { title: '', maxCards: 5 },
  },
];

/**
 * The Reports page: a four-tile KPI row, then the Dashboard tab of
 * `pos-template/src/pages/Reports.jsx` — its default tab, and the only one
 * this phase previews (Analytics/Transactions/Cash shifts/X-Z reports are not
 * represented, same scoping as every other reference page: a preview that
 * reads like the real screen, not a working report suite).
 *
 * `revenue-panel` stands in for "Évolution des Ventes" (both are a revenue
 * bar chart over a period) rather than a new composed bar+line widget;
 * `pie-chart` is new (the real page draws two donuts here, "Catégories" and
 * "Modes de Paiement", and no existing widget is circular); "Top 5 Produits"
 * reuses `entity-table`'s `topProducts` dataset, the same generic-table trick
 * as every module-gated page in `pageCatalog.ts`.
 *
 * Row budget: KPI row `h2` + chart row `h10` + donut/table row `h10` = 22
 * rows, the same exact-fit height as Sales and Stock.
 */
const REPORTS_SPECS: readonly Spec[] = [
  {
    id: 'kpi-sales',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Total Ventes', metric: 'orders', icon: 'shopping-cart', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-revenue',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 2,
    props: { label: "Chiffre d'Affaires", metric: 'revenue', icon: 'euro', tint: 'green', isCurrency: true, showDelta: false },
  },
  {
    id: 'kpi-avg-sale',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Panier Moyen', metric: 'averageTicket', icon: 'trending-up', tint: 'purple', isCurrency: true, showDelta: false },
  },
  {
    id: 'kpi-customers',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 2,
    props: { label: 'Clients Uniques', metric: 'clients', icon: 'users', tint: 'yellow', showDelta: false },
  },
  {
    id: 'sales-evolution',
    type: 'revenue-panel',
    x: 0,
    y: 2,
    w: 8,
    h: 10,
    props: { title: 'Évolution des Ventes', subtitle: 'Revenus par période', defaultPeriod: 'month', showGrid: true },
  },
  {
    id: 'categories',
    type: 'pie-chart',
    x: 8,
    y: 2,
    w: 4,
    h: 10,
    props: { title: 'Catégories', dataset: 'categories' },
  },
  {
    id: 'payment-methods',
    type: 'pie-chart',
    x: 0,
    y: 12,
    w: 6,
    h: 10,
    props: { title: 'Modes de Paiement', dataset: 'paymentMethods' },
  },
  {
    id: 'top-products',
    type: 'entity-table',
    x: 6,
    y: 12,
    w: 6,
    h: 10,
    props: { title: 'Top 5 Produits', dataset: 'topProducts', maxRows: 5 },
  },
];

/**
 * The Settings page: one full-width `menu-cards`, no KPI row — mirrors
 * `pos-template/src/pages/Settings.jsx`'s own landing screen
 * (`activeModule === null`), which has no stats strip either, just a
 * heading, a search box and the module grid. The per-section forms behind
 * each card (Général, Cuisine, Tickets, Sauvegardes, Apparence) are not
 * represented, same scoping as every other reference page: this previews
 * the screen an operator actually lands on, not every screen behind it.
 */
const SETTINGS_SPECS: readonly Spec[] = [
  {
    id: 'menu',
    type: 'menu-cards',
    x: 0,
    y: 0,
    w: 12,
    h: 22,
    props: { title: 'Paramètres', showSearch: true },
  },
];

/**
 * The Dashboard page blueprint. `pageId` defaults to the canonical
 * `dashboard`; pass a caller's id when applying it to an existing page.
 */
export function dashboardPage(pageId: string = DASHBOARD_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, undefined, DASHBOARD_SPECS);
}

/** The Sales page blueprint, targeted at the canonical `sales` nav page. */
export function salesPage(pageId: string = SALES_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, SALES_PAGE_ID, SALES_SPECS);
}

/** The Stock page blueprint, targeted at the canonical `products` nav page. */
export function stockPage(pageId: string = STOCK_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, 'products', STOCK_SPECS);
}

/** The Reports page blueprint, targeted at the canonical `reports` nav page. */
export function reportsPage(pageId: string = REPORTS_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, REPORTS_PAGE_ID, REPORTS_SPECS);
}

/** The Settings page blueprint, targeted at the canonical `settings` nav page. */
export function settingsPage(pageId: string = SETTINGS_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, SETTINGS_PAGE_ID, SETTINGS_SPECS);
}

/** A bare page — no widgets, no placements — to merge a blueprint onto. */
export function blankPage(pageId: string, name: string): Page {
  return {
    pageId,
    name,
    instances: [],
    placements: {
      desktop: [],
      tablet: [],
      mobile: [],
    },
  };
}

/** The Dashboard page object, ready to drop into a document. */
export function dashboardPageInstance(): Page {
  return blueprintPage(blankPage(DASHBOARD_PAGE_ID, DASHBOARD_PAGE_NAME), dashboardPage());
}

/** The Sales page object, ready to drop into a document. */
export function salesPageInstance(): Page {
  return blueprintPage(blankPage(SALES_PAGE_ID, SALES_PAGE_NAME), salesPage());
}

/** The Stock page object, ready to drop into a document. */
export function stockPageInstance(): Page {
  return blueprintPage(blankPage(STOCK_PAGE_ID, STOCK_PAGE_NAME), stockPage());
}

/** The Reports page object, ready to drop into a document. */
export function reportsPageInstance(): Page {
  return blueprintPage(blankPage(REPORTS_PAGE_ID, REPORTS_PAGE_NAME), reportsPage());
}

/** The Settings page object, ready to drop into a document. */
export function settingsPageInstance(): Page {
  return blueprintPage(blankPage(SETTINGS_PAGE_ID, SETTINGS_PAGE_NAME), settingsPage());
}

/**
 * The Users page (Preview RBAC): one wide `users-table` over the whole grid
 * area (22 rows, the exact-fit height, so it never scrolls). Its id `users`
 * is gated by the `user-management` PERMISSION, not by a licence module, so it
 * carries no nav target. Every design adds it after Settings
 * (`designs/applyDesign.designPages`); the reference set below is unchanged.
 */
export const USERS_PAGE_ID = 'users';
export const USERS_PAGE_NAME = 'Utilisateurs';

const USERS_SPECS: readonly Spec[] = [
  { id: 'utilisateurs', type: 'users-table', x: 0, y: 0, w: 12, h: 22, props: { showSearch: true } },
];

export function usersPage(pageId: string = USERS_PAGE_ID): PageBlueprint {
  return buildBlueprint(pageId, undefined, USERS_SPECS);
}

/** The Users page object, ready to drop into a document. */
export function usersPageInstance(): Page {
  return blueprintPage(blankPage(USERS_PAGE_ID, USERS_PAGE_NAME), usersPage());
}

/** The five POS pages, Dashboard, Sales, Stock, Reports then Settings, freshly built each call. */
export function posPages(): readonly Page[] {
  return [
    dashboardPageInstance(),
    salesPageInstance(),
    stockPageInstance(),
    reportsPageInstance(),
    settingsPageInstance(),
  ];
}
