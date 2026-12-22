/**
 * The Publier payload, end to end through the backend write path:
 * portal body (frontend/src/hooks/usePOSGenerator.ts `licenseData`) → JSON →
 * validate(createLicenseSchema) → licenseService.createLicense →
 * licenseRepository.updateConfiguration (sanitizeConfiguration → rawConfig) →
 * the stored row → validateLicense → ThemeCustomizer → app-config.json `layout`.
 *
 * Prisma is replaced at backend/src/config/database; every other step is the
 * production code. The payload is tests/fixtures/publish-payload-tuiles.json,
 * exported from the builder's own Publier code (export-layout-fixture.mjs).
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');

const mockUpserts = [];
jest.mock('../../backend/src/config/database', () => ({
  license: {},
  licenseConfiguration: { upsert: jest.fn(async (args) => { mockUpserts.push(args); return args.create; }) }
}));
jest.mock('../../backend/src/repositories/clientRepository', () => ({
  findById: async (id) => ({ id, name: 'Café Tuiles' })
}));
jest.mock('../../backend/src/repositories/moduleRepository', () => ({
  findCoreModules: async () => [],
  // Answers like a database seeded from the module catalogue; the fixture's row ids are
  // the e2e mock's (e2e-builder/realRoute.ts: m1 pos-core, m2 reports, m3 inventory).
  findAll: async ({ where } = {}) => {
    const fixtureRows = { m1: 'pos-core', m2: 'reports', m3: 'inventory' };
    if (where?.id?.in) return where.id.in.filter((id) => fixtureRows[id]).map((id) => ({ id, name: fixtureRows[id] }));
    return (where?.name?.in || []).map((name) => ({ id: `row-${name}`, name }));
  },
  attachToLicense: async () => {}
}));
jest.mock('../../backend/src/services/license/keys', () => ({
  getPublicKey: () => 'test-public-key',
  getPrivateKey: () => 'test-private-key'
}));

const { validate } = require('../../backend/src/middleware/validator');
const { createLicenseSchema } = require('../../backend/src/validators/licenseValidator');
const licenseRepository = require('../../backend/src/repositories/licenseRepository');
const licenseService = require('../../backend/src/services/licenseService');
const { validateLicense } = require('../../backend/utils/config/license-validator');
const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');

const PUBLISHED = JSON.parse(fs.readFileSync(`${__dirname}/../fixtures/publish-payload-tuiles.json`, 'utf8'));

describe('Publier payload → rawConfig → app-config.json', () => {
  let writtenConfig;
  let originalWriteFileSync;
  let originalExistsSync;

  beforeEach(() => {
    mockUpserts.length = 0;
    jest.spyOn(licenseRepository, 'create').mockImplementation(async (data) => ({ id: 'lic-1', ...data }));
    jest.spyOn(licenseRepository, 'createActivationHistory').mockImplementation(async () => ({}));
    jest.spyOn(licenseService, 'generateLicenseFile').mockImplementation(async () => ({}));
    jest.spyOn(licenseService, 'getLicenseById').mockImplementation(async (id) => ({ id }));
    originalWriteFileSync = fs.writeFileSync;
    originalExistsSync = fs.existsSync;
  });

  afterEach(() => {
    fs.writeFileSync = originalWriteFileSync;
    fs.existsSync = originalExistsSync;
  });

  /** Exactly what usePOSGenerator.ts sends to POST /api/licenses, after axios' JSON round trip. */
  function portalBody() {
    return JSON.parse(JSON.stringify({
      clientId: 'client-1',
      sector: 'restaurant',
      licenseType: 'LIFETIME',
      bindingType: 'MACHINE',
      expirationDate: null,
      modules: ['m1', 'm3'],
      configuration: { ...PUBLISHED, forcePortableMode: false },
      userId: 'user-1',
      createdBy: 'user-1',
      userName: 'Owner',
      userEmail: 'owner@example.test'
    }));
  }

  it('the payload carries the legacy keys plus a v1 layoutDocument', () => {
    const { layoutDocument, ...legacy } = PUBLISHED;
    expect(Object.keys(layoutDocument).sort()).toEqual(['activePageId', 'defaultBreakpoint', 'design', 'pages', 'schemaVersion', 'shell', 'tokens']);
    expect(layoutDocument.schemaVersion).toBe(1);
    expect(layoutDocument.design.id).toBe('tuiles');
    expect(layoutDocument.pages.map((page) => page.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users', 'page-1']);
    expect(legacy.fontFamily).toBeDefined();
    expect(legacy.borderRadius).toBeDefined();
  });

  it('reaches createLicense and rawConfig unchanged, then app-config.json layout', async () => {
    const req = { body: portalBody() };
    const next = jest.fn();
    validate(createLicenseSchema)(req, { status: () => ({ json: () => {} }) }, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.body.configuration.layoutDocument).toEqual(PUBLISHED.layoutDocument);

    const createSpy = jest.spyOn(licenseService, 'createLicense');
    await licenseService.createLicense({ ...req.body, createdBy: req.body.createdBy || 'admin' });
    expect(createSpy.mock.calls[0][0].configuration.layoutDocument).toEqual(PUBLISHED.layoutDocument);

    expect(mockUpserts).toHaveLength(1);
    const stored = mockUpserts[0].create;
    expect(stored.rawConfig.layoutDocument).toEqual(PUBLISHED.layoutDocument);
    expect(stored.rawConfig).toEqual({ ...PUBLISHED, forcePortableMode: false });
    // Typed columns sit beside rawConfig; layoutDocument has none.
    expect(stored.fontFamily).toBe(PUBLISHED.fontFamily);
    expect(stored).not.toHaveProperty('layoutDocument');

    // Generation: the raw Prisma row (routes/pos.js) → validateLicense → ThemeCustomizer.
    const { licenseId, ...row } = stored;
    const validated = await validateLicense({
      id: licenseId, licenseKey: 'CPOS-TEST-0001', isActive: true, bindingType: 'MACHINE',
      client: { id: 'client-1', name: 'Café Tuiles' }, modules: [], configuration: row
    });
    fs.existsSync = jest.fn(() => true);
    fs.writeFileSync = jest.fn((filePath, content) => { writtenConfig = JSON.parse(content); });
    await new ThemeCustomizer('/tmp/project', validated).applyCustomization();

    expect(writtenConfig.layout).toEqual({ schemaVersion: 1, document: PUBLISHED.layoutDocument });
    expect(writtenConfig.theme.fontFamily).toBe(PUBLISHED.fontFamily);
  });
});
