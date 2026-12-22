/**
 * Theme Customizer - Handles theme application and CSS customization
 * Extracted from pos-generator.js for better modularity
 */

const fs = require('fs');
const path = require('path');
const { createLogger } = require('../common/logger');
const { getPublicKey } = require('../../src/services/license/keys');
const { validateLayoutDocument } = require('../config/layout-document-validator');

const logger = createLogger('ThemeCustomizer');

const DEFAULT_TAX_RATE = 19;

/** The client's VAT rate as a number in 0–100; a missing or malformed value → 19. */
function normalizeTaxRate(value) {
  if (value === null || value === undefined || value === '') return DEFAULT_TAX_RATE;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : DEFAULT_TAX_RATE;
}

class ThemeCustomizer {
  constructor(projectPath, license) {
    this.projectPath = projectPath;
    this.license = license;
  }

  /**
   * Apply all theme customizations.
   * Theming/branding is fully runtime-driven (app-config.json -> useAppConfig
   * -> useThemeApplier / POSConfiguration.getStyleVars), so the only
   * generation-time work left is writing that config file.
   */
  async applyCustomization() {
    logger.info('Starting theme customization');

    try {
      await this.updateAppConfig();
      logger.info('Theme customization completed successfully');
    } catch (error) {
      logger.error('Theme customization failed:', error);
      throw error;
    }
  }

  /**
   * Write the licence public key into the generated app's main-process code
   * (src/electron/license/embeddedPublicKey.cjs), the key LicenseVerifier trusts in
   * a packaged build. app-config.json still carries it for dev builds, but that file
   * ships unpacked and editable, so a packaged POS never trusts a key from it.
   */
  writeEmbeddedPublicKey() {
    const keyPath = path.join(this.projectPath, 'src', 'electron', 'license', 'embeddedPublicKey.cjs');
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    fs.writeFileSync(
      keyPath,
      `// Written by the CarthaPOS generator: the licence-signing public key this POS trusts.\nmodule.exports = ${JSON.stringify(getPublicKey())};\n`,
      'utf8'
    );
    logger.info('Licence public key embedded in src/electron/license/embeddedPublicKey.cjs');
  }

  /**
   * Update application configuration
   */
  async updateAppConfig() {
    logger.debug('Updating app configuration');

    // Written pre-build; vite's copyElectronFiles plugin (vite.config.js) copies
    // this into dist/app-config.json as part of the build, so it doesn't need
    // writing here too.
    const publicConfigPath = path.join(this.projectPath, 'public', 'app-config.json');

    if (!fs.existsSync(path.dirname(publicConfigPath))) {
      fs.mkdirSync(path.dirname(publicConfigPath), { recursive: true });
    }

    const { appConfig, databaseFilename } = this.buildAppConfig();

    const configContent = JSON.stringify(appConfig, null, 2);
    fs.writeFileSync(publicConfigPath, configContent);

    logger.debug('App configuration updated');
    logger.info(`🗄️ Database filename configured: ${databaseFilename}`);
    logger.debug('Configuration preview:', JSON.stringify({
      businessName: appConfig.theme.businessName,
      databaseFilename: appConfig.database.filename,
      primaryColor: appConfig.theme.primaryColor,
      modules: appConfig.modules.length
    }, null, 2));
  }

