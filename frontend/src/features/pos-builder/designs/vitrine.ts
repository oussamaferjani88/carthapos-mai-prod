import { BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { EPURE_DASHBOARD_SPECS } from './epure';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Vitrine": the clothes do the talking. Large photos without boxes, name and price under
 * them, a ticket with the photos, black buttons. Boutique.
 */
export const VITRINE: Design = {
  id: 'vitrine',
  nameKey: 'designs.vitrine.name',
  descriptionKey: 'designs.vitrine.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Jost' },
    color: {
      primary: '#111317',
      secondary: '#5F656E',
      accent: '#B4203A',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom', tone: 'light' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'showcase',
    'category-bar': 'underline',
    cart: 'bag',
    'search-barcode': 'minimal',
    'kpi-tile': 'minimal',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 5, 3]), search([5, 0, 3, 3]), products([0, 3, 8, 19], 4, { showStock: true }), ticket([8, 0, 4, 22])],
      dashboard: EPURE_DASHBOARD_SPECS,
    }),
};
