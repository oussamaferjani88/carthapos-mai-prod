import { z } from 'zod';

import { EMITTED_TOKEN_PATHS } from './legacyMappingSets';

/**
 * Design tokens = the builder's editable surface.
 *
 * SCOPE (revised by decision 2): a token exists only if the generated POS
 * actually reads the flat key it maps to. The token list is derived from
 * `EMITTED_TOKEN_PATHS`, which is itself derived from the single mapping table
 * in `legacyMapping.ts`, so a token can never claim a key the POS ignores.
 *
 * Portal keys with no POS consumer (`headingFontSize`, `cardPadding`,
 * `showNavbarBrand`, `cardStyle`, `buttonStyle`, `modalStyle`, ...) are NOT
 * tokens. The builder cannot honour them, and modelling them would let a user
 * edit a value that silently vanishes on publish. They survive instead because
 * `buildLegacyPayload` MERGES into the existing configuration rather than
 * replacing it - see `legacyAdapter.ts`.
 */

const hexColor = z
  .string()
  .regex(/^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, 'must be a 3 or 6 digit hex color');

/** Reused by the page schema (`Page.background`) and the Style tab. */
export const hexColorSchema = hexColor;

/**
 * Strict hex for style overrides: `#rgb`, `#rrggbb`, and the alpha forms
 * `#rgba` and `#rrggbbaa`. Deliberately NARROWER than CSS — a hex string only,
 * so `url(javascript:…)`, `expression(…)`, `var(--x)`, bare colour names and
 * anything with braces or spaces fails before it can reach a stylesheet.
 */
export const hexColorExtendedSchema = z
  .string()
  .regex(
    /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/,
    'must be #rgb, #rgba, #rrggbb or #rrggbbaa',
  );

const nonEmpty = z.string().min(1);

/**
 * Text that is allowed to be blank. `DEFAULT_CONFIGURATION` ships `logo: ''`,
 * `favicon: ''` and empty business details, and a user can legitimately clear a
 * receipt header, so these must not be `min(1)`.
 */
const optionalText = z.string();

export const navbarPositionSchema = z.enum(['left', 'top', 'right']);

/**
 * All five values the POS accepts. `mapThemeForApplier.js` resolves `large` to
 * 1.5 and `heavy` to 2, so the builder's inspector must offer all five
 * (decision 3) even though the legacy effects editor only rendered four.
 */
export const shadowIntensitySchema = z.enum([
  'none',
  'light',
  'medium',
  'large',
  'heavy',
]);

export const animationTypeSchema = z.enum(['slide', 'fade', 'none']);
export const animationSpeedSchema = z.enum(['slow', 'normal', 'fast']);
export const controlSizeSchema = z.enum(['small', 'medium', 'large', 'xl']);
export const borderRadiusSchema = z.enum([
  'none',
  'small',
  'medium',
  'large',
  'xl',
  'full',
]);

export const designTokensSchema = z.object({
  color: z.object({
    primary: hexColor,
    secondary: hexColor,
    accent: hexColor,
    background: hexColor,
    text: hexColor,
    muted: hexColor,
    cardBackground: hexColor,
    cardBorder: hexColor,
  }),
  typography: z.object({
    fontFamily: nonEmpty,
    fontSize: nonEmpty,
    fontWeight: nonEmpty,
  }),
  shape: z.object({
    borderRadius: borderRadiusSchema,
  }),
  nav: z.object({
    position: navbarPositionSchema,
    width: nonEmpty,
    height: nonEmpty,
    style: nonEmpty,
  }),
  shell: z.object({
    /** Emitted as `maxWidth`; the POS never reads the portal's `contentMaxWidth`. */
    contentMaxWidth: nonEmpty,
    /** Emitted as `spacingScale`; a number because useThemeApplier.js:189 needs one. */
    spacingScale: z.number().positive(),
    sidebarCollapsible: z.boolean(),
    navbarCollapsible: z.boolean(),
    showBreadcrumbs: z.boolean(),
    compactMode: z.boolean(),
  }),
  motion: z.object({
    shadows: z.boolean(),
    shadowIntensity: shadowIntensitySchema,
    animations: z.boolean(),
    animationType: animationTypeSchema,
    animationSpeed: animationSpeedSchema,
    cardAnimations: z.boolean(),
    cardAnimationType: animationTypeSchema,
    cardAnimationSpeed: animationSpeedSchema,
    glassEffect: z.boolean(),
    gradientBackgrounds: z.boolean(),
    largeTextMode: z.boolean(),
    highContrastMode: z.boolean(),
    reducedMotion: z.boolean(),
  }),
  controls: z.object({
    buttonSize: controlSizeSchema,
  }),
  business: z.object({
    name: nonEmpty,
    logo: optionalText,
    favicon: optionalText,
    appTitle: nonEmpty,
    welcomeText: nonEmpty,
    footerText: nonEmpty,
    address: optionalText,
    phone: optionalText,
    email: optionalText,
    website: optionalText,
    taxId: optionalText,
  }),
  locale: z.object({
    currency: z.string().min(1),
    currencyPosition: z.enum(['before', 'after']),
    taxRate: z.number().min(0).max(100),
    language: nonEmpty,
    timezone: nonEmpty,
    dateFormat: nonEmpty,
    timeFormat: nonEmpty,
    sector: nonEmpty,
  }),
  receipt: z.object({
    header: optionalText,
    footer: optionalText,
    printAuto: z.boolean(),
  }),
  feature: z.object({
    showQuickStats: z.boolean(),
    showRecentOrders: z.boolean(),
    showTopProducts: z.boolean(),
    showProductImages: z.boolean(),
    enableTableManagement: z.boolean(),
    enableCustomerDisplay: z.boolean(),
    autoRefreshInterval: z.number().int().min(0),
    enableBarcode: z.boolean(),
    enableInventoryTracking: z.boolean(),
    enableCash: z.boolean(),
    enableCard: z.boolean(),
    enableMobile: z.boolean(),
    enableGiftCards: z.boolean(),
    enableMultiLocation: z.boolean(),
    enableUserRoles: z.boolean(),
    enableAuditLog: z.boolean(),
    enableNotifications: z.boolean(),
    enableCaching: z.boolean(),
    keyboardNavigation: z.boolean(),
    lazyLoading: z.boolean(),
  }),
});

