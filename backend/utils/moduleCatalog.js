/**
 * The module catalogue (backend/config/moduleCatalog.json): the one definition of the POS
 * modules, read by the seeds, the module API, licence creation and the tests
 * (MODULES_AUDIT.md, item 1).
 *
 * Ids are the stable slugs a licence stores (`Module.name` in the database, `name` in a
 * signed licence's `modules`); the database row id (a cuid) is only a key for the
 * LicenseModule join. Pure functions, no database access.
 */

const catalog = require('../config/moduleCatalog.json');

const MODULES = Object.freeze(catalog.modules.map((m) => Object.freeze({ ...m })));
const BY_ID = new Map(MODULES.map((m) => [m.id, m]));
const CATEGORIES = Object.freeze([...catalog.categories].sort((a, b) => a.order - b.order));
const SECTORS = Object.freeze(catalog.sectors.map((s) => Object.freeze({ ...s })));
const LEGACY_NAMES = Object.freeze(Object.fromEntries(
  Object.entries(catalog.legacyModuleNames).filter(([key]) => !key.startsWith('_')),
));
const LEGACY_SECTORS = Object.freeze(Object.fromEntries(
  Object.entries(catalog.legacySectorIds).filter(([key]) => !key.startsWith('_')),
));

/** Only a module with a real page behind it may be sold (owner decision b). */
const isSellable = (module) => Boolean(module && module.availability === 'real');

const getModule = (id) => BY_ID.get(id) || null;

/** A stored module name (current id or an old name) -> catalogue id, or null. */
function normalizeModuleId(name) {
  if (typeof name !== 'string') return null;
  const key = name.trim();
  if (BY_ID.has(key)) return key;
  const legacy = LEGACY_NAMES[key] || LEGACY_NAMES[key.toLowerCase()];
  return legacy && BY_ID.has(legacy) ? legacy : null;
}

/** A stored sector id (current, an editor template id or an old label) -> catalogue id, or null. */
function normalizeSectorId(sector) {
  if (typeof sector !== 'string') return null;
  const key = sector.trim().toLowerCase();
  if (SECTORS.some((s) => s.id === key)) return key;
  return LEGACY_SECTORS[key] || null;
}

const getSector = (sector) => SECTORS.find((s) => s.id === normalizeSectorId(sector)) || null;

const mandatoryIds = () => MODULES.filter((m) => m.mandatory).map((m) => m.id);

/** `ids` plus every module they depend on, transitively, in catalogue order. */
function withDependencies(ids) {
  const out = new Set();
  const visit = (id) => {
    if (out.has(id) || !BY_ID.has(id)) return;
    out.add(id);
    for (const dep of BY_ID.get(id).dependencies) visit(dep);
  };
  ids.forEach(visit);
  return MODULES.filter((m) => out.has(m.id)).map((m) => m.id);
}

/** The modules that depend (directly) on `id`. */
const dependentsOf = (id) => MODULES.filter((m) => m.dependencies.includes(id)).map((m) => m.id);

/** A sector's preselection: the mandatory set, the sector's modules and their dependencies. */
function sectorPreset(sector) {
  const found = getSector(sector);
  return withDependencies([...mandatoryIds(), ...(found ? found.modules : [])]);
}

/**
 * The module set a licence will carry, from what a client or an admin sent (ids or old
 * names): the mandatory set and every dependency are added. Returns the refusals instead
 * of throwing so each caller words its own error:
 *   - unknown: a name that is in no catalogue (nor an old name);
 *   - unavailable: a module that is not sold yet (demo page or nothing behind it).
 */
function resolveLicenceModules(names = []) {
  const unknown = [];
  const unavailable = [];
  const picked = [];
  for (const name of names) {
    const id = normalizeModuleId(name);
    if (!id) unknown.push(String(name));
    else if (!isSellable(BY_ID.get(id))) unavailable.push(id);
    else picked.push(id);
  }
  return { ids: withDependencies([...mandatoryIds(), ...picked]), unknown, unavailable };
}

/** The `Module` table rows (Prisma `name`, `displayName`, `description`, `category`, `isCore`). */
const databaseRows = () => MODULES.map((m) => ({
  name: m.id,
  displayName: m.name.fr,
  description: m.description.fr,
  category: m.category,
  isCore: m.mandatory,
}));

/** The catalogue data the wizards show next to a database row (matched by `name`). */
function describe(name) {
  const m = getModule(normalizeModuleId(name));
  if (!m) {
    return { catalogued: false, availability: 'unavailable', mandatory: false, dependencies: [], order: 999, nameEn: null, descriptionEn: null };
  }
  return {
    catalogued: true,
    availability: m.availability,
    mandatory: m.mandatory,
    dependencies: [...m.dependencies],
    order: m.order,
    nameEn: m.name.en,
    descriptionEn: m.description.en,
    route: m.route,
    permission: m.permission,
  };
}

module.exports = {
  catalog,
  MODULES,
  CATEGORIES,
  SECTORS,
  LEGACY_NAMES,
  LEGACY_SECTORS,
  getModule,
  getSector,
  isSellable,
  normalizeModuleId,
  normalizeSectorId,
  mandatoryIds,
  withDependencies,
  dependentsOf,
  sectorPreset,
  resolveLicenceModules,
  databaseRows,
  describe,
};
