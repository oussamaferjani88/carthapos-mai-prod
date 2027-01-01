import { BRIGHT_DASHBOARD_SPECS, BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Initiales": no photo to take. Two large letters on the family's colour, five to a row,
 * over a black menu. Grocery, kiosk, hardware.
 */
export const INITIALES: Design = {
  id: 'initiales',
  nameKey: 'designs.initiales.name',
  descriptionKey: 'designs.initiales.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Space Grotesk' },
    color: {
      primary: '#3538CD',
      secondary: '#111317',
      accent: '#C8400C',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom', tone: 'ink' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'letters',
    'category-bar': 'underline',
    cart: 'check',
    'search-barcode': 'minimal',
    'kpi-tile': 'solid',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 5, 3]), search([5, 0, 3, 3]), products([0, 3, 8, 19], 5), ticket([8, 0, 4, 22])],
      dashboard: BRIGHT_DASHBOARD_SPECS,
    }),
};
