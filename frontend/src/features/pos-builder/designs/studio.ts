import { ANALYTIQUE_DASHBOARD_SPECS } from './analytique';
import { BRIGHT_STYLE, BRIGHT_VARIANTS } from './bright';
import type { Design } from './designTypes';
import { modelPages, products, search, ticket } from './pages';

/**
 * "Studio": dark, an icon rail, large even photos, and what one does with a ticket as tiles
 * of the same shape under them. Concept store, cosmetics.
 */
export const STUDIO: Design = {
  id: 'studio',
  nameKey: 'designs.studio.name',
  descriptionKey: 'designs.studio.description',
  tokens: {
    ...BRIGHT_STYLE,
    typography: { fontFamily: 'Manrope' },
    color: {
      primary: '#2B66F5',
      secondary: '#A2A9B5',
      accent: '#0E9F8E',
      background: '#101217',
      text: '#F4F6F9',
      muted: '#A2A9B5',
      cardBackground: '#1B1F27',
      cardBorder: '#2B313C',
    },
  },
  shell: { sidebar: 'rail', tone: 'ink', header: 'ink' },
  widgetVariants: {
    ...BRIGHT_VARIANTS,
    'product-grid': 'studio',
    cart: 'bag',
    'payment-pad': 'smart',
    'search-barcode': 'pill',
    'kpi-tile': 'sparkline',
  },
  pages: () =>
    modelPages({
      sales: [search([0, 0, 8, 3]), products([0, 3, 8, 15], 3, { showStock: true }), { id: 'pad', type: 'payment-pad', x: 0, y: 18, w: 8, h: 4 }, ticket([8, 0, 4, 22], { btnDiscount: false, btnHold: false, btnClear: false })],
      dashboard: ANALYTIQUE_DASHBOARD_SPECS,
    }),
};
