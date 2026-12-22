/**
 * MODULES_AUDIT.md item 6: old-format licences keep working.
 *   - backend/scripts/migrate-module-names.js plans the move of old module names, old
 *     sector ids and rawConfig module lists onto the catalogue, never touching a signed
 *     payload, and lists the licences to re-issue;
 *   - licenseService.changeModules re-issues: catalogue rules, licence version + 1, a NEW
 *     signed file; the old file is not edited.
 */
const { describe, it, expect, beforeEach } = require('@jest/globals');

const { planMigration, applyMigration } = require('../../backend/scripts/migrate-module-names');
const catalog = require('../../backend/utils/moduleCatalog');

/** An old-format database: module rows named the old way, a licence signed with them. */
const OLD = {
  modules: [
    ...catalog.MODULES.map((m) => ({ id: `row-${m.id}`, name: m.id })),
    { id: 'row-old-kitchen', name: 'kitchen-printer' },
    { id: 'row-old-tables', name: 'table-management' },
    { id: 'row-old-weird', name: 'teleportation' },
  ],
  licenseModules: [
    { id: 'lm1', licenseId: 'L1', moduleId: 'row-pos-core', isEnabled: true },
    { id: 'lm2', licenseId: 'L1', moduleId: 'row-old-kitchen', isEnabled: true },
    { id: 'lm3', licenseId: 'L1', moduleId: 'row-old-tables', isEnabled: true },
    { id: 'lm4', licenseId: 'L1', moduleId: 'row-tables', isEnabled: true }, // already has the new row too
    { id: 'lm5', licenseId: 'L2', moduleId: 'row-old-weird', isEnabled: true },
  ],
  licenses: [
    { id: 'L1', sector: 'grocery', signedLicensePayload: { modules: [{ name: 'pos-core' }, { name: 'kitchen-printer' }, { name: 'table-management' }] } },
    { id: 'L2', sector: 'restaurant', signedLicensePayload: { modules: catalog.mandatoryIds().map((name) => ({ name })) } },
  ],
  configurations: [{ licenseId: 'L1', rawConfig: { businessName: 'Old', modules: ['pos-core', 'loyalty-program', 'row-tables'] } }],
};

describe('planMigration (an old-format licence)', () => {
  const plan = planMigration(OLD);

  it('moves old module names onto the catalogue rows (and drops a duplicate)', () => {
    expect(plan.moveLicenseModules).toEqual([
      { licenseModuleId: 'lm2', licenseId: 'L1', from: 'kitchen-printer', to: 'kitchen', toModuleId: 'row-kitchen', duplicate: false },
      { licenseModuleId: 'lm3', licenseId: 'L1', from: 'table-management', to: 'tables', toModuleId: 'row-tables', duplicate: true },
    ]);
  });

  it('reports a module no catalogue entry knows, without touching it', () => {
    expect(plan.unknown).toEqual([{ licenseId: 'L2', module: 'teleportation' }]);
  });

  it('maps old sector ids to the canonical ones', () => {
    expect(plan.sectors).toEqual([{ licenseId: 'L1', from: 'grocery', to: 'bakery' }]);
  });

  it('maps old names in rawConfig.modules and keeps row ids', () => {
    expect(plan.rawConfigs).toEqual([{ licenseId: 'L1', from: ['pos-core', 'loyalty-program', 'row-tables'], to: ['pos-core', 'loyalty', 'row-tables'] }]);
  });

  it('lists the signed licences to re-issue (old names, missing mandatory), never edits them', () => {
    expect(plan.toReissue).toEqual([{ licenseId: 'L1', oldNames: ['kitchen-printer', 'table-management'], missingMandatory: ['inventory', 'reports', 'user-management'] }]);
    expect(OLD.licenses[0].signedLicensePayload.modules[1].name).toBe('kitchen-printer');
  });

  it('applyMigration writes the plan and nothing about signatures', async () => {
    const calls = [];
    const record = (table, op) => async (args) => { calls.push([table, op, args]); return { rawConfig: OLD.configurations[0].rawConfig }; };
    const prisma = {
      licenseModule: { update: record('licenseModule', 'update'), delete: record('licenseModule', 'delete') },
      license: { update: record('license', 'update') },
      licenseConfiguration: { findUnique: record('licenseConfiguration', 'findUnique'), update: record('licenseConfiguration', 'update') },
    };
    await applyMigration(prisma, plan);
    expect(calls.map(([t, o]) => `${t}.${o}`)).toEqual([
      'licenseModule.update', 'licenseModule.delete', 'license.update', 'licenseConfiguration.findUnique', 'licenseConfiguration.update',
    ]);
    const written = JSON.stringify(calls);
    expect(written).not.toMatch(/signature|signedLicensePayload/);
  });
});

