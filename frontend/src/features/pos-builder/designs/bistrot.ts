import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';
import { SERVICE_DASHBOARD_SPECS } from './service';

/**
 * "Bistrot": a printed menu. The products are the carte itself (families as titles, name,
 * dotted leader, price) in two columns on cream paper, the ticket is the paper bill with
 * its torn edge, and the menu bar and header are one burgundy band. Serif throughout.
 */
export const BISTROT: Design = {
  id: 'bistrot',
  nameKey: 'designs.bistrot.name',
  descriptionKey: 'designs.bistrot.description',
  tokens: {
    color: {
      primary: '#7B1E2B',
      secondary: '#3A2E26',
      accent: '#A16207',
      background: '#EFE6D8',
      text: '#2B211B',
      muted: '#65564A',
      cardBackground: '#FFFBF3',
      cardBorder: '#DCCDB8',
    },
    shape: { borderRadius: 'small' },
    motion: { shadows: false, shadowIntensity: 'none' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Georgia', fontWeight: 'normal' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'top', header: 'brand' },
  widgetVariants: {
    'product-grid': 'menu',
    'category-bar': 'carte',
    cart: 'bill',
    'kpi-tile': 'minimal',
    'ranked-list': 'clean',
    'recent-transactions': 'clean',
    'search-barcode': 'minimal',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [families([0, 0, 8, 3]), products([0, 3, 8, 19], 2), ticket([8, 0, 4, 22])], dashboard: SERVICE_DASHBOARD_SPECS }),
};