export type DesignTokens = z.infer<typeof designTokensSchema>;

/**
 * Flattens the token schema's shape to dotted paths and asserts it matches
 * `EMITTED_TOKEN_PATHS`. Imported by the test suite so a schema edit that
 * adds/removes a token without a mapping row fails loudly.
 */
export const TOKEN_PATHS: readonly string[] = Object.entries(
  designTokensSchema.shape as Record<string, z.ZodObject<z.ZodRawShape>>,
).flatMap(([group, schema]) =>
  Object.keys(schema.shape as Record<string, unknown>).map((key) => `${group}.${key}`),
);

/** Token paths present in the schema but missing from the mapping table. */
export const UNMAPPED_TOKEN_PATHS: readonly string[] = TOKEN_PATHS.filter(
  (path) => !EMITTED_TOKEN_PATHS.includes(path),
);

/** Mapping rows whose token is missing from the schema. */
export const UNSCHEMAED_TOKEN_PATHS: readonly string[] = EMITTED_TOKEN_PATHS.filter(
  (path) => !TOKEN_PATHS.includes(path),
);

/**
 * Defaults matching `DEFAULT_CONFIGURATION` where it agrees with the POS, and
 * the POS's own fallback where it does not. Every entry is annotated so the
 * disagreement cases stay visible.
 */
export const DEFAULT_TOKENS: DesignTokens = {
  color: {
    primary: '#3B82F6',
    secondary: '#1E40AF',
    accent: '#F59E0B',
    background: '#FFFFFF',
    text: '#1F2937',
    muted: '#6B7280',
    cardBackground: '#FFFFFF',
    cardBorder: '#E5E7EB',
  },
  typography: { fontFamily: 'Inter', fontSize: '14px', fontWeight: 'normal' },
  shape: { borderRadius: 'medium' },
  nav: { position: 'left', width: '64px', height: '48px', style: 'modern' },
  shell: {
    contentMaxWidth: '1200px',
    // DEFAULT_CONFIGURATION has no scale; ThemeCustomizer.js:171 defaults to 1.
    spacingScale: 1,
    sidebarCollapsible: true,
    navbarCollapsible: true,
    showBreadcrumbs: true,
    compactMode: false,
  },
  motion: {
    // ThemeCustomizer.js:133 yields true for every client today.
    shadows: true,
    shadowIntensity: 'medium',
    animations: true,
    animationType: 'slide',
    animationSpeed: 'normal',
    // POSConfiguration.js:73 defaults cardAnimations to false.
    cardAnimations: false,
    cardAnimationType: 'slide',
    cardAnimationSpeed: 'normal',
    glassEffect: false,
    gradientBackgrounds: false,
    largeTextMode: false,
    highContrastMode: false,
    reducedMotion: false,
  },
  controls: { buttonSize: 'medium' },
  business: {
    name: 'Mon Commerce',
    logo: '',
    favicon: '',
    appTitle: 'Mon Commerce',
    welcomeText: 'Bienvenue chez Mon Commerce',
    footerText: 'Powered by Mon Commerce',
    address: '',
    phone: '',
    email: '',
    website: '',
    taxId: '',
  },
  locale: {
    // Tunisian defaults, agreeing with ThemeCustomizer.js and the POS Settings screen.
    currency: 'TND',
    currencyPosition: 'after',
    taxRate: 19,
    language: 'fr',
    timezone: 'Africa/Tunis',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
    // ThemeCustomizer.js:99 falls back to "retail".
    sector: 'retail',
  },
  receipt: {
    header: '',
    footer: '',
    printAuto: false,
  },
  feature: {
    // All from ThemeCustomizer.js:146-169 fallbacks, since the portal has none.
    showQuickStats: true,
    showRecentOrders: true,
    showTopProducts: true,
    showProductImages: true,
    enableTableManagement: true,
    enableCustomerDisplay: true,
    autoRefreshInterval: 30,
    enableBarcode: true,
    enableInventoryTracking: true,
    enableCash: true,
    enableCard: true,
    enableMobile: true,
    enableGiftCards: false,
    enableMultiLocation: false,
    enableUserRoles: false,
    enableAuditLog: false,
    enableNotifications: true,
    enableCaching: true,
    keyboardNavigation: true,
    lazyLoading: true,
  },
};
