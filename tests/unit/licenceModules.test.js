/**
 * Licence creation and the module catalogue (MODULES_AUDIT.md items 3 and 6): a licence
 * always carries the mandatory set and the dependencies of what was picked; a module that
 * is not sold yet (demo page, nothing behind it) or unknown is refused WITH its id, before
 * any licence row is written; old module names still resolve; a re-issued licence drops
 * the unsold modules it inherited instead of failing.
 */
const { describe, it, beforeEach, expect } = require('@jest/globals');

const catalog = require('../../backend/utils/moduleCatalog');

// A database seeded from the catalogue: row ids are `row-<catalogue id>`.
const mockRows = catalog.MODULES.map((m) => ({ id: `row-${m.id}`, name: m.id, displayName: m.name.fr, category: m.category, isCore: m.mandatory }));
const mockAttached = [];
const mockCreated = [];

jest.mock('../../backend/src/config/database', () => ({ license: {}, licenseConfiguration: { upsert: jest.fn(async (a) => a.create) } }));
jest.mock('../../backend/src/repositories/clientRepository', () => ({ findById: async (id) => ({ id, name: 'Client' }) }));
jest.mock('../../backend/src/repositories/moduleRepository', () => ({
  findCoreModules: async () => mockRows.filter((r) => r.isCore),
  findAll: async ({ where } = {}) => {
    if (where?.id?.in) return mockRows.filter((r) => where.id.in.includes(r.id));
    if (where?.name?.in) return mockRows.filter((r) => where.name.in.includes(r.name));
    return mockRows;
  },
  attachToLicense: async (licenseId, ids) => { mockAttached.push({ licenseId, ids }); },
}));
jest.mock('../../backend/src/services/license/keys', () => ({ getPublicKey: () => 'pub', getPrivateKey: () => 'priv' }));

const licenseRepository = require('../../backend/src/repositories/licenseRepository');
const licenseService = require('../../backend/src/services/licenseService');

const names = (ids) => ids.map((id) => id.replace('row-', '')).sort();
const base = { clientId: 'c1', sector: 'restaurant', licenseType: 'LIFETIME' };

beforeEach(() => {
  mockAttached.length = 0;
  mockCreated.length = 0;
  jest.restoreAllMocks();
  jest.spyOn(licenseRepository, 'create').mockImplementation(async (data) => { mockCreated.push(data); return { id: 'lic-1', ...data }; });
  jest.spyOn(licenseRepository, 'createActivationHistory').mockImplementation(async () => ({}));
  jest.spyOn(licenseService, 'generateLicenseFile').mockImplementation(async () => ({}));
  jest.spyOn(licenseService, 'getLicenseById').mockImplementation(async (id) => ({ id }));
});

describe('createLicense and the catalogue', () => {
  it('adds the mandatory set (user management included) and the dependencies', async () => {
    await licenseService.createLicense({ ...base, modules: ['row-loyalty', 'appointments'] });
    expect(names(mockAttached[0].ids)).toEqual(
      ['pos-core', 'inventory', 'reports', 'user-management', 'loyalty', 'customer-management', 'appointments', 'services'].sort(),
    );
  });

  it('an empty module list still gives the mandatory set', async () => {
    await licenseService.createLicense({ ...base, modules: [] });
    expect(names(mockAttached[0].ids)).toEqual([...catalog.mandatoryIds()].sort());
  });

  it.each([['production'], ['gift-cards'], ['rental'], ['row-offline-mode']])(
    'refuses a module that is not sold yet (%s), naming it, and writes no licence',
    async (module) => {
      await expect(licenseService.createLicense({ ...base, modules: ['kitchen', module] }))
        .rejects.toThrow(`Module non disponible à la vente : ${module.replace('row-', '')}`);
      expect(mockCreated).toHaveLength(0);
      expect(mockAttached).toHaveLength(0);
    },
  );

  it('refuses an unknown module with its name', async () => {
    await expect(licenseService.createLicense({ ...base, modules: ['teleportation'] })).rejects.toThrow('Module inconnu : teleportation');
    expect(mockCreated).toHaveLength(0);
  });

  it('old module names (an old-format licence or CLI) resolve to catalogue ids', async () => {
    await licenseService.createLicense({ ...base, modules: ['kitchen-printer', 'table-management', 'loyalty-program'] });
    expect(names(mockAttached[0].ids)).toEqual(expect.arrayContaining(['kitchen', 'tables', 'loyalty', 'customer-management']));
  });

  it('an old sector id is stored as the canonical one (services -> beauty); an unknown one is kept', async () => {
    await licenseService.createLicense({ ...base, sector: 'services', modules: [] });
    expect(mockCreated[0].sector).toBe('beauty');
    await licenseService.createLicense({ ...base, sector: 'Boulangerie', modules: [] });
    expect(mockCreated[1].sector).toBe('bakery');
    await licenseService.createLicense({ ...base, sector: 'garage', modules: [] });
    expect(mockCreated[2].sector).toBe('garage');
  });

  it('a re-issued licence drops the unsold modules it inherited instead of failing', async () => {
    await licenseService.createLicense({ ...base, moduleIds: ['row-kitchen', 'row-production'], dropUnsoldModules: true });
    const attached = names(mockAttached[0].ids);
    expect(attached).toContain('kitchen');
    expect(attached).not.toContain('production');
  });
});
