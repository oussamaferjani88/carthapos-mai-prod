import { ANALYTIQUE_DASHBOARD_SPECS } from './analytique';
import { BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Rayon": the scanner sells, the screen checks. The ticket is a wide table with a total read
 * from the other side of the counter; beside it a few touch keys and the change to give.
 * Mini-market, supermarket.
 */
export const RAYON: Design = {
  id: 'rayon',
  nameKey: 'designs.rayon.name',
  descriptionKey: 'designs.rayon.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Archivo' },
    color: {
      primary: '#0B7A4B',
      secondary: '#111317',
      accent: '#92590A',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom', tone: 'light' },
  widgetVariants: {
    'product-cards': 'rows',
    ...BRIGHT_VARIANTS,
    'product-grid': 'quick',
    'category-bar': 'underline',
    cart: 'register',
    'payment-pad': 'cash',
    'search-barcode': 'pill',
    'kpi-tile': 'bold',
  },
  pages: () =>
    modelPages({
      sales: [search([0, 0, 7, 3]), ticket([0, 3, 7, 19], { payCash: false, payCard: true }), families([7, 0, 5, 3]), products([7, 3, 5, 8], 3), { id: 'pad', type: 'payment-pad', x: 7, y: 11, w: 5, h: 11 }],
      dashboard: ANALYTIQUE_DASHBOARD_SPECS,
    }),
};