// ── re-issue: licenseService.changeModules ───────────────────────────────────────────
const mockRows = catalog.MODULES.map((m) => ({ id: `row-${m.id}`, name: m.id }));
const mockState = { modules: [], version: 1, replaced: null, updates: [], history: [] };

jest.mock('../../backend/src/config/database', () => ({ license: {}, licenseConfiguration: {} }));
jest.mock('../../backend/src/repositories/clientRepository', () => ({ findById: async (id) => ({ id, name: 'C' }) }));
jest.mock('../../backend/src/repositories/moduleRepository', () => ({
  findById: async (id) => mockRows.find((r) => r.id === id) || null,
  findAll: async ({ where } = {}) => {
    if (where?.id?.in) return mockRows.filter((r) => where.id.in.includes(r.id));
    if (where?.name?.in) return mockRows.filter((r) => where.name.in.includes(r.name));
    return mockRows;
  },
  replaceForLicense: async (licenseId, ids) => { mockState.replaced = ids; mockState.modules = ids.map((id) => mockRows.find((r) => r.id === id)); },
}));
jest.mock('../../backend/src/services/license/keys', () => ({ getPublicKey: () => 'pub', getPrivateKey: () => 'priv' }));

const licenseRepository = require('../../backend/src/repositories/licenseRepository');
const licenseService = require('../../backend/src/services/licenseService');

describe('changeModules: changing modules after delivery issues a NEW signed licence', () => {
  let signedFiles;
  beforeEach(() => {
    jest.restoreAllMocks();
    mockState.modules = ['pos-core', 'inventory', 'reports', 'user-management', 'tables'].map((n) => mockRows.find((r) => r.name === n));
    mockState.version = 3;
    mockState.history = [];
    signedFiles = [];
    jest.spyOn(licenseService, 'getLicenseById').mockImplementation(async (id) => ({
      id, status: 'ACTIVE', licenseVersion: mockState.version,
      modules: mockState.modules.map((m) => ({ isEnabled: true, module: m })),
    }));
    jest.spyOn(licenseRepository, 'update').mockImplementation(async (id, data) => { if (data.licenseVersion) mockState.version = data.licenseVersion; return {}; });
    jest.spyOn(licenseRepository, 'createActivationHistory').mockImplementation(async (h) => { mockState.history.push(h); });
    jest.spyOn(licenseService, 'generateLicenseFile').mockImplementation(async () => {
      const file = { payload: { licenseVersion: mockState.version, modules: mockState.modules.map((m) => ({ name: m.name, isEnabled: true })) } };
      signedFiles.push(file);
      return file;
    });
  });

  it('adds a module: version + 1, a new signed file with it, history records the change', async () => {
    const { licenseFile } = await licenseService.changeModules('L1', ['tables', 'kitchen']);
    expect(licenseFile.payload.licenseVersion).toBe(4);
    expect(licenseFile.payload.modules.map((m) => m.name)).toEqual(expect.arrayContaining(['kitchen', 'tables', 'user-management']));
    expect(mockState.history[0]).toMatchObject({ action: 'MODULES_CHANGED', details: { licenseVersion: 4, added: ['kitchen'], removed: [] } });
    expect(signedFiles).toHaveLength(1);
  });

  it('refuses a module not sold yet, with its id, and signs nothing', async () => {
    await expect(licenseService.changeModules('L1', ['gift-cards'])).rejects.toThrow('Module non disponible à la vente : gift-cards');
    expect(signedFiles).toHaveLength(0);
  });

  it('detaching a mandatory module or one another module needs is refused', async () => {
    await expect(licenseService.detachModule('L1', 'row-user-management')).rejects.toThrow('Module obligatoire');
    mockState.modules.push(mockRows.find((r) => r.name === 'customer-management'), mockRows.find((r) => r.name === 'loyalty'));
    await expect(licenseService.detachModule('L1', 'row-customer-management')).rejects.toThrow('nécessaire pour : loyalty');
    expect(signedFiles).toHaveLength(0);
  });

  it('the single-module routes re-sign too (toggle off = detach, on = attach)', async () => {
    await licenseService.toggleModule('L1', 'row-tables', false);
    expect(mockState.modules.map((m) => m.name)).not.toContain('tables');
    await licenseService.toggleModule('L1', 'row-kitchen', true);
    expect(mockState.modules.map((m) => m.name)).toContain('kitchen');
    expect(signedFiles).toHaveLength(2);
  });

  it('a revoked licence cannot change modules', async () => {
    licenseService.getLicenseById.mockImplementation(async (id) => ({ id, status: 'REVOKED', modules: [] }));
    await expect(licenseService.changeModules('L1', ['kitchen'])).rejects.toThrow('REVOKED');
  });
});
