import { DOCUMENT_SCHEMA_VERSION } from '../contract/schemaVersion';
import { DEFAULT_BREAKPOINT } from '../contract/breakpoints';
import { type DesignTokens } from '../contract/designTokens';

// Re-exported so tests and the app share one definition of "blank document".
export { createEmptyDocument } from '../contract/emptyDocument';
import type { LayoutDocument } from '../contract/layoutDocument';

/**
 * Test fixtures for the contract suite. `VALID_TOKENS` differs from
 * `DEFAULT_TOKENS` in a few fields so a test can prove the adapter emits the
 * fixture's value rather than the default one.
 */
export const VALID_TOKENS: DesignTokens = {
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
  typography: {
    fontFamily: 'Inter',
    fontSize: '14px',
    fontWeight: 'normal',
  },
  shape: {
    borderRadius: 'medium',
  },
  nav: {
    position: 'left',
    width: '64px',
    height: '48px',
    style: 'modern',
  },
  shell: {
    contentMaxWidth: '1200px',
    // Deliberately not 1, so the adapter test can prove the numeric scale is
    // carried through to `spacingScale`.
    spacingScale: 1.25,
    sidebarCollapsible: true,
    navbarCollapsible: true,
    showBreadcrumbs: true,
    compactMode: false,
  },
  motion: {
    shadows: true,
    shadowIntensity: 'large',
    animations: true,
    animationType: 'slide',
    animationSpeed: 'normal',
    cardAnimations: false,
    cardAnimationType: 'slide',
    cardAnimationSpeed: 'normal',
    glassEffect: false,
    gradientBackgrounds: false,
    largeTextMode: false,
    highContrastMode: false,
    reducedMotion: false,
  },
  controls: {
    buttonSize: 'medium',
  },
  business: {
    name: 'Le Gourmet',
    logo: '',
    favicon: '',
    appTitle: 'Le Gourmet POS',
    welcomeText: 'Bienvenue chez Le Gourmet',
    footerText: 'Powered by Le Gourmet',
    address: '12 rue de la Paix',
    phone: '+33 1 02 03 04 05',
    email: 'contact@legourmet.example',
    website: 'legourmet.example',
    taxId: 'FR123456789',
  },
  locale: {
    currency: 'EUR',
    currencyPosition: 'before',
    taxRate: 20,
    language: 'fr',
    timezone: 'Europe/Paris',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
    sector: 'restaurant',
  },
  receipt: {
    header: 'Merci de votre visite',
    footer: 'A bientot',
    printAuto: false,
  },
  feature: {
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

/** A minimal valid document with one page, one widget, one placement. */
export function validDocument(): LayoutDocument {
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    // Cloned so a test that mutates `doc.tokens` cannot corrupt `VALID_TOKENS`
    // for every test that runs afterwards.
    tokens: structuredClone(VALID_TOKENS),
    pages: [
      {
        pageId: 'page-sales',
        name: 'Ventes',
        requiresModule: 'sales',
        instances: [
          {
            instanceId: 'cart-main',
            type: 'cart',
            props: { showTotals: true },
          },
        ],
        placements: {
          desktop: [
            { instanceId: 'cart-main', x: 8, y: 0, w: 4, h: 8 },
          ],
          tablet: [],
          mobile: [],
        },
      },
    ],
    activePageId: 'page-sales',
    defaultBreakpoint: DEFAULT_BREAKPOINT,
  };
}

/** A structurally complete but schema-invalid document, for negative tests. */
export function invalidDocument(): unknown {
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    tokens: VALID_TOKENS,
    pages: [],
    activePageId: 'page-sales',
  };
}
