/**
 * The design chrome's navigation in a generated POS (SHIP_PLAN.md §10, M6). Pure: no
 * React, no IPC; DesignShell.jsx and the tests feed it.
 *
 * The destinations are the editor's sidebar items (vendored `SIDEBAR_NAV_ITEMS`, the
 * order the five designs' pages follow), each mapped to the template route that shows
 * it and to the module whose Lecture it needs (RBAC_SPEC.md §2 "Page → permission").
 * A destination is:
 *   - AVAILABLE when its route exists in this POS (the template's route table, gated by
 *     the signed licence's modules, M7);
 *   - ALLOWED when available AND the main-process session may read its module
 *     (`session:access`, M6) — admins always.
 * The landing page is RBAC_SPEC.md §6: a cashier who may open Sales starts there,
 * otherwise the Dashboard, otherwise the first allowed page, otherwise none.
 */

/** nav id -> { route, module (Lecture needed), pageId (the layout page it shows, if any) } */
export const DESTINATIONS = Object.freeze({
  dashboard: { route: '/dashboard', module: 'dashboard', pageId: 'dashboard' },
  sales: { route: '/sales', module: 'sales', pageId: 'sales' },
  // The sector and till screens: no designed page, the template's own inside the chrome.
  tables: { route: '/tables', module: 'tables', pageId: null },
  kitchen: { route: '/kitchen', module: 'kitchen', pageId: null },
  takeaway: { route: '/takeaway', module: 'sales', pageId: null },
  appointments: { route: '/appointments', module: 'appointments', pageId: null },
  services: { route: '/services', module: 'services', pageId: null },
  caisse: { route: '/caisse', module: 'sales', pageId: null },
  products: { route: '/products', module: 'inventory', pageId: null },
  menu: { route: '/menu-management', module: 'inventory', pageId: null },
  inventory: { route: '/inventory', module: 'inventory', pageId: 'stock' },
  suppliers: { route: '/suppliers', module: 'suppliers', pageId: null },
  customers: { route: '/customers', module: 'customers', pageId: null },
  loyalty: { route: '/loyalty', module: 'loyalty', pageId: null },
  promotions: { route: '/promotions', module: 'inventory', pageId: null },
  production: { route: '/production', module: 'production', pageId: null },
  reports: { route: '/reports', module: 'reports', pageId: 'reports' },
  settings: { route: '/settings', module: 'settings', pageId: 'settings' },
  users: { route: '/user-management', module: 'user-management', pageId: 'users' },
});

/**
 * The widget types a page may hold to be rendered from the layout with REAL data
 * (live providers: Dashboard M3/M4, Sales M5, Stock M6) or with no data at all
 * (decorative). A page with any other widget (the static samples `pie-chart`,
 * `entity-table`, `menu-cards`, `users-table`, `record-cards`...) falls back to the
 * template's own page: the POS never shows sample figures as its own.
 */
export const LIVE_WIDGET_TYPES = Object.freeze(new Set([
  // Dashboard data (useIpcDashboardData)
  'greeting-header', 'kpi-tile', 'revenue-panel', 'ranked-list', 'recent-transactions', 'key-value-card',
  // Sales (LiveSalesProvider)
  'category-bar', 'product-grid', 'search-barcode', 'cart', 'payment-pad', 'quick-actions',
  // Stock (LiveStockProvider)
  'product-cards', 'stock-table',
  // No data
  'text-block', 'spacer', 'clock-date', 'logo-image', 'header-bar', 'nav-bar',
]));

/** The widget types of `page` that have no live source (empty: renderable). */
export function unsupportedWidgets(page) {
  return [...new Set((page?.instances ?? []).map((instance) => instance.type))].filter((type) => !LIVE_WIDGET_TYPES.has(type));
}

const canRead = (access, module) => Boolean(access && (access.isAdmin || access.modules?.[module]?.read));

/**
 * @param {{ items: readonly { id: string }[], access: object|null, routeEnabled: (route: string) => boolean }} input
 * @returns {{ available: string[], allowed: string[], landing: string|null }}
 */
export function navigationFor({ items, access, routeEnabled }) {
  const known = items.filter((item) => DESTINATIONS[item.id]);
  const available = known.filter((item) => routeEnabled(DESTINATIONS[item.id].route)).map((item) => item.id);
  const allowed = available.filter((id) => canRead(access, DESTINATIONS[id].module));
  return { available, allowed, landing: landingFor(access, allowed) };
}

/** RBAC_SPEC.md §6 over the allowed destinations, in sidebar order. */
export function landingFor(access, allowed) {
  if (access?.role === 'cashier' && allowed.includes('sales')) return 'sales';
  if (allowed.includes('dashboard')) return 'dashboard';
  return allowed[0] ?? null;
}

/** The nav id a pathname belongs to (`/` belongs to the landing page). */
export function activeIdFor(pathname, landing) {
  if (pathname === '/' || pathname === '') return landing;
  const match = Object.entries(DESTINATIONS).find(([, destination]) => pathname === destination.route || pathname.startsWith(`${destination.route}/`));
  return match ? match[0] : null;
}

/** The route `/` sends the signed-in user to (none allowed: null, the denied state). */
export function landingRoute(landing) {
  return landing ? DESTINATIONS[landing].route : null;
}