  /**
   * The client's app-config object (design, modules, business info), without writing it.
   * The generator writes it into a per-client build (updateAppConfig); the activation
   * endpoint serves the same object, signed, to a generic installer
   * (src/services/activationService.js), so both paths deliver an identical config.
   * @returns {{ appConfig: Object, databaseFilename: string }}
   */
  buildAppConfig() {
    // `this.license.configuration` is the Prisma row: ~40 known columns plus a
    // `rawConfig` JSON blob holding the FULL builder payload (every key the
    // builder emits, including ones with no column of their own — see
    // `backend/src/repositories/licenseRepository.js`'s `CONFIG_MODEL_FIELDS`
    // allowlist and `BACKEND_DEPENDENCIES.md` (b)/(d)/(e)). Without this merge,
    // `config.welcomeText`, `config.sector`, `config.businessAddress` and dozens
    // of other fields read below were silently undefined in production: the
    // generate route fetches the license with a raw Prisma query
    // (`backend/routes/pos.js`), which never applied the rawConfig-merge the
    // way `posRepository.js` does for a different read path. `rawConfig`
    // spreads FIRST, the typed columns LAST — mirrors `posRepository.js:27-34`
    // — so an allowlisted column always wins when both exist (e.g. the
    // coerced numeric `taxRate` beats whatever string the browser once sent).
    const rawConfig = this.license.configuration?.rawConfig || {};
    const config = { ...rawConfig, ...(this.license.configuration || {}) };

    // ⚡ Generate database filename from business name
    const businessName = config.businessName || this.license.client?.name || 'Mon Commerce';
    const sanitizedBusinessName = businessName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')  // Replace non-alphanumeric with hyphen
      .replace(/-+/g, '-')           // Remove multiple consecutive hyphens
      .replace(/^-|-$/g, '');        // Remove leading/trailing hyphens
    const databaseFilename = `${sanitizedBusinessName}.db`;
    
    // Enhanced app configuration matching useAppConfig expectations
    const normalizeModules = (moduleItems, fallbackModules) => {
      if (Array.isArray(moduleItems) && moduleItems.length > 0) {
        return moduleItems.map((moduleItem) => {
          const moduleData = moduleItem?.module || moduleItem;
          const isEnabled = moduleItem?.isEnabled ?? moduleItem?.enabled ?? moduleData?.isEnabled ?? moduleData?.enabled ?? true;
          return {
            name: moduleData?.name || moduleItem?.name || 'unknown',
            displayName: moduleData?.displayName || moduleItem?.displayName || moduleData?.name || moduleItem?.name || 'Module',
            isEnabled: isEnabled === true,
            description: moduleData?.description || moduleItem?.description || ''
          };
        });
      }

      return fallbackModules;
    };

    const defaultModules = [
      { name: "pos-core", displayName: "Caisse de base", isEnabled: true, description: "Fonctionnalites de base de la caisse" },
      { name: "inventory", displayName: "Gestion des stocks", isEnabled: true, description: "Gestion des produits et stocks" },
      { name: "reports", displayName: "Rapports", isEnabled: true, description: "Rapports de ventes et analyses" }
    ];

    const normalizedModules = normalizeModules(this.license.selectedModules || this.license.modules, defaultModules);
    const licensedModule = (name) => normalizedModules.some((m) => m.name === name && m.isEnabled);

    const appConfig = {
      license: {
        id: this.license.id || null,
        key: this.license.licenseKey || null,
        clientId: this.license.clientId || this.license.client?.id || null,
        client: this.license.client?.name || null
      },
      modules: normalizedModules,
      theme: {
        businessName: businessName,
        sector: config.sector || this.license?.sector || 'retail',
        appTitle: config.appTitle || businessName,
        footerText: config.footerText || `Powered by ${businessName}`,
        welcomeText: config.welcomeText || `Bienvenue chez ${businessName}`,
        logo: config.businessLogo || config.logo || null,
        favicon: config.favicon || null,
        // Every page reads its config via `POSConfiguration.createConfig(electronConfig.theme)`
        // (pos-template/src/lib/POSConfiguration.js), which only ever sees FLAT keys off
        // `theme`. These are ALSO written below into `businessInfo`/`receipt` for the one
        // consumer that reads those sections directly (POSWithAuth.jsx's licence screen),
        // but without this duplication here the Brand panel's address/phone/receipt fields
        // never render anywhere in the generated app.
        businessAddress: config.businessAddress || '',
        businessPhone: config.businessPhone || '',
        businessEmail: config.businessEmail || '',
        businessWebsite: config.businessWebsite || '',
        businessTaxId: config.businessTaxId || '',
        receiptHeader: config.receiptHeader || '',
        receiptFooter: config.receiptFooter || '',
        printReceiptAuto: config.printReceiptAuto || false,
        colors: {
          primary: config.primaryColor || '#3B82F6',
          secondary: config.secondaryColor || '#f8fafc',
          accent: config.accentColor || '#1e40af',
          background: config.backgroundColor || '#FFFFFF',
          text: config.textColor || '#1F2937',
          textMuted: config.textMutedColor || '#6b7280',
          border: config.cardBorderColor || '#e5e7eb',
          cardBackground: config.cardBackgroundColor || '#FFFFFF'
        },
        currency: config.currency || 'TND',
        currencyPosition: config.currencyPosition || 'after',
        // 0 is a real rate (a VAT-exempt shop); only a missing or malformed value takes
        // the Tunisian standard rate, the editor's own default (designTokens.ts).
        taxRate: normalizeTaxRate(config.taxRate),
        language: config.language || 'fr',
        timezone: config.timezone || 'Africa/Tunis',
        dateFormat: config.dateFormat || 'DD/MM/YYYY',
        timeFormat: config.timeFormat || '24h',
        // All POSConfiguration-compatible properties
        primaryColor: config.primaryColor || '#3B82F6',
        secondaryColor: config.secondaryColor || '#f8fafc',
        accentColor: config.accentColor || '#1e40af',
        backgroundColor: config.backgroundColor || '#FFFFFF',
        textColor: config.textColor || '#1F2937',
        textMutedColor: config.textMutedColor || '#6b7280',
        cardBorderColor: config.cardBorderColor || '#e5e7eb',
        cardBackgroundColor: config.cardBackgroundColor || '#FFFFFF',
        // The portal emits `fontFamily` (also a typed column); `customFont` is the
        // legacy spelling and is always 'Inter' after `processConfiguration`'s
        // defaults (utils/config/license-validator.js), so it must lose.
        fontFamily: config.fontFamily || config.customFont || 'Inter',
        fontSize: config.fontSize || '14px',
        fontWeight: config.fontWeight || '400',
        animations: config.animations !== false,
        animationType: config.animationType || 'slide',
        animationSpeed: config.animationSpeed || 'normal',
        shadows: config.shadows !== false,
        shadowIntensity: config.shadowIntensity || 'medium',
        borderRadius: config.borderRadius || 'medium',
        gradientBackgrounds: config.gradientBackgrounds || false,
        glassEffect: config.glassEffect || false,
        highContrastMode: config.highContrastMode || false,
        largeTextMode: config.largeTextMode || false,
        compactMode: config.compactMode || false,
        sidebarCollapsible: config.sidebarCollapsible !== false,
        showBreadcrumbs: config.showBreadcrumbs !== false,
        navbarPosition: config.navbarPosition || 'left',
        navbarWidth: config.navbarWidth || '64px',
        navbarHeight: config.navbarHeight || '48px',
        navbarStyle: config.navbarStyle || 'modern',
        dashboardLayout: config.dashboardLayout || 'grid',
        showQuickStats: config.showQuickStats !== false,
        showRecentOrders: config.showRecentOrders !== false,
        showTopProducts: config.showTopProducts !== false,
        enableTableManagement: config.enableTableManagement !== false,
        enableCustomerDisplay: config.enableCustomerDisplay !== false,
        autoRefreshInterval: config.autoRefreshInterval || 30,
        showProductImages: config.showProductImages !== false,
        enableBarcode: config.enableBarcode !== false,
        enableInventoryTracking: config.enableInventoryTracking !== false,
        enableCash: config.enableCash !== false,
        enableCard: config.enableCard !== false,
        enableMobile: config.enableMobile !== false,
        enableGiftCards: config.enableGiftCards || false,
        enableMultiLocation: config.enableMultiLocation || false,
        enableUserRoles: config.enableUserRoles || false,
        enableAuditLog: config.enableAuditLog || false,
        enableNotifications: config.enableNotifications !== false,
        enableCaching: config.enableCaching !== false,
        lazyLoading: config.lazyLoading !== false,
        keyboardNavigation: config.keyboardNavigation !== false,
        reducedMotion: config.reducedMotion || false,
        spacingScale: config.spacingScale || 1,
        maxWidth: config.maxWidth || '1200px',
        navbarCollapsible: config.navbarCollapsible || false,
        components: {
          cards: {
            borderRadius: config.components?.cards?.borderRadius || 'medium',
            padding: config.components?.cards?.padding || 1,
            shadowStyle: config.components?.cards?.shadowStyle || 'default'
          },
          buttons: {
            style: config.components?.buttons?.style || 'default',
            size: config.components?.buttons?.size || 'medium',
            hoverEffects: config.components?.buttons?.hoverEffects !== false
          },
          grid: {
            columns: config.components?.grid?.columns || 3,
            gap: config.components?.grid?.gap || 4
          },
          forms: {
            inputStyle: config.components?.forms?.inputStyle || 'default',
            inputSize: config.components?.forms?.inputSize || 'medium',
            focusRing: config.components?.forms?.focusRing !== false
          }
        }
      },
      businessInfo: {
        name: businessName,
        address: config.businessAddress || '',
        phone: config.businessPhone || '',
        email: config.businessEmail || '',
        website: config.businessWebsite || '',
        taxId: config.businessTaxId || '',
        logo: config.businessLogo || config.logo || null
      },
      receipt: {
        enabled: true,
        header: config.receiptHeader || businessName,
        footer: config.receiptFooter || 'Merci de votre visite!',
        autoPrint: config.printReceiptAuto || false,
        paperWidth: config.receiptPaperWidth || 80,
        showLogo: config.receiptShowLogo !== false,
        showBusinessInfo: config.receiptShowBusinessInfo !== false,
        showQR: config.receiptShowQR || false,
        qrContent: config.receiptQRContent || 'website',
        copies: config.receiptCopies || 1
      },
      database: {
        type: 'sqlite',
        filename: databaseFilename  // ⚡ Dynamic: uses business name (e.g., "naruto.db", "restaurant-le-gourmet.db")
      },
      security: {
        requireUSBLicense: ['USB', 'HYBRID'].includes((this.license.bindingType || '').toUpperCase()),
        licenseFileName: 'license.key',
        licensePublicKey: getPublicKey(),
        licenseServerUrl: process.env.LICENSE_SERVER_URL || 'http://localhost:3001'
      },
      // Embed the signed license file for MACHINE-bound POS so the installed
      // app can validate and self-activate on first run without a USB carrier.
      // Stored under its own key to avoid clobbering the `license` metadata block.
      ...(this.license.__signedFileContent
        ? { licenseFile: JSON.parse(this.license.__signedFileContent) }
        : {}),
      printer: {
        enabled: true,
        autoprint: config.printReceiptAuto || false,
        paperWidth: config.receiptPaperWidth || 80
      },
      // The default flags follow the licence's modules (MODULES_AUDIT.md item 5): barcode
      // and customers are on only when their module is licensed. The POS gates on the
      // signed modules anyway; these flags are display hints.
      features: config.features || {
        barcode: licensedModule('barcode'),
        multiplePaymentMethods: true,
        discounts: true,
        returns: true,
        inventory: true,
        customers: licensedModule('customer-management'),
        reporting: true,
        multiLocation: false
      }
    };

    const layout = this.buildLayout(config.layoutDocument);
    if (layout) appConfig.layout = layout;

    return { appConfig, databaseFilename };
  }

