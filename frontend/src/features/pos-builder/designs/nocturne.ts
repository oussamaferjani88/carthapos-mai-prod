import { BRIGHT_DASHBOARD_SPECS, BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Nocturne": for a dim room. Blocks of colour for the families, photos as posters, an amber
 * button on black. Café, lounge.
 */
export const NOCTURNE: Design = {
  id: 'nocturne',
  nameKey: 'designs.nocturne.name',
  descriptionKey: 'designs.nocturne.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Outfit' },
    color: {
      primary: '#F6B73C',
      secondary: '#A6ACB5',
      accent: '#5B45C9',
      background: '#0D0E11',
      text: '#F5F6F7',
      muted: '#A6ACB5',
      cardBackground: '#1A1D22',
      cardBorder: '#2D3138',
    },
  },
  shell: { sidebar: 'bottom', tone: 'ink', header: 'ink' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'poster',
    'category-bar': 'blocks',
    cart: 'check',
    'search-barcode': 'pill',
    'kpi-tile': 'accent',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 8, 4]), products([0, 4, 8, 18], 4), ticket([8, 0, 4, 22])],
      dashboard: BRIGHT_DASHBOARD_SPECS,
    }),
};
