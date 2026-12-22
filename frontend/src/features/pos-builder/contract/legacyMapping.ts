/**
 * The ONE legacy mapping table (decision 2).
 *
 * Each row answers: which flat `configuration` key does the adapter write, and
 * what proves the generated POS reads it? Every row names a real consumer as
 * `file:line` under `pos-template/`. Nothing is emitted on a hunch.
 *
 * HOW THE CONSUMERS WERE FOUND
 * -----------------------------
 * `formData.configuration`
 *   -> `backend/utils/generators/index.js` writes `public/app-config.json`
 *   -> `backend/utils/generators/ThemeCustomizer.js` builds `appConfig.theme`
 *      by reading `config.<key>` off the license configuration
 *   -> Vite copies it into `dist/`.
 *
 * The POS then reads `appConfig.theme` from three live places:
 *   1. `src/lib/mapThemeForApplier.js` - CSS custom properties, applied by
 *      `src/hooks/useThemeApplier.js`.
 *   2. `src/lib/POSConfiguration.js` - `createConfig()` plus class/style
 *      getters. NOT dead code: imported by `src/App.jsx` and ~15 pages, and
 *      `POSNavbar.jsx:93-94` calls `getAnimationTypeClass(theme)` /
 *      `getAnimationSpeedClass(theme)`, `Sales.jsx:154` calls
 *      `getCardClasses(config)`.
 *   3. Components reading `theme.*` directly: Layout, POSHeader, POSNavbar,
 *      POSWithAuth, POSContent, UserSelectScreen, SetupWizard.
 *
 * Derived sets and forbidden keys live in `legacyMappingSets.ts`.
 */

export type MappingTier =
  /** Portal canonical AND the POS reads it. Emit once, same name. */
  | 'agreed'
  /** The POS reads it but `DEFAULT_CONFIGURATION` has no such key. */
  | 'pos-only'
  /** Portal canonical but the POS never mentions it. Never emit. */
  | 'portal-only'
  /** Portal and POS disagree on the name or path. Emit the POS spelling. */
  | 'renamed';

export interface MappingRow {
  /** Builder token path, or `null` when the portal-only key was dropped. */
  readonly token: string | null;
  /** Flat configuration key written into the payload. `null` = never emit. */
  readonly emit: string | null;
  readonly tier: MappingTier;
  /** `<file>:<line>` in `pos-template/` that reads it, or `no consumer`. */
  readonly consumer: string;
  /**
   * Portal configuration keys this row declares are NEVER emitted. Listed
   * explicitly so the never-emit set derives from this table and a key cannot
   * be forgotten; the note explains why.
   */
  readonly neverEmit?: readonly string[];
  /**
   * Nested namespaces the adapter must never write, including keys it does not
   * otherwise model (`sales`, `inventory`, `reports`). Derived into
   * `NEVER_EMITTED_NAMESPACES`.
   */
  readonly forbids?: readonly string[];
  /** Portal vs POS disagreement, stated plainly. */
  readonly note?: string;
  /**
   * True when the portal's stored default and the POS's own fallback disagree,
   * so the first client to use a setting gets the generator's value rather than
   * the portal's. Distinct from `tier: 'renamed'`, which is a NAME mismatch.
   */
  readonly defaultDisagrees?: boolean;
}

/**
 * One row documenting portal-only keys the adapter must never write.
 *
 * `keys` is the authoritative list, so `NEVER_EMITTED_KEYS` is derived rather
 * than maintained twice. `forbids` additionally pins whole namespaces.
 */
const dropped = (
  keys: readonly string[],
  note: string,
  forbids?: readonly string[],
): MappingRow => ({
  token: null,
  emit: null,
  tier: 'portal-only',
  consumer: 'no consumer',
  neverEmit: keys,
  ...(forbids ? { forbids } : {}),
  note,
});

