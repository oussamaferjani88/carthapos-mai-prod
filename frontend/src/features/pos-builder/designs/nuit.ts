import { ANALYTIQUE_DASHBOARD_SPECS } from './analytique';
import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Nuit": for a dim room (bar, lounge, terrace at night). A near-black page that does not
 * dazzle, cards lit by their family's colour, a darker ticket with the total in copper.
 * The palette itself is dark; any light theme turns the model into its day version.
 */
export const NUIT: Design = {
  id: 'nuit',
  nameKey: 'designs.nuit.name',
  descriptionKey: 'designs.nuit.description',
  tokens: {
    color: {
      primary: '#B4530F',
      secondary: '#A8A29E',
      accent: '#D6A15C',
      background: '#0C0E11',
      text: '#F3F1EC',
      muted: '#A3A8AE',
      cardBackground: '#171A1F',
      cardBorder: '#2B3037',
    },
    shape: { borderRadius: 'large' },
    motion: { shadows: false, shadowIntensity: 'none' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Segoe UI', fontWeight: 'normal' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'rail', tone: 'ink', header: 'ink' },
  widgetVariants: {
    'product-grid': 'glow',
    'category-bar': 'comptoir',
    cart: 'ink',
    'kpi-tile': 'sparkline',
    'revenue-panel': 'area',
    'ranked-list': 'bars',
    'recent-transactions': 'clean',
    'key-value-card': 'compact',
    'search-barcode': 'pill',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [families([0, 0, 8, 3]), products([0, 3, 8, 19], 4), ticket([8, 0, 4, 22])], dashboard: ANALYTIQUE_DASHBOARD_SPECS }),
};
