import { BRIGHT_DASHBOARD_SPECS, BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Officine": the search first, results in rows with what is left in stock, a green header.
 * Pharmacy, spare parts.
 */
export const OFFICINE: Design = {
  id: 'officine',
  nameKey: 'designs.officine.name',
  descriptionKey: 'designs.officine.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Source Sans 3' },
    color: {
      primary: '#0B6E63',
      secondary: '#111317',
      accent: '#92590A',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom', tone: 'light', header: 'brand' },
  widgetVariants: {
    'product-cards': 'rows',
    ...BRIGHT_VARIANTS,
    'product-grid': 'results',
    'category-bar': 'comptoir',
    cart: 'check',
    'search-barcode': 'pill',
    'kpi-tile': 'minimal',
  },
  pages: () =>
    modelPages({
      sales: [search([0, 0, 8, 3]), families([0, 3, 8, 3]), products([0, 6, 8, 16], 1, { showStock: true }), ticket([8, 0, 4, 22])],
      dashboard: BRIGHT_DASHBOARD_SPECS,
    }),
};
