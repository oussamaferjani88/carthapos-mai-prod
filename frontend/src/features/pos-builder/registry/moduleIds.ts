/**
 * Canonical POS module ids, used to gate widget availability.
 *
 * SOURCE OF TRUTH: `pos-template/src/config/moduleRoutes.js` -> `navigationConfig`.
 * That file is the single source of truth for which license modules gate a POS
 * nav item / route. This list is a copy of its `modules` arrays, transcribed in
 * `navigationConfig` order, and MUST be kept in sync with it.
 *
 * Two facts from that file drive this design:
 *  1. A nav item with no `modules` entry is always available (no license gate).
 *  2. Matching is on EXACT ids (`isModuleSetEnabled`; the old substring test let one
 *     module open another's gate, MODULES_AUDIT.md §5 M10). Old stored names are mapped
 *     to their id, as in the POS. The POS also treats the mandatory modules as always
 *     enabled; here the portal passes them in `enabledModules` (they are always
 *     selected), so an editor without a licence context adds no page by itself. Gate
 *     on these ids; never on the `perm` field, which is a permission id and in at least
 *     one case differs from the module id (`customers` gates on module
 *     `customer-management`, permission `customers`).
 *
 * The module catalogue (`backend/config/moduleCatalog.json`) is the source of all of
 * these lists; `tests/unit/moduleCatalog.test.js` fails when they diverge.
 *
 * Read-only: `pos-template/` is never modified by the builder.
 */

/** Every module id referenced by `navigationConfig`, in file order. */
export const CANONICAL_MODULE_IDS = [
  'inventory',
  'takeaway',
  'customer-management',
  'loyalty',
  'promotions',
  'tables',
  'kitchen',
  'menu-management',
  'appointments',
  'services',
  'payment-advanced',
  'gift-cards',
  'prescription',
  'production',
  'suppliers',
  'user-management',
] as const;

export type ModuleId = (typeof CANONICAL_MODULE_IDS)[number];

/** Nav ids from `navigationConfig`, for `Page.allowedPages`. */
export const CANONICAL_PAGE_IDS = [
  'dashboard',
  'sales',
  'products',
  'inventory',
  'takeaway',
  'customers',
  'loyalty',
  'promotions',
  'tables',
  'kitchen',
  'menu',
  'appointments',
  'services',
  'payment-advanced',
  'gift-cards',
  'prescription',
  'production',
  'suppliers',
  'user-management',
  'reports',
  'settings',
  'hardware',
] as const;

/** A saved design may name a retired page, so the type covers them too. */
export type PageId = (typeof CANONICAL_PAGE_IDS)[number] | (typeof RETIRED_PAGE_IDS)[number];

/**
 * Pages the POS no longer has (Code-barres is part of Produits, Service rapide was a second
 * Ventes) and their module ids. A design saved before still names them: the contract reads
 * them, `withEnabledCatalogPages` takes the pages off.
 */
export const RETIRED_PAGE_IDS = ['barcode', 'quick-service'] as const;

export function isModuleId(value: unknown): value is ModuleId {
  return (
    typeof value === 'string' &&
    (CANONICAL_MODULE_IDS as readonly string[]).includes(value)
  );
}

export function isPageId(value: unknown): value is PageId {
  return (
    typeof value === 'string' && (CANONICAL_PAGE_IDS as readonly string[]).includes(value)
  );
}

/** Modules every licence carries (`moduleRoutes.js` `MANDATORY_MODULES`). */
export const MANDATORY_MODULE_IDS = ['pos-core', 'inventory', 'reports', 'user-management'] as const;

/** Old stored module names -> catalogue id (`moduleRoutes.js` `LEGACY_MODULE_NAMES`). */
export const LEGACY_MODULE_NAMES: Readonly<Record<string, string>> = Object.freeze({
  'loyalty-program': 'loyalty',
  'kitchen-printer': 'kitchen',
  'table-management': 'tables',
  customers: 'customer-management',
  menu: 'menu-management',
  gift_cards: 'gift-cards',
  products: 'inventory',
  sales: 'pos-core',
  caisse: 'pos-core',
  pos: 'pos-core',
  'quick-service': 'pos-core',
  users: 'user-management',
});

/**
 * Port of `isModuleSetEnabled` from `moduleRoutes.js` so builder-side gating
 * agrees with POS nav visibility and route availability: exact ids.
 */
export function isModuleSetEnabled(
  required: readonly string[] | undefined,
  enabled: readonly string[],
): boolean {
  if (!required || required.length === 0) return true;
  const licensed = new Set<string>(enabled.map((name) => LEGACY_MODULE_NAMES[name] ?? name));
  return required.some((req) => licensed.has(req));
}

export function isModuleSetAvailable(
  required: readonly string[] | undefined,
  enabled: readonly string[],
): boolean {
  const normalized = enabled.map((module) => module.toLowerCase().trim());
  return isModuleSetEnabled(
    required?.map((req) => req.toLowerCase().trim()),
    normalized,
  );
}