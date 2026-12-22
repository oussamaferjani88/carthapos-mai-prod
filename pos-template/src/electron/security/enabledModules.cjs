/**
 * Which modules this POS may show: the SIGNED licence decides (SHIP_PLAN.md §7, M7).
 *
 * The modules listed in app-config.json are unsigned (anyone can edit the file in the
 * install folder), and the generator also adds modules derived from
 * configuration.features. The licence payload's `modules` are covered by the Ed25519
 * signature (LicenseVerifier.cjs `_toLicenseView`), so they are the source of truth:
 *   - a verified licence (any status: the app's own licence gate blocks an invalid
 *     one) -> its modules, source 'signed-license';
 *   - no verified licence in an UNPACKAGED (dev) build -> app-config.json's modules,
 *     source 'app-config-unsigned-dev' (display fallback only, clearly marked);
 *   - no verified licence in a packaged build -> no module, source 'none'.
 *
 * In every case (MODULES_AUDIT.md item 4):
 *   - a signed entry with `isEnabled: false` is NOT enabled (the licence switched it off);
 *   - old names are mapped to their catalogue id (a signed file is never rewritten);
 *   - the mandatory modules (caisse, produits et stock, rapports, utilisateurs) are
 *     always enabled when there is a licence: user management is part of every licence.
 */

// Copies of pos-template/src/config/moduleRoutes.js MANDATORY_MODULES / LEGACY_MODULE_NAMES
// (this file is CommonJS for the main process); tests/unit/moduleCatalog.test.js checks
// both against the catalogue.
const MANDATORY_MODULES = Object.freeze(['pos-core', 'inventory', 'reports', 'user-management']);
const LEGACY_MODULE_NAMES = Object.freeze({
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

const CACHE_MS = 30 * 1000;

const rawName = (entry) => (typeof entry === 'string' ? entry : entry?.name || null);
/** A module entry's catalogue id (old names mapped). */
const moduleName = (entry) => {
  const name = rawName(entry);
  return name ? LEGACY_MODULE_NAMES[name] || name : null;
};
/** An entry is enabled unless it says `isEnabled: false`. */
const isOn = (entry) => !(entry && typeof entry === 'object' && entry.isEnabled === false);
const withMandatory = (names) => [...new Set([...MANDATORY_MODULES, ...names])];

/** Pure resolution, for the IPC channel and the tests. */
function resolveEnabledModules({ licenseResult, appConfig, isPackaged }) {
  const signed = licenseResult?.license?.modules;
  if (Array.isArray(signed)) {
    return { source: 'signed-license', modules: withMandatory(signed.filter(isOn).map(moduleName).filter(Boolean)) };
  }
  if (!isPackaged) {
    const unsigned = (appConfig?.modules || []).filter(isOn).map(moduleName).filter(Boolean);
    return { source: 'app-config-unsigned-dev', modules: withMandatory(unsigned) };
  }
  return { source: 'none', modules: [] };
}

/**
 * app-config's `modules` rewritten to the enabled set: entries the licence includes keep
 * their display data; a signed module missing from app-config is added by name; a module
 * app-config lists but the licence does not is dropped.
 */
function applyEnabledModules(appConfig, enabled) {
  const byName = new Map((appConfig?.modules || []).map((entry) => [moduleName(entry), entry]));
  // (entries keyed by catalogue id: an app-config entry under an old name keeps its display data)
  return enabled.modules.map((name) => {
    const entry = byName.get(name);
    return entry && typeof entry === 'object' ? { ...entry, name, isEnabled: true } : { name, isEnabled: true };
  });
}

/** A cached source over the licence verifier (validateLocal) and the app-config loader. */
function createModuleSource({ verifier, loadAppConfig, isPackaged }) {
  let cached = null;
  let cachedAt = 0;
  return {
    async get() {
      if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
      let licenseResult = null;
      try {
        licenseResult = await verifier.validateLocal();
      } catch (error) {
        console.error('[enabled-modules] licence check failed:', error?.message || error);
      }
      cached = resolveEnabledModules({ licenseResult, appConfig: loadAppConfig(), isPackaged: Boolean(isPackaged) });
      cachedAt = Date.now();
      return cached;
    },
    invalidate() { cached = null; },
  };
}

module.exports = { resolveEnabledModules, applyEnabledModules, createModuleSource, MANDATORY_MODULES, LEGACY_MODULE_NAMES, moduleName };
