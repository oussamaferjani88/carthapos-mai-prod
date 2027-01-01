import { BRIGHT_DASHBOARD_SPECS, BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { modelPages, products, search, ticket } from './pages';

/**
 * "Mosaïque": the families and the dishes on ONE grid, in several sizes, colour next to
 * photo, so nothing else is needed to find a product. White page, one blue button, the menu
 * along the bottom. Restaurant, fast food.
 */
export const MOSAIQUE: Design = {
  id: 'mosaique',
  nameKey: 'designs.mosaique.name',
  descriptionKey: 'designs.mosaique.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Plus Jakarta Sans' },
    color: {
      primary: '#1459E8',
      secondary: '#111317',
      accent: '#C8400C',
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
    'product-grid': 'mosaic',
    cart: 'check',
    'search-barcode': 'pill',
    'kpi-tile': 'solid',
  },
  pages: () =>
    modelPages({
      sales: [search([0, 0, 8, 3]), products([0, 3, 8, 19], 4), ticket([8, 0, 4, 22])],
      dashboard: BRIGHT_DASHBOARD_SPECS,
    }),
};
