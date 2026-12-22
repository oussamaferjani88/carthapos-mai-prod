/**
 * Unit Tests for ThemeCustomizer
 *
 * Covers the `rawConfig` merge fix: `this.license.configuration` is the Prisma
 * row (a handful of allowlisted columns, see `CONFIG_MODEL_FIELDS` in
 * `backend/src/repositories/licenseRepository.js`) plus a `rawConfig` JSON blob
 * holding the FULL builder payload. The production generate route
 * (`backend/routes/pos.js`) fetches the license with a raw Prisma query, so
 * any field the builder emits that has no column of its own (business
 * address/phone/email/website/taxId, receipt header/footer/auto-print,
 * `welcomeText`, `sector`, ...) must come from `rawConfig`, or it silently
 * renders as empty in the generated POS. See `BACKEND_DEPENDENCIES.md` (b)/(e).
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

jest.mock('../../backend/src/services/license/keys', () => ({
  getPublicKey: () => 'test-public-key',
  getPrivateKey: () => 'test-private-key'
}));

const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');
const { processConfiguration } = require('../../backend/utils/config/license-validator');

describe('ThemeCustomizer', () => {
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
  });

  function licenseWith(configuration) {
    return {
      id: 'lic-1',
      licenseKey: 'KEY-1',
      clientId: 'client-1',
      client: { id: 'client-1', name: 'Test Client' },
      bindingType: 'MACHINE',
      configuration
    };
  }

  it('the default barcode / customers feature flags follow the licence modules (MODULES_AUDIT item 5)', async () => {
    const without = { ...licenseWith({ businessName: 'Sans' }), modules: [{ module: { name: 'pos-core' }, isEnabled: true }, { module: { name: 'kitchen' }, isEnabled: true }] };
    await new ThemeCustomizer('/tmp/project', without).applyCustomization();
    expect(writtenConfig.features.barcode).toBe(false);
    expect(writtenConfig.features.customers).toBe(false);
    expect(writtenConfig.modules.map((m) => m.name)).toEqual(['pos-core', 'kitchen']);

    const withBoth = { ...licenseWith({ businessName: 'Avec' }), modules: [{ module: { name: 'barcode' }, isEnabled: true }, { module: { name: 'customer-management' }, isEnabled: true }] };
    await new ThemeCustomizer('/tmp/project', withBoth).applyCustomization();
    expect(writtenConfig.features.barcode).toBe(true);
    expect(writtenConfig.features.customers).toBe(true);

    const switchedOff = { ...licenseWith({ businessName: 'Off' }), modules: [{ module: { name: 'barcode' }, isEnabled: false }] };
    await new ThemeCustomizer('/tmp/project', switchedOff).applyCustomization();
    expect(writtenConfig.features.barcode).toBe(false);
  });

  it('reads fields that have no DB column from rawConfig (the raw Prisma-fetch path)', async () => {
    // Mirrors what `backend/routes/pos.js` actually hands ThemeCustomizer: a
    // Prisma row with only the allowlisted columns, plus the full builder
    // payload tucked inside `rawConfig`.
    const license = licenseWith({
      businessName: 'Le Gourmet',
      primaryColor: '#3B82F6',
      rawConfig: {
        businessName: 'Le Gourmet',
        welcomeText: 'Bienvenue chez nous !',
        sector: 'restaurant',
        businessAddress: '12 Rue de Paris',
        businessPhone: '+33 1 23 45 67 89',
        businessEmail: 'contact@legourmet.test',
        businessWebsite: 'https://legourmet.test',
        businessTaxId: 'FR123456789',
        receiptHeader: 'Merci de votre visite',
        receiptFooter: 'A bientot !',
        printReceiptAuto: true
      }
    });

    const customizer = new ThemeCustomizer('/tmp/project', license);
    await customizer.applyCustomization();

    expect(writtenConfig.theme.welcomeText).toBe('Bienvenue chez nous !');
    expect(writtenConfig.theme.sector).toBe('restaurant');
    expect(writtenConfig.theme.businessAddress).toBe('12 Rue de Paris');
    expect(writtenConfig.theme.businessPhone).toBe('+33 1 23 45 67 89');
    expect(writtenConfig.theme.businessEmail).toBe('contact@legourmet.test');
    expect(writtenConfig.theme.businessWebsite).toBe('https://legourmet.test');
    expect(writtenConfig.theme.businessTaxId).toBe('FR123456789');
    expect(writtenConfig.theme.receiptHeader).toBe('Merci de votre visite');
    expect(writtenConfig.theme.receiptFooter).toBe('A bientot !');
    expect(writtenConfig.theme.printReceiptAuto).toBe(true);
  });

  it('still writes business/receipt fields into businessInfo/receipt for POSWithAuth.jsx', async () => {
    const license = licenseWith({
      businessName: 'Le Gourmet',
      rawConfig: {
        businessAddress: '12 Rue de Paris',
        businessPhone: '+33 1 23 45 67 89',
        receiptHeader: 'Merci de votre visite'
      }
    });

    const customizer = new ThemeCustomizer('/tmp/project', license);
    await customizer.applyCustomization();

    expect(writtenConfig.businessInfo.address).toBe('12 Rue de Paris');
    expect(writtenConfig.businessInfo.phone).toBe('+33 1 23 45 67 89');
    expect(writtenConfig.receipt.header).toBe('Merci de votre visite');
  });

  it('prefers the allowlisted column over a stale rawConfig value when both exist', async () => {
    // The column is the one `licenseRepository.sanitizeConfiguration` actually
    // coerced/validated; `rawConfig` is just the original payload and can be
    // out of date relative to it.
    const license = licenseWith({
      businessName: 'Le Gourmet',
      taxRate: 20,
      rawConfig: {
        businessName: 'Le Gourmet',
        taxRate: 999
      }
    });

    const customizer = new ThemeCustomizer('/tmp/project', license);
    await customizer.applyCustomization();

    expect(writtenConfig.theme.taxRate).toBe(20);
  });

  it('falls back to defaults when there is no rawConfig at all', async () => {
    const license = licenseWith({ businessName: 'Minimal Co' });

    const customizer = new ThemeCustomizer('/tmp/project', license);
    await customizer.applyCustomization();

    expect(writtenConfig.theme.businessName).toBe('Minimal Co');
    expect(writtenConfig.theme.businessAddress).toBe('');
    expect(writtenConfig.theme.printReceiptAuto).toBe(false);
  });

  it("uses the portal's fontFamily over the legacy customFont default", async () => {
    // `processConfiguration` (utils/config/license-validator.js) always adds
    // customFont: 'Inter', so the portal's fontFamily must win over it.
    const configuration = processConfiguration({ businessName: 'Le Gourmet', fontFamily: 'Poppins' });
    expect(configuration.customFont).toBe('Inter');

    await new ThemeCustomizer('/tmp/project', licenseWith(configuration)).applyCustomization();

    expect(writtenConfig.theme.fontFamily).toBe('Poppins');
  });

  it('still honours a legacy customFont when there is no fontFamily', async () => {
    await new ThemeCustomizer('/tmp/project', licenseWith({ businessName: 'Old', customFont: 'Roboto' })).applyCustomization();

    expect(writtenConfig.theme.fontFamily).toBe('Roboto');
  });

  it("writes the portal's `logo` for the pages (theme.logo and businessInfo.logo)", async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgo=';
    await new ThemeCustomizer('/tmp/project', licenseWith({ businessName: 'Le Gourmet', logo })).applyCustomization();

    expect(writtenConfig.theme.logo).toBe(logo);
    expect(writtenConfig.businessInfo.logo).toBe(logo);
  });

  it.each(['xl', 'full'])('passes the %s border radius through to theme.borderRadius', async (borderRadius) => {
    await new ThemeCustomizer('/tmp/project', licenseWith({ businessName: 'Le Gourmet', borderRadius })).applyCustomization();

    expect(writtenConfig.theme.borderRadius).toBe(borderRadius);
  });
});
