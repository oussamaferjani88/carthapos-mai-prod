import { BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { TUILES_DASHBOARD_SPECS } from './tuiles';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Minute": a queue at the counter. Giant photo cards, families as icon keys, − and + on every
 * line, black header. Fast food, takeaway.
 */
export const MINUTE: Design = {
  id: 'minute',
  nameKey: 'designs.minute.name',
  descriptionKey: 'designs.minute.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Lexend' },
    color: {
      primary: '#C8400C',
      secondary: '#111317',
      accent: '#15803D',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom', tone: 'light', header: 'ink' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'cards',
    'category-bar': 'stack',
    cart: 'counter',
    'search-barcode': 'pill',
    'kpi-tile': 'bold',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 2, 22]), products([2, 0, 6, 22], 3), ticket([8, 0, 4, 22])],
      dashboard: TUILES_DASHBOARD_SPECS,
    }),
};
