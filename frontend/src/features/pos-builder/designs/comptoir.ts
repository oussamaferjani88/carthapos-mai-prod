import type { Design } from './designTypes';
import { EPURE_DASHBOARD_SPECS } from './epure';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Comptoir": the approved till screen (CarthaPOS mockups, « Ventes »). Families as big
 * pills, calm product tiles with the quantity already in the ticket, and the ticket on
 * the right: − / + per line, VAT included, the total in large figures and the two
 * payments side by side (Espèces, Carte). Labelled side menu on the card colour.
 */
export const COMPTOIR: Design = {
  id: 'comptoir',
  nameKey: 'designs.comptoir.name',
  descriptionKey: 'designs.comptoir.description',
  tokens: {
    color: {
      primary: '#0F766E',
      secondary: '#334155',
      accent: '#B45309',
      background: '#F6F5F2',
      text: '#1A1D1F',
      muted: '#5A6267',
      cardBackground: '#FFFFFF',
      cardBorder: '#E3E1DC',
    },
    shape: { borderRadius: 'large' },
    motion: { shadows: false, shadowIntensity: 'none' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Figtree' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'labeled', tone: 'light' },
  widgetVariants: {
    'product-grid': 'comptoir',
    'category-bar': 'comptoir',
    cart: 'comptoir',
    'search-barcode': 'pill',
    'kpi-tile': 'minimal',
    'ranked-list': 'clean',
    'recent-transactions': 'clean',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [families([0, 0, 8, 3]), products([0, 3, 8, 19], 4), ticket([8, 0, 4, 22])], dashboard: EPURE_DASHBOARD_SPECS }),
};
