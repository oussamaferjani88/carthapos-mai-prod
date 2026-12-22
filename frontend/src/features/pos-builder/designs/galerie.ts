import type { Design } from './designTypes';
import { EPURE_DASHBOARD_SPECS } from './epure';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Galerie": a shop window. Photo cards (the photos of the Produits page; a soft backdrop
 * with the family's icon until there is one) on a blush page, the ticket on the LEFT, a
 * light icon menu and soft shadows. For what sells with the eyes: pastry, beauty, gifts.
 */
export const GALERIE: Design = {
  id: 'galerie',
  nameKey: 'designs.galerie.name',
  descriptionKey: 'designs.galerie.description',
  tokens: {
    color: {
      primary: '#9D2B5B',
      secondary: '#5B4B52',
      accent: '#B4491F',
      background: '#FAF3F1',
      text: '#2A1F24',
      muted: '#6C5C62',
      cardBackground: '#FFFFFF',
      cardBorder: '#EDE0DD',
    },
    shape: { borderRadius: 'large' },
    motion: { shadows: true, shadowIntensity: 'light' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Segoe UI', fontWeight: 'normal' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'rail', tone: 'light' },
  widgetVariants: {
    'product-grid': 'photo',
    'category-bar': 'chips-icons',
    cart: 'comptoir',
    'kpi-tile': 'minimal',
    'ranked-list': 'clean',
    'recent-transactions': 'clean',
    'search-barcode': 'pill',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [ticket([0, 0, 4, 22]), families([4, 0, 8, 3]), products([4, 3, 8, 19], 4)], dashboard: EPURE_DASHBOARD_SPECS }),
};