export const LEGACY_CONFIG_MAPPING: readonly MappingRow[] = [
  // color
  { token: 'color.primary', emit: 'primaryColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:17' },
  { token: 'color.secondary', emit: 'secondaryColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:18',
    note: 'Portal default #1E40AF; ThemeCustomizer.js:119 falls back to #f8fafc. Portal wins, so the POS gets a dark "secondary" where it expected off-white.', defaultDisagrees: true },
  { token: 'color.accent', emit: 'accentColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:19',
    note: 'Portal default #F59E0B; ThemeCustomizer.js:120 falls back to #1e40af.', defaultDisagrees: true },
  { token: 'color.background', emit: 'backgroundColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:20' },
  { token: 'color.text', emit: 'textColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:21' },
  { token: 'color.muted', emit: 'textMutedColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:22' },
  { token: 'color.cardBackground', emit: 'cardBackgroundColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:24' },
  { token: 'color.cardBorder', emit: 'cardBorderColor', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:23' },

  // typography
  { token: 'typography.fontFamily', emit: 'fontFamily', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:27' },
  { token: 'typography.fontSize', emit: 'fontSize', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:28' },
  { token: 'typography.fontWeight', emit: 'fontWeight', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:29',
    note: 'Portal default "normal" (keyword); ThemeCustomizer.js:131 falls back to "400" (numeric). POSContent.jsx:20 passes it straight to fontWeight, so the defaults are not interchangeable.', defaultDisagrees: true },
  dropped(['headingFontSize'], '0 occurrences in pos-template.'),

  // shape
  { token: 'shape.borderRadius', emit: 'borderRadius', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:32' },
  dropped(['cardPadding'], '0 occurrences in pos-template.'),

  // nav
  { token: 'nav.position', emit: 'navbarPosition', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:38' },
  { token: 'nav.width', emit: 'navbarWidth', tier: 'agreed', consumer: 'src/components/POSNavbar.jsx:88' },
  { token: 'nav.height', emit: 'navbarHeight', tier: 'agreed', consumer: 'src/components/POSNavbar.jsx:89' },
  { token: 'nav.style', emit: 'navbarStyle', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:32' },
  dropped(['showNavbarBrand'], '0 occurrences. The POS collapses the sidebar via navbarCollapsible instead.'),

  // shell
  { token: 'shell.contentMaxWidth', emit: 'maxWidth', tier: 'renamed', consumer: 'src/components/POSContent.jsx:21',
    note: 'NAME MISMATCH. Portal persists `contentMaxWidth`; POS reads `theme.maxWidth` and falls back to the literal "1200px". ThemeCustomizer.js:173 reads config.maxWidth, which the portal never writes, so every client so far shipped the fallback.' },
  { token: 'shell.spacingScale', emit: 'spacingScale', tier: 'renamed', consumer: 'src/lib/mapThemeForApplier.js:39',
    note: 'NAME + TYPE MISMATCH. Portal persists `spacing` as compact|medium|spacious; POS wants a number and useThemeApplier.js:189 sets --spacing-scale from layout.spacingScale. ThemeCustomizer.js:171 defaults it to 1, so the portal setting is inert today.' },
  dropped(['spacing'], 'The compact|medium|spacious enum is what shell.spacingScale replaces; the POS never reads it.'),
  { token: 'shell.sidebarCollapsible', emit: 'sidebarCollapsible', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:33' },
  { token: 'shell.showBreadcrumbs', emit: 'showBreadcrumbs', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:34' },
  { token: 'shell.compactMode', emit: 'compactMode', tier: 'agreed', consumer: 'src/components/POSContent.jsx:22' },
  { token: 'shell.navbarCollapsible', emit: 'navbarCollapsible', tier: 'agreed', consumer: 'src/components/POSNavbar.jsx:90' },

  // motion
  { token: 'motion.shadows', emit: 'shadows', tier: 'pos-only', consumer: 'src/lib/mapThemeForApplier.js:33',
    note: 'DEFAULT_CONFIGURATION has no `shadows`, so ThemeCustomizer.js:133 computes `config.shadows !== false` = true for every client. The toggle cannot be turned off from the portal today.' },
  { token: 'motion.shadowIntensity', emit: 'shadowIntensity', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:35',
    note: 'All 5 values kept; see SHADOW_INTENSITY_SCALE in legacyMappingSets.ts for the exact numeric mapping.' },
  { token: 'motion.animations', emit: 'animations', tier: 'agreed', consumer: 'src/components/Layout.jsx:45' },
  { token: 'motion.animationType', emit: 'animationType', tier: 'pos-only', consumer: 'src/components/POSNavbar.jsx:93',
    note: 'Consumer confirmed: POSNavbar.jsx:93 -> POSConfiguration.js:288-289 builds `pos-animation-${animationType}`. ThemeCustomizer.js:132 supplies "slide"; the portal cannot change it.' },
  { token: 'motion.animationSpeed', emit: 'animationSpeed', tier: 'pos-only', consumer: 'src/components/POSNavbar.jsx:94',
    note: 'Consumer confirmed: POSNavbar.jsx:94 -> POSConfiguration.js:296. ThemeCustomizer.js:133 supplies "normal".' },
  { token: 'motion.cardAnimations', emit: 'cardAnimations', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:278',
    note: 'Consumer confirmed via Sales.jsx:154 getCardClasses -> getCardAnimationClass. ThemeCustomizer does NOT write it, so it is always undefined and POSConfiguration.js:73 defaults it to false.' },
  { token: 'motion.cardAnimationType', emit: 'cardAnimationType', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:310' },
  { token: 'motion.cardAnimationSpeed', emit: 'cardAnimationSpeed', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:311' },
  { token: 'motion.glassEffect', emit: 'glassEffect', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:170' },
  { token: 'motion.gradientBackgrounds', emit: 'gradientBackgrounds', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:171' },
  { token: 'motion.largeTextMode', emit: 'largeTextMode', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:97' },
  { token: 'motion.highContrastMode', emit: 'highContrastMode', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:96' },
  { token: 'motion.reducedMotion', emit: 'reducedMotion', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:100' },
  dropped(['animationsDuration', 'hoverEffects'], '0 occurrences. The POS reads animationSpeed (flat) and theme.components.buttons.hoverEffects (nested) instead.'),

  // controls / surfaces
  { token: 'controls.buttonSize', emit: null, tier: 'portal-only', consumer: 'no consumer',
    neverEmit: ['buttonSize'],
    note: 'Portal-only in practice: the POS reads size from the NESTED path theme.components.buttons.size (POSConfiguration.js:413), never the flat buttonSize. Emitting it flat would be a key nothing reads, so the never-emit-unread rule applies. components.* is forbidden by the approved scope, so the value cannot be delivered.' },
  dropped(['buttonStyle', 'buttonHoverEffect'], '0 occurrences. The POS reads theme.components.buttons.style / .hoverEffects.'),
  dropped(['cardStyle', 'cardCornerRadius', 'cardShadow', 'tableStyle', 'tableRowHover', 'tableCompactMode', 'modalStyle'], '0 occurrences. ThemeCustomizer.js:177-193 writes them into theme.components.*, where the POS only reads .buttons.hoverEffects (POSConfiguration.js:123).'),
  dropped(['components'], 'components.* is never emitted (approved rule). ONE real sub-consumer exists: POSConfiguration.js:123 reads theme.components?.buttons?.hoverEffects and applies it at :413-415. Because components.* is forbidden, the POS falls back to `!== false` = true, so hover effects stay on. Single behavioural cost of the rule; flagged, not silently overridden.',
    ['components', 'sales', 'inventory', 'reports']),
  dropped(['customCSS', 'customJS'], 'POSConfiguration.js:146-147 copies both out of theme but NOTHING ever applies them. Emitting them would place client-authored code in app-config.json for a consumer that does not exist.',
    ['customCSS', 'customJS']),
  dropped(['autoModeSwitch', 'autoSave', 'brandWatermark', 'splashScreen', 'previewDevice', 'responsiveMode', 'statsCardStyle', 'showQuickActions', 'widgetSizes'], 'Portal-only editor and shell state: 0 occurrences in pos-template. These describe the portal UI, not the POS runtime.'),
  dropped(['requireLogin', 'sessionTimeout', 'showUserInfo', 'allowGuestMode', 'allowRefunds', 'allowDiscounts', 'allowPriceOverride', 'requireManagerApproval'], 'Portal-only auth, session and permission flags. The POS reads none of them; access control is the POS shell’s own concern (POSWithAuth.jsx), driven by app-config security, not theme.'),
  dropped(['highContrast', 'largeText', 'reduceMotion', 'imageOptimization', 'cacheData', 'numberFormat'], 'Portal aliases with no `theme.*` read. The keys the POS does consume are the *Mode spellings mapped above (highContrastMode, largeTextMode, reducedMotion); these six would be dead duplicates.'),

  // business identity
  { token: 'business.name', emit: 'businessName', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:43' },
  { token: 'business.logo', emit: 'logo', tier: 'agreed', consumer: 'src/components/Layout.jsx:29' },
  { token: 'business.favicon', emit: 'favicon', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:8',
    note: 'Weak consumer: stored at :8, but the window icon is a hardcoded path (WindowManager.cjs:34, Kitchen.jsx:861). Harmless to emit.' },
  { token: 'business.appTitle', emit: 'appTitle', tier: 'agreed', consumer: 'src/lib/mapThemeForApplier.js:42' },
  { token: 'business.welcomeText', emit: 'welcomeText', tier: 'pos-only', consumer: 'src/components/POSWithAuth.jsx:200',
    note: 'DEFAULT_CONFIGURATION has no welcomeText, so ThemeCustomizer.js:101 supplies "Bienvenue chez {name}". The login screen always shows that literal.' },
  { token: 'business.footerText', emit: 'footerText', tier: 'agreed', consumer: 'src/components/Layout.jsx:42' },
  { token: 'business.address', emit: 'businessAddress', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:14',
    note: 'FIXED (backend/utils/generators/ThemeCustomizer.js). Was a SECTION MISMATCH: the generator wrote only appConfig.businessInfo.address while the POS reads theme.businessAddress, so the POS got "". ThemeCustomizer.js now also writes theme.businessAddress directly (businessInfo.* stays, for POSWithAuth.jsx\'s licence screen, which reads that section).' },
  { token: 'business.phone', emit: 'businessPhone', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:14',
    note: 'FIXED alongside business.address — ThemeCustomizer.js now also writes theme.businessPhone.' },
  { token: 'business.email', emit: 'businessEmail', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:15',
    note: 'FIXED alongside business.address — ThemeCustomizer.js now also writes theme.businessEmail.' },
  { token: 'business.website', emit: 'businessWebsite', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:16',
    note: 'FIXED alongside business.address — ThemeCustomizer.js now also writes theme.businessWebsite.' },
  { token: 'business.taxId', emit: 'businessTaxId', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:17',
    note: 'FIXED alongside business.address — ThemeCustomizer.js now also writes theme.businessTaxId.' },

  // locale / money
  { token: 'locale.currency', emit: 'currency', tier: 'agreed', consumer: 'src/electron/handlers/ipc-app-handlers.cjs:153',
    note: 'FIXED: portal default is now "TND", as ThemeCustomizer.js:113 and the POS Settings.jsx:48.' },
  { token: 'locale.currencyPosition', emit: 'currencyPosition', tier: 'agreed', consumer: 'src/pages/Customers.jsx:82',
    note: 'FIXED: portal default is now "after", as ThemeCustomizer.js:114.' },
  { token: 'locale.taxRate', emit: 'taxRate', tier: 'agreed', consumer: 'src/pages/QuickService.jsx:127',
    note: 'Portal 19 (Tunisian VAT), POS own fallback 19 (:127); the generator still falls back to 20 when no rate is sent.' },
  { token: 'locale.language', emit: 'language', tier: 'agreed', consumer: 'src/components/Layout.jsx:43' },
  { token: 'locale.timezone', emit: 'timezone', tier: 'agreed', consumer: 'src/components/SetupWizard.jsx:25' },
  { token: 'locale.dateFormat', emit: 'dateFormat', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:83' },
  { token: 'locale.timeFormat', emit: 'timeFormat', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:84' },
  { token: 'locale.sector', emit: 'sector', tier: 'pos-only', consumer: 'src/electron/handlers/ipc-bi-export-handler.cjs:68',
    note: 'DEFAULT_CONFIGURATION has no sector; ThemeCustomizer.js:99 falls back to "retail". Drives the BI export business type.' },

  // receipt
  { token: 'receipt.header', emit: 'receiptHeader', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:59',
    note: 'FIXED (ThemeCustomizer.js). Was a SECTION MISMATCH: the generator wrote only appConfig.receipt.header while the POS reads theme.receiptHeader. Now also written as theme.receiptHeader (appConfig.receipt.* stays for a future receipt-printing consumer, which does not exist yet — see BACKEND_DEPENDENCIES.md).' },
  { token: 'receipt.footer', emit: 'receiptFooter', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:60',
    note: 'FIXED alongside receipt.header — ThemeCustomizer.js now also writes theme.receiptFooter.' },
  { token: 'receipt.printAuto', emit: 'printReceiptAuto', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:61',
    note: 'FIXED alongside receipt.header — ThemeCustomizer.js now also writes theme.printReceiptAuto (appConfig.receipt.autoPrint, the differently-named section copy, stays too).' },
  dropped(['receiptShowLogo', 'receiptShowQRCode', 'receiptPaperWidth', 'receiptQRContent', 'receiptCopies', 'receiptShowBusinessInfo'], '0 occurrences as theme.* keys; the generator writes them under receipt.* (ThemeCustomizer.js:209-215). receiptShowQRCode vs receipt.showQR is a second name mismatch.'),

  // POS-only feature toggles
  { token: 'feature.showQuickStats', emit: 'showQuickStats', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:38' },
  { token: 'feature.showRecentOrders', emit: 'showRecentOrders', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:39' },
  { token: 'feature.showTopProducts', emit: 'showTopProducts', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:40' },
  { token: 'feature.enableTableManagement', emit: 'enableTableManagement', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:43' },
  { token: 'feature.enableCustomerDisplay', emit: 'enableCustomerDisplay', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:44' },
  { token: 'feature.autoRefreshInterval', emit: 'autoRefreshInterval', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:45' },
  { token: 'feature.showProductImages', emit: 'showProductImages', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:48',
    note: 'PATH MISMATCH. Portal nests it as sales.showProductImages; the POS reads it flat.' },
  { token: 'feature.enableBarcode', emit: 'enableBarcode', tier: 'renamed', consumer: 'src/lib/POSConfiguration.js:49',
    note: 'PATH MISMATCH. Portal calls it sales.barcodeScanner.' },
  { token: 'feature.enableInventoryTracking', emit: 'enableInventoryTracking', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:50' },
  { token: 'feature.enableCash', emit: 'enableCash', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:53' },
  { token: 'feature.enableCard', emit: 'enableCard', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:54' },
  { token: 'feature.enableMobile', emit: 'enableMobile', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:55' },
  { token: 'feature.enableGiftCards', emit: 'enableGiftCards', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:56' },
  { token: 'feature.enableMultiLocation', emit: 'enableMultiLocation', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:91' },
  { token: 'feature.enableUserRoles', emit: 'enableUserRoles', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:92' },
  { token: 'feature.enableAuditLog', emit: 'enableAuditLog', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:93' },
  { token: 'feature.enableNotifications', emit: 'enableNotifications', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:143' },
  { token: 'feature.enableCaching', emit: 'enableCaching', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:103' },
  { token: 'feature.keyboardNavigation', emit: 'keyboardNavigation', tier: 'pos-only', consumer: 'src/lib/POSConfiguration.js:99' },
  { token: 'feature.lazyLoading', emit: 'lazyLoading', tier: 'agreed', consumer: 'src/lib/POSConfiguration.js:105' },
] as const;