  /**
   * The pos-builder layout document for app-config.json's `layout` key, or null.
   * An absent or invalid document never fails generation: it is left out (with a
   * warning when invalid) and the POS keeps its built-in pages.
   * EMIT_LAYOUT_DOCUMENT=false turns it off (SHIP_PLAN.md section 5, rollback).
   * @param {*} layoutDocument - `configuration.layoutDocument` (stored in rawConfig)
   * @returns {{schemaVersion: number, document: Object} | null}
   */
  buildLayout(layoutDocument) {
    if (layoutDocument === undefined || layoutDocument === null) return null;
    if (process.env.EMIT_LAYOUT_DOCUMENT === 'false') {
      logger.info('Layout document not emitted (EMIT_LAYOUT_DOCUMENT=false)');
      return null;
    }
    const result = validateLayoutDocument(layoutDocument);
    if (!result.ok) {
      logger.warn(`Layout document left out of app-config.json: ${result.error}`);
      return null;
    }
    logger.info(`Layout document v${result.schemaVersion} written to app-config.json (${result.bytes} bytes)`);
    return { schemaVersion: result.schemaVersion, document: layoutDocument };
  }

  /**
   * Get theme summary for logging
   */
  getThemeSummary() {
    const config = this.license.configuration || {};
    return {
      businessName: config.businessName || this.license.client.name,
      primaryColor: config.primaryColor || '#3B82F6',
      secondaryColor: config.secondaryColor || '#10B981',
      fontFamily: config.fontFamily || config.customFont || 'Inter',
      featuresCount: Object.keys(config.features || {}).length
    };
  }
}

module.exports = ThemeCustomizer;
