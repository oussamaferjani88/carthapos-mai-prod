/**
 * The module catalogue (backend/config/moduleCatalog.json) is the one source of truth
 * (MODULES_AUDIT.md, item 1). This test fails, naming the modules each place knows, when
 * one of the copies diverges:
 *   - pos-template/src/config/moduleRoutes.js (navigation gates, mandatory set, old names);
 *   - the editor's registry/moduleIds.ts (gating ids, mandatory set, old names);
 *   - RBAC_SPEC.md §2 (the "Licence module" column of the permission table);
 *   - pos-template/src/components/UserManagementAdvanced.jsx (OPTIONAL_MODULES).
 * Plus the catalogue's own rules: unique ids, known categories and dependencies, presets
 * of sellable modules only, both seeds reading it.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const catalog = require('../../backend/utils/moduleCatalog');

const sorted = (list) => [...new Set(list)].sort();

/** A clear message: what each side knows and what only one side has. */
function sameSet(label, catalogueIds, otherIds, otherName) {
  const a = sorted(catalogueIds);
  const b = sorted(otherIds);
  const onlyCatalogue = a.filter((x) => !b.includes(x));
  const onlyOther = b.filter((x) => !a.includes(x));
  if (onlyCatalogue.length || onlyOther.length) {
    throw new Error([
      `${label}: the catalogue and ${otherName} diverge.`,
      `  catalogue (${a.length}): ${a.join(', ')}`,
      `  ${otherName} (${b.length}): ${b.join(', ')}`,
      `  only in the catalogue: ${onlyCatalogue.join(', ') || '-'}`,
      `  only in ${otherName}: ${onlyOther.join(', ') || '-'}`,
    ].join('\n'));
  }
}

