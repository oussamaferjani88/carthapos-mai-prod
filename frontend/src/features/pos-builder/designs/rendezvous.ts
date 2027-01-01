import { BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { EPURE_DASHBOARD_SPECS } from './epure';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Rendez-vous": families with their counts, services as calm rows, a round button to choose.
 * Violet menu along the bottom. Hair, beauty.
 */
export const RENDEZVOUS: Design = {
  id: 'rendezvous',
  nameKey: 'designs.rendezvous.name',
  descriptionKey: 'designs.rendezvous.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Quicksand' },
    color: {
      primary: '#6A35C9',
      secondary: '#111317',
      accent: '#A3278C',
      background: '#FFFFFF',
      text: '#111317',
      muted: '#5F656E',
      cardBackground: '#FFFFFF',
      cardBorder: '#E1E3E7',
    },
  },
  shell: { sidebar: 'bottom' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'services',
    'category-bar': 'counts',
    cart: 'check',
    'search-barcode': 'pill',
    'kpi-tile': 'accent',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 2, 22]), products([2, 0, 6, 22], 1), ticket([8, 0, 4, 22])],
      dashboard: EPURE_DASHBOARD_SPECS,
    }),
};
