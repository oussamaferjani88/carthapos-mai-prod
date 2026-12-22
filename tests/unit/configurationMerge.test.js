/**
 * Admin configuration edits (`PUT /api/licenses/:id/configuration`) merge into the
 * stored configuration instead of replacing it: an edit that omits layoutDocument
 * keeps it; an explicit null clears it. Prisma is mocked at
 * backend/src/config/database; the service and repository are the real ones.
 */

const { describe, it, beforeEach, expect } = require('@jest/globals');

const mockDb = { stored: null, upserts: [] };
jest.mock('../../backend/src/config/database', () => ({
  license: {},
  licenseConfiguration: {
    findUnique: jest.fn(async () => mockDb.stored),
    upsert: jest.fn(async (args) => { mockDb.upserts.push(args); return args.update; })
  }
}));
jest.mock('../../backend/src/services/license/keys', () => ({
  getPublicKey: () => 'test-public-key',
  getPrivateKey: () => 'test-private-key'
}));

const { validate } = require('../../backend/src/middleware/validator');
const { updateConfigurationSchema } = require('../../backend/src/validators/licenseValidator');
const licenseService = require('../../backend/src/services/licenseService');

const LAYOUT = { schemaVersion: 1, pages: [{ pageId: 'dashboard', instances: [], placements: { desktop: [] } }] };

/** A stored row as Prisma returns it: typed columns (with defaults) + rawConfig. */
function storedRow(rawConfig) {
  return {
    id: 'cfg-1',
    licenseId: 'lic-1',
    businessName: 'Le Gourmet',
    primaryColor: '#111111',
    borderRadius: 'medium',
    shadowIntensity: 1, // Prisma default: the portal's "medium" never fit this Float column
    appTitle: null,
    rawConfig
  };
}

/** The admin route: validate(updateConfigurationSchema) then the service. */
async function adminEdit(body) {
  const req = { body };
  const next = jest.fn();
  validate(updateConfigurationSchema)(req, { status: () => ({ json: () => {} }) }, next);
  expect(next).toHaveBeenCalledTimes(1);
  await licenseService.updateConfiguration('lic-1', req.body);
  return mockDb.upserts[mockDb.upserts.length - 1].update;
}

describe('licence configuration edit merges into the stored configuration', () => {
  beforeEach(() => {
    mockDb.upserts.length = 0;
    mockDb.stored = storedRow({
      businessName: 'Le Gourmet',
      primaryColor: '#111111',
      welcomeText: 'Bienvenue',
      shadowIntensity: 'medium',
      layoutDocument: LAYOUT
    });
    jest.spyOn(licenseService, 'getLicenseById').mockImplementation(async (id) => ({ id }));
  });

  it('keeps layoutDocument and every other stored key when the edit omits them', async () => {
    const written = await adminEdit({ primaryColor: '#222222' });

    expect(written.primaryColor).toBe('#222222');
    expect(written.rawConfig).toEqual({
      businessName: 'Le Gourmet',
      primaryColor: '#222222',
      borderRadius: 'medium',
      welcomeText: 'Bienvenue',
      shadowIntensity: 'medium',
      layoutDocument: LAYOUT
    });
  });

  it('clears layoutDocument on an explicit null', async () => {
    const written = await adminEdit({ layoutDocument: null });

    expect(written.rawConfig).not.toHaveProperty('layoutDocument');
    expect(written.rawConfig.welcomeText).toBe('Bienvenue');
  });

  it('replaces layoutDocument when the edit sends a new one', async () => {
    const next = { ...LAYOUT, pages: [...LAYOUT.pages, { pageId: 'sales', instances: [], placements: { desktop: [] } }] };
    const written = await adminEdit({ layoutDocument: next });

    expect(written.rawConfig.layoutDocument).toEqual(next);
  });

  it('keeps a rawConfig string a column could not hold (shadowIntensity "medium")', async () => {
    const written = await adminEdit({ borderRadius: 'full' });

    expect(written.rawConfig.shadowIntensity).toBe('medium');
    expect(written.borderRadius).toBe('full');
  });

  it('falls back to the typed columns for a row without rawConfig', async () => {
    mockDb.stored = storedRow(null);
    const written = await adminEdit({ borderRadius: 'xl' });

    expect(written.rawConfig).toEqual({ businessName: 'Le Gourmet', primaryColor: '#111111', borderRadius: 'xl', shadowIntensity: 1 });
  });

  it('writes the edit alone when there is no stored configuration yet', async () => {
    mockDb.stored = null;
    const written = await adminEdit({ layoutDocument: LAYOUT });

    expect(written.rawConfig).toEqual({ layoutDocument: LAYOUT });
    expect(written.businessName).toBe('Mon Entreprise');
  });
});
