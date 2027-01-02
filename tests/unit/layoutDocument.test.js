/**
 * Unit Tests for delivering the pos-builder layout document to the generated POS.
 *
 * - `validateLayoutDocument` (backend/utils/config/layout-document-validator.js):
 *   the structural bounds the generator enforces before embedding a document.
 * - `ThemeCustomizer` writes a valid `rawConfig.layoutDocument` to app-config.json
 *   under `layout: { schemaVersion, document }`; an absent or invalid one is left
 *   out (with a warning) and generation goes on.
 *
 * The "real" document is tests/fixtures/publish-payload-tuiles.json, exported from
 * the builder's own Publier code by tests/fixtures/export-layout-fixture.mjs.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');

jest.mock('../../backend/src/services/license/keys', () => ({
  getPublicKey: () => 'test-public-key',
  getPrivateKey: () => 'test-private-key'
}));
// tests/setup.js sets LOG_LEVEL=error, so warnings are read off a mocked logger.
const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.mock('../../backend/utils/common/logger', () => ({ createLogger: () => mockLogger }));

const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');
const { validateLayoutDocument, LIMITS } = require('../../backend/utils/config/layout-document-validator');

const PUBLISHED = JSON.parse(fs.readFileSync(`${__dirname}/../fixtures/publish-payload-tuiles.json`, 'utf8'));
const clone = (value) => JSON.parse(JSON.stringify(value));
const realDocument = () => clone(PUBLISHED.layoutDocument);
const minimalDocument = () => ({
  schemaVersion: 1,
  pages: [{ pageId: 'dashboard', instances: [], placements: { desktop: [], tablet: [], mobile: [] } }]
});

describe('validateLayoutDocument', () => {
  it('accepts the Tuiles document the portal publishes', () => {
    const result = validateLayoutDocument(realDocument());
    expect(result).toEqual({ ok: true, schemaVersion: 1, bytes: Buffer.byteLength(JSON.stringify(PUBLISHED.layoutDocument)) });
  });

  it.each([
    ['null', null],
    ['an array', [minimalDocument()]],
    ['a JSON string', JSON.stringify(minimalDocument())]
  ])('rejects %s', (_label, value) => {
    expect(validateLayoutDocument(value)).toEqual({ ok: false, error: 'layout document is not a JSON object' });
  });

  it.each([2, 0, '1', 1.5, undefined])('rejects schemaVersion %p', (schemaVersion) => {
    const result = validateLayoutDocument({ ...minimalDocument(), schemaVersion });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/^unsupported schemaVersion/);
  });

  it('rejects a document of 1 MB or more', () => {
    const doc = minimalDocument();
    // Many strings, each under the string limit, adding up past 1 MB.
    doc.pages[0].instances = Array.from({ length: 120 }, (_, i) => ({ instanceId: `w${i}`, note: 'x'.repeat(9000) }));
    const result = validateLayoutDocument(doc);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/bytes \(max 1048575\)$/);
  });

  it('rejects nesting 20 levels deep, accepts 19', () => {
    const nest = (levels) => {
      // The root document is level 1, `pages` level 2, so add levels - 2 below a page.
      const doc = minimalDocument();
      let node = doc.pages[0];
      for (let i = 3; i < levels; i++) node = node.child = {};
      return doc;
    };
    expect(validateLayoutDocument(nest(LIMITS.maxDepth - 1)).ok).toBe(true);
    expect(validateLayoutDocument(nest(LIMITS.maxDepth)).error).toMatch(/^nesting deeper than 19/);
  });

  it('rejects an array of 2000 items or a string of 10 000 characters', () => {
    const longArray = minimalDocument();
    longArray.pages[0].instances = new Array(2000).fill(null);
    expect(validateLayoutDocument(longArray).error).toBe('array too long at document.pages[0].instances');

    const longString = minimalDocument();
    longString.pages[0].name = 'x'.repeat(10000);
    expect(validateLayoutDocument(longString).error).toBe('string too long at document.pages[0].name');
  });

  it.each(['__proto__', 'constructor', 'prototype'])('rejects a "%s" key at any depth', (key) => {
    // JSON.parse creates `__proto__` as an own key, exactly as a request body would.
    const doc = JSON.parse(`{"schemaVersion":1,"pages":[{"pageId":"p","instances":[{"props":{"${key}":{"polluted":true}}}],"placements":{"desktop":[]}}]}`);
    expect(validateLayoutDocument(doc).error).toBe(`forbidden key "${key}" at document.pages[0].instances[0].props`);
    expect({}.polluted).toBeUndefined();
  });

  it.each([
    ['no pages', { pages: [] }, 'pages must be a non-empty array'],
    ['a page without pageId', { pages: [{ instances: [], placements: {} }] }, 'pages[0].pageId is missing'],
    ['instances not an array', { pages: [{ pageId: 'p', instances: {}, placements: {} }] }, 'pages[0].instances is not an array'],
    ['placements missing', { pages: [{ pageId: 'p', instances: [] }] }, 'pages[0].placements is not an object'],
    ['a breakpoint not an array', { pages: [{ pageId: 'p', instances: [], placements: { desktop: {} } }] }, 'pages[0].placements.desktop is not an array']
  ])('rejects %s', (_label, patch, error) => {
    expect(validateLayoutDocument({ schemaVersion: 1, ...patch })).toEqual({ ok: false, error });
  });
});

describe('a design with the shop\'s logo', () => {
  const { updateConfigurationSchema, createLicenseSchema } = require('../../backend/src/validators/licenseValidator');
  const withLogo = (logo) => { const doc = realDocument(); doc.tokens.business.logo = logo; return doc; };
  const picture = (bytes) => `data:image/png;base64,${Buffer.alloc(bytes, 7).toString('base64')}`;

  it('is delivered whole, up to the heaviest logo the editor takes', () => {
    for (const bytes of [10, 9000, 50000, 600000]) expect(validateLayoutDocument(withLogo(picture(bytes))).ok).toBe(true);
    const document = withLogo(picture(600000));
    const { appConfig } = new ThemeCustomizer(null, { id: 'l', licenseKey: 'K', client: { id: 'c', name: 'C' }, bindingType: 'MACHINE', configuration: { businessName: 'C', rawConfig: { ...PUBLISHED, layoutDocument: document } } }).buildAppConfig();
    expect(appConfig.layout.document).toEqual(document);
  });

  it('only a picture may be that long, and only there', () => {
    for (const logo of ['x'.repeat(20000), `data:text/html;base64,${'A'.repeat(20000)}`, picture(800000)]) expect(validateLayoutDocument(withLogo(logo)).error).toBe('string too long at document.tokens.business.logo');
    const elsewhere = realDocument();
    elsewhere.tokens.business.address = picture(9000);
    expect(validateLayoutDocument(elsewhere).error).toBe('string too long at document.tokens.business.address');
  });

  it('a design no till could be given is refused when it is saved', () => {
    const bad = withLogo('x'.repeat(20000));
    const create = (configuration) => createLicenseSchema.validate({ clientId: 'c', sector: 'retail', licenseType: 'LIFETIME', configuration }).error?.message;
    expect(updateConfigurationSchema.validate({ layoutDocument: bad }).error.message).toMatch(/^Ce design ne peut pas être enregistré/);
    expect(create({ layoutDocument: bad })).toMatch(/^Ce design/);
    expect(create({ rawConfig: { layoutDocument: bad } })).toMatch(/^Ce design/);
    for (const layoutDocument of [withLogo(picture(50000)), null]) {
      expect(updateConfigurationSchema.validate({ layoutDocument }).error).toBeUndefined();
      expect(create({ layoutDocument })).toBeUndefined();
    }
    expect(create({ businessName: 'x' })).toBeUndefined();
  });
});

describe('ThemeCustomizer layout', () => {
  let originalExistsSync;
  let originalMkdirSync;
  let originalWriteFileSync;
  let writtenConfig;

  beforeEach(() => {
    originalExistsSync = fs.existsSync;
    originalMkdirSync = fs.mkdirSync;
    originalWriteFileSync = fs.writeFileSync;
    writtenConfig = null;
    fs.existsSync = jest.fn(() => true);
    fs.mkdirSync = jest.fn();
    fs.writeFileSync = jest.fn((filePath, content) => {
      writtenConfig = JSON.parse(content);
    });
  });

  afterEach(() => {
    fs.existsSync = originalExistsSync;
    fs.mkdirSync = originalMkdirSync;
    fs.writeFileSync = originalWriteFileSync;
    delete process.env.EMIT_LAYOUT_DOCUMENT;
  });

  // The shape `backend/routes/pos.js` hands over: typed columns + the full payload in rawConfig.
  const generate = (layoutDocument) => new ThemeCustomizer('/tmp/project', {
    id: 'lic-1',
    licenseKey: 'KEY-1',
    client: { id: 'client-1', name: 'Test Client' },
    bindingType: 'MACHINE',
    configuration: { businessName: 'Café Tuiles', rawConfig: { ...PUBLISHED, layoutDocument } }
  }).applyCustomization();

  const warnings = () => mockLogger.warn.mock.calls.map((args) => args.join(' '));

  it('writes a valid document under layout, unchanged, with its schemaVersion', async () => {
    await generate(realDocument());

    expect(writtenConfig.layout.schemaVersion).toBe(1);
    expect(writtenConfig.layout.document).toEqual(PUBLISHED.layoutDocument);
    expect(warnings()).toEqual([]);
  });

  it('writes no layout key when there is no document', async () => {
    await generate(undefined);

    expect(writtenConfig).not.toHaveProperty('layout');
    expect(writtenConfig.theme.businessName).toBe('Café Tuiles');
    expect(warnings()).toEqual([]);
  });

  it.each([
    ['an unknown schemaVersion', () => ({ ...realDocument(), schemaVersion: 99 }), 'unsupported schemaVersion 99'],
    ['a __proto__ key', () => JSON.parse('{"schemaVersion":1,"__proto__":{"x":1},"pages":[]}'), 'forbidden key "__proto__" at document'],
    ['an oversized document', () => ({ ...realDocument(), padding: Array.from({ length: 200 }, () => 'x'.repeat(9000)) }), 'bytes (max 1048575)']
  ])('leaves out %s with a warning, and still writes app-config.json', async (_label, makeDocument, reason) => {
    await generate(makeDocument());

    expect(writtenConfig).not.toHaveProperty('layout');
    expect(writtenConfig.theme.businessName).toBe('Café Tuiles');
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toContain('Layout document left out of app-config.json');
    expect(warnings()[0]).toContain(reason);
  });

  it('emits nothing when EMIT_LAYOUT_DOCUMENT=false', async () => {
    process.env.EMIT_LAYOUT_DOCUMENT = 'false';
    await generate(realDocument());

    expect(writtenConfig).not.toHaveProperty('layout');
  });
});