/** The body of `export const NAME = [ ... ]` (or Object.freeze([...])) as quoted strings. */
function arrayLiteral(source, name) {
  const at = source.indexOf(name);
  if (at < 0) throw new Error(`${name} not found`);
  const open = source.indexOf('[', at);
  const close = source.indexOf(']', open);
  return [...source.slice(open, close).matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** `key: 'value'` pairs of an object literal named NAME. */
function objectLiteral(source, name) {
  const at = source.indexOf(name);
  if (at < 0) throw new Error(`${name} not found`);
  const frozen = source.indexOf('Object.freeze({', at);
  const open = frozen >= 0 ? frozen + 'Object.freeze('.length : source.indexOf('{', at);
  const close = source.indexOf('}', open);
  const out = {};
  for (const m of source.slice(open, close).matchAll(/'?([\w-]+)'?\s*:\s*'([^']+)'/g)) out[m[1]] = m[2];
  return out;
}

const moduleRoutes = read('pos-template/src/config/moduleRoutes.js');
const moduleIds = read('frontend/src/features/pos-builder/registry/moduleIds.ts');
const rbacSpec = read('frontend/src/features/pos-builder/RBAC_SPEC.md');
const userAdmin = read('pos-template/src/components/UserManagementAdvanced.jsx');

/** navigationConfig rows: { id, href, modules[], perm } */
const navRows = [...moduleRoutes.matchAll(/\{ name: '[^']+', href: '([^']+)', id: '([^']+)'(?:, modules: \[([^\]]*)\])?(?:, perm: '([^']+)')? \}/g)]
  .map((m) => ({ href: m[1], id: m[2], modules: m[3] ? [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [], perm: m[4] || null }));

const routed = catalog.MODULES.filter((m) => m.route);
const gated = navRows.flatMap((row) => row.modules);
const gatedInCatalogue = routed.filter((m) => !['/sales', '/reports'].includes(m.route)).map((m) => m.id);

describe('module catalogue: its own rules', () => {
  test('ids are unique', () => {
    const ids = catalog.MODULES.map((m) => m.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  test('every module has a known category, fr/en names and descriptions, a known availability', () => {
    const categories = catalog.CATEGORIES.map((c) => c.id);
    for (const m of catalog.MODULES) {
      expect({ id: m.id, category: categories.includes(m.category) }).toEqual({ id: m.id, category: true });
      expect(Boolean(m.name.fr && m.name.en && m.description.fr && m.description.en)).toBe(true);
      expect(['real', 'demo', 'unavailable']).toContain(m.availability);
    }
  });

  test('dependencies name catalogue modules, and a sellable module never depends on an unsellable one', () => {
    for (const m of catalog.MODULES) {
      for (const dep of m.dependencies) {
        const target = catalog.getModule(dep);
        expect({ module: m.id, dependency: dep, known: Boolean(target) }).toEqual({ module: m.id, dependency: dep, known: true });
        if (catalog.isSellable(m)) expect({ module: m.id, dependency: dep, sellable: catalog.isSellable(target) }).toEqual({ module: m.id, dependency: dep, sellable: true });
      }
    }
  });

  test('the mandatory set is selling, products/stock, reports and users (owner decision c), all sellable', () => {
    expect(sorted(catalog.mandatoryIds())).toEqual(sorted(['pos-core', 'inventory', 'reports', 'user-management']));
    expect(catalog.mandatoryIds().every((id) => catalog.isSellable(catalog.getModule(id)))).toBe(true);
  });

  test('barcode is optional everywhere (no core/optional mismatch)', () => {
    expect(catalog.getModule('barcode').mandatory).toBe(false);
    expect(catalog.databaseRows().find((r) => r.name === 'barcode').isCore).toBe(false);
  });

  test('the seven sectors exist and their presets hold only sellable catalogue modules, with the mandatory set', () => {
    expect(catalog.SECTORS.map((s) => s.id)).toEqual(['restaurant', 'fast-food', 'cafe', 'bakery', 'retail', 'pharmacy', 'beauty']);
    for (const sector of catalog.SECTORS) {
      const preset = catalog.sectorPreset(sector.id);
      const bad = preset.filter((id) => !catalog.isSellable(catalog.getModule(id)));
      expect({ sector: sector.id, unsellable: bad }).toEqual({ sector: sector.id, unsellable: [] });
      expect(catalog.mandatoryIds().every((id) => preset.includes(id))).toBe(true);
    }
  });

  test('old module names map to catalogue ids', () => {
    for (const [legacy, id] of Object.entries(catalog.LEGACY_NAMES)) {
      expect({ legacy, known: Boolean(catalog.getModule(id)) }).toEqual({ legacy, known: true });
    }
  });

  test('the generator writes the licence modules only: no module added from configuration.features', () => {
    const generator = read('backend/utils/generators/index.js');
    expect(/Adding module from features/.test(generator)).toBe(false);
    expect(/modulesToFilter\.push/.test(generator)).toBe(false);
  });

  test('both seeds read the catalogue and define no module list of their own', () => {
    for (const rel of ['backend/utils/autoSeed.js', 'backend/prisma/seed.js']) {
      const source = read(rel);
      expect({ rel, readsCatalogue: /moduleCatalog/.test(source) }).toEqual({ rel, readsCatalogue: true });
      expect({ rel, ownList: /displayName:\s*'Caisse de base'/.test(source) }).toEqual({ rel, ownList: false });
    }
  });
});

describe('module catalogue vs the copies', () => {
  test('moduleRoutes.js navigation gates = the catalogue modules with a gated POS route', () => {
    expect(navRows.length).toBe(22);
    sameSet('Navigation gates', gatedInCatalogue, gated, 'moduleRoutes.js navigationConfig');
  });

  test('each gated route and permission in moduleRoutes.js matches the catalogue', () => {
    for (const row of navRows.filter((r) => r.modules.length)) {
      const m = catalog.getModule(row.modules[0]);
      expect({ module: m.id, route: row.href, perm: row.perm }).toEqual({ module: m.id, route: m.route, perm: m.permission });
    }
  });

  test('moduleRoutes.js DEMO_MODULES = the catalogue\'s demo modules (their pages stay closed)', () => {
    const demo = catalog.MODULES.filter((m) => m.availability === 'demo').map((m) => m.id);
    sameSet('Demo set', demo, arrayLiteral(moduleRoutes, 'DEMO_MODULES'), 'moduleRoutes.js DEMO_MODULES');
  });

  test('moduleRoutes.js MANDATORY_MODULES and LEGACY_MODULE_NAMES = the catalogue', () => {
    sameSet('Mandatory set', catalog.mandatoryIds(), arrayLiteral(moduleRoutes, 'MANDATORY_MODULES'), 'moduleRoutes.js MANDATORY_MODULES');
    expect(objectLiteral(moduleRoutes, 'LEGACY_MODULE_NAMES')).toEqual(catalog.LEGACY_NAMES);
  });

  test('the main process enabledModules.cjs MANDATORY_MODULES and LEGACY_MODULE_NAMES = the catalogue', () => {
    const main = require('../../pos-template/src/electron/security/enabledModules.cjs');
    sameSet('Main-process mandatory set', catalog.mandatoryIds(), main.MANDATORY_MODULES, 'enabledModules.cjs MANDATORY_MODULES');
    expect({ ...main.LEGACY_MODULE_NAMES }).toEqual(catalog.LEGACY_NAMES);
  });

  test('channelRules.cjs CHANNEL_MODULES names sellable modules: those with a POS page, and those inside another page (sizes and colours, barcodes, batches, weight labels)', () => {
    const { CHANNEL_MODULES } = require('../../pos-template/src/electron/security/channelRules.cjs');
    const used = [...new Set(Object.values(CHANNEL_MODULES).flat())];
    const known = [...routed.map((m) => m.id), 'variants', 'barcode', 'serial-batch', 'weight-scale'];
    expect(used.filter((id) => !known.includes(id) || !catalog.isSellable(catalog.getModule(id)))).toEqual([]);
  });

  test('the editor moduleIds.ts CANONICAL_MODULE_IDS, mandatory set and old names = the catalogue', () => {
    sameSet('Editor gating ids', gatedInCatalogue, arrayLiteral(moduleIds, 'CANONICAL_MODULE_IDS'), 'moduleIds.ts CANONICAL_MODULE_IDS');
    sameSet('Editor mandatory set', catalog.mandatoryIds(), arrayLiteral(moduleIds, 'MANDATORY_MODULE_IDS'), 'moduleIds.ts MANDATORY_MODULE_IDS');
    expect(objectLiteral(moduleIds, 'export const LEGACY_MODULE_NAMES')).toEqual(catalog.LEGACY_NAMES);
  });

  test('RBAC_SPEC.md licence modules = catalogue modules with a permission of their own', () => {
    const table = rbacSpec.slice(rbacSpec.indexOf('| Module (id) |'), rbacSpec.indexOf('Aliases'));
    const specModules = [...table.matchAll(/\| optional \| `([^`]+)` \|/g)].map((m) => m[1]);
    const BASE_PERMISSIONS = ['dashboard', 'sales', 'products', 'inventory', 'customers', 'reports', 'settings', 'user-management'];
    const own = catalog.MODULES.filter((m) => m.permission && !BASE_PERMISSIONS.includes(m.permission)).map((m) => m.id);
    sameSet('RBAC licence modules', own, specModules, 'RBAC_SPEC.md §2');
  });

  test('UserManagementAdvanced.jsx OPTIONAL_MODULES = the same modules, with the catalogue permission ids', () => {
    const rows = [...userAdmin.matchAll(/\{ id: '([^']+)',[^}]*configModule: '([^']+)' \}/g)].map((m) => ({ perm: m[1], module: m[2] }));
    const BASE_PERMISSIONS = ['dashboard', 'sales', 'products', 'inventory', 'customers', 'reports', 'settings', 'user-management'];
    const own = catalog.MODULES.filter((m) => m.permission && !BASE_PERMISSIONS.includes(m.permission));
    sameSet('POS RBAC optional modules', own.map((m) => m.id), rows.map((r) => r.module), 'UserManagementAdvanced.jsx OPTIONAL_MODULES');
    for (const row of rows) expect({ module: row.module, perm: row.perm }).toEqual({ module: row.module, perm: catalog.getModule(row.module).permission });
  });
});

describe('module catalogue vs the admin\'s names', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../admin/src/lib/labels.js'), 'utf8');
  const namesOf = (constant) => {
    const body = source.split(`export const ${constant} = {`)[1].split('\n};')[0];
    return Object.fromEntries([...body.matchAll(/'?([\w-]+)'?: '([^']+)'/g)].map(([, id, name]) => [id, name]));
  };
  test.each([['SECTOR_NAMES', 'sectors'], ['CATEGORY_NAMES', 'categories']])('labels.js %s = the catalogue\'s %s', (constant, list) => {
    const { [list]: rows } = require('../../backend/config/moduleCatalog.json');
    expect(namesOf(constant)).toEqual(Object.fromEntries(rows.map((row) => [row.id, row.name.fr])));
  });
});

describe('module catalogue helpers', () => {
  test('resolveLicenceModules adds the mandatory set and dependencies, maps old names, refuses unsold and unknown', () => {
    const r = catalog.resolveLicenceModules(['loyalty-program', 'appointments', 'gift-cards', 'rental', 'nope']);
    expect(r.ids).toEqual(expect.arrayContaining(['pos-core', 'inventory', 'reports', 'user-management', 'loyalty', 'customer-management', 'appointments', 'services']));
    expect(r.unavailable).toEqual(['gift-cards', 'rental']);
    expect(r.unknown).toEqual(['nope']);
  });

  test('Service rapide is part of the till: old licences are read, it is never offered or preselected', () => {
    expect(catalog.getModule('quick-service')).toBe(null);
    expect(catalog.resolveLicenceModules(['quick-service', 'tables'])).toMatchObject({ unknown: [], unavailable: [], ids: expect.arrayContaining(['pos-core', 'tables']) });
    const { resolveEnabledModules } = require('../../pos-template/src/electron/security/enabledModules.cjs');
    const old = resolveEnabledModules({ licenseResult: { license: { modules: [{ name: 'quick-service' }, { name: 'barcode' }] } }, isPackaged: true });
    expect(sorted(old.modules)).toEqual(sorted(['pos-core', 'inventory', 'reports', 'user-management', 'barcode']));
  });

  test('normalizeSectorId maps the editor and old ids', () => {
    expect(catalog.normalizeSectorId('services')).toBe('beauty');
    expect(catalog.normalizeSectorId('grocery')).toBe('bakery');
    expect(catalog.normalizeSectorId('Restaurant')).toBe('restaurant');
    expect(catalog.normalizeSectorId('unknown')).toBe(null);
  });
});
