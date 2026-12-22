// Single source of truth for which module(s) gate a given nav item / route.
// Imported by both POSNavbar.jsx (menu visibility) and App.jsx (route
// availability) so the two can never drift out of sync with each other.
//
// Deliberately has NO icon-library import: App.jsx only needs the id/href/
// modules data, and pulling lucide-react into App.jsx's eager top-level
// import graph (it used to only be reachable through lazily-loaded pages)
// shifts the vendor bundle's module-init order enough to trigger real
// runtime crashes in unrelated vendor chunks. Icons are attached locally in
// POSNavbar.jsx instead, which is the only consumer that actually renders them.

// modules: undefined/absent => always available (no license gate).
// perm: canonical permission module gating the target route (undefined =>
// route is not permission-gated). Must mirror the `module` field of the same
// path in src/App.jsx's route table; used by POSNavbar to keep menu visibility
// in sync with route enforcement.
export const navigationConfig = [
  { name: 'Tableau de bord', href: '/', id: 'dashboard', perm: 'dashboard' },
  { name: 'Ventes', href: '/sales', id: 'sales', perm: 'sales' },
  { name: 'Produits', href: '/products', id: 'products', perm: 'products' },
  { name: 'Stocks', href: '/inventory', id: 'inventory', modules: ['inventory'], perm: 'inventory' },
  { name: 'À emporter', href: '/takeaway', id: 'takeaway', modules: ['takeaway'], perm: 'sales' },
  { name: 'Clients', href: '/customers', id: 'customers', modules: ['customer-management'], perm: 'customers' },
  { name: 'Fidélité', href: '/loyalty', id: 'loyalty', modules: ['loyalty'], perm: 'loyalty' },
  { name: 'Promotions', href: '/promotions', id: 'promotions', modules: ['promotions'], perm: 'products' },
  { name: 'Tables', href: '/tables', id: 'tables', modules: ['tables'], perm: 'tables' },
  { name: 'Cuisine', href: '/kitchen', id: 'kitchen', modules: ['kitchen'], perm: 'kitchen' },
  { name: 'Menus et suppléments', href: '/menu-management', id: 'menu', modules: ['menu-management'], perm: 'products' },
  { name: 'Rendez-vous', href: '/appointments', id: 'appointments', modules: ['appointments'], perm: 'appointments' },
  { name: 'Services', href: '/services', id: 'services', modules: ['services'], perm: 'services' },
  { name: 'Paiements avancés', href: '/payment-advanced', id: 'payment-advanced', modules: ['payment-advanced'], perm: 'sales' },
  { name: 'Cartes cadeaux', href: '/gift-cards', id: 'gift-cards', modules: ['gift-cards'], perm: 'gift_cards' },
  { name: 'Ordonnances', href: '/prescription', id: 'prescription', modules: ['prescription'], perm: 'prescription' },
  { name: 'Production', href: '/production', id: 'production', modules: ['production'], perm: 'production' },
  { name: 'Fournisseurs', href: '/suppliers', id: 'suppliers', modules: ['suppliers'], perm: 'suppliers' },
  { name: 'Utilisateurs', href: '/user-management', id: 'user-management', modules: ['user-management'], perm: 'user-management' },
  { name: 'Rapports', href: '/reports', id: 'reports', perm: 'reports' },
  { name: 'Paramètres', href: '/settings', id: 'settings', perm: 'settings' },
  { name: 'Matériel', href: '/hardware-settings', id: 'hardware' },
];

// Pages that were a second copy of another one: an old shortcut opens the page that does the job.
export const MOVED_ROUTES = Object.freeze({ '/quick-service': '/sales', '/barcode': '/products' });

// href -> required modules (undefined = always available), for App.jsx's route table.
export const requiredModulesByHref = navigationConfig.reduce((map, item) => {
  if (item.modules && item.modules.length > 0) {
    map[item.href] = item.modules;
  }
  return map;
}, {});

// The modules every licence carries (backend/config/moduleCatalog.json `mandatory`;
// tests/unit/moduleCatalog.test.js keeps the two equal). The POS treats them as enabled
// even when an older licence does not list them (owner decisions a and c).
export const MANDATORY_MODULES = Object.freeze(['pos-core', 'inventory', 'reports', 'user-management']);

// The modules whose page shows hard-coded sample data (the catalogue's
// `availability: 'demo'`; tests/unit/moduleCatalog.test.js keeps the two equal). They
// are not sold any more, and a licence that still lists one does not open its page:
// the POS never shows sample figures as the shop's own.
export const DEMO_MODULES = Object.freeze(['payment-advanced', 'gift-cards', 'prescription']);

// Old module names found in stored licences -> catalogue id (the catalogue's
// `legacyModuleNames`; same test). A signed file is never rewritten: names are mapped
// when they are read.
export const LEGACY_MODULE_NAMES = Object.freeze({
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

/** A module name as stored (current id or an old name) -> the catalogue id. */
export const normalizeModuleName = (name) => {
  if (typeof name !== 'string') return null;
  const key = name.trim();
  return LEGACY_MODULE_NAMES[key] || key;
};

// Shared enabled/required matching, so nav visibility and route availability agree.
// EXACT ids (MODULES_AUDIT.md §5 M10): the old substring test let one module open
// another's page (a module named `service` would have opened `services`).
export function isModuleSetEnabled(requiredModules, enabledModules) {
  if (!requiredModules || requiredModules.length === 0) return true;
  const enabled = new Set([...MANDATORY_MODULES, ...(enabledModules || []).map(normalizeModuleName)]);
  return requiredModules.some((required) => enabled.has(required) && !DEMO_MODULES.includes(required));
}
