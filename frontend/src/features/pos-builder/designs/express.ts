import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';
import { TUILES_DASHBOARD_SPECS } from './tuiles';

/**
 * "Express": rush hour. The families stand in a column on the left, each in its colour;
 * beside it very large solid keys of the same colour; the direct ticket on the right.
 * One path from left to right: family, product, pay. Red frame, heavy type.
 */
export const EXPRESS: Design = {
  id: 'express',
  nameKey: 'designs.express.name',
  descriptionKey: 'designs.express.description',
  tokens: {
    color: {
      primary: '#C2201D',
      secondary: '#1F2937',
      accent: '#B45309',
      background: '#F1EEE7',
      text: '#17181A',
      muted: '#55595E',
      cardBackground: '#FFFFFF',
      cardBorder: '#DEDAD0',
    },
    shape: { borderRadius: 'medium' },
    motion: { shadows: false, shadowIntensity: 'none' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Inter', fontWeight: '600' },
    controls: { buttonSize: 'xl' },
  },
  shell: { sidebar: 'rail', tone: 'ink', header: 'brand' },
  widgetVariants: {
    'product-grid': 'keys',
    'category-bar': 'column',
    cart: 'comptoir',
    'kpi-tile': 'bold',
    'ranked-list': 'bars',
    'search-barcode': 'pill',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [families([0, 0, 2, 22]), products([2, 0, 6, 22], 3), ticket([8, 0, 4, 22])], dashboard: TUILES_DASHBOARD_SPECS }),
};
