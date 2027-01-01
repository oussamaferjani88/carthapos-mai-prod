import type { Spec } from '../templates/posPages';
import type { Design } from './designTypes';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Epure": black on white, nothing else. Navigation along the top, the catalogue as two
 * columns of plain lines, the ticket without a card, only a vertical rule, and one filled
 * button. No family colours, no shadows, small corners: a boutique, a concept store.
 */

/**
 * Dashboard with room to breathe: four quiet KPIs, the revenue panel across the
 * whole width, then the best sellers and the transactions side by side.
 */
export const EPURE_DASHBOARD_SPECS: readonly Spec[] = [
  {
    id: 'kpi-revenus',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, showDelta: true },
  },
  { id: 'kpi-commandes', type: 'kpi-tile', x: 3, y: 0, w: 3, h: 4, props: { label: 'Commandes', metric: 'orders', showDelta: false } },
  {
    id: 'kpi-ticket',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, showDelta: false },
  },
  { id: 'kpi-clients', type: 'kpi-tile', x: 9, y: 0, w: 3, h: 4, props: { label: 'Clients', metric: 'clients', showDelta: false } },
  { id: 'revenus', type: 'revenue-panel', x: 0, y: 4, w: 12, h: 9, props: { defaultPeriod: 'week', showGrid: false } },
  { id: 'meilleures-ventes', type: 'ranked-list', x: 0, y: 13, w: 5, h: 9, props: { maxItems: 5, showCurrency: true } },
  { id: 'transactions', type: 'recent-transactions', x: 5, y: 13, w: 7, h: 9, props: { maxRows: 5, showPaymentPills: true } },
];

export const EPURE: Design = {
  id: 'epure',
  nameKey: 'designs.epure.name',
  descriptionKey: 'designs.epure.description',
  tokens: {
    color: {
      primary: '#141414',
      secondary: '#4A4A48',
      accent: '#8A6414',
      background: '#FFFFFF',
      text: '#141414',
      muted: '#666663',
      cardBackground: '#FFFFFF',
      cardBorder: '#E3E3E0',
    },
    shape: { borderRadius: 'small' },
    motion: { shadows: false, shadowIntensity: 'none', animations: true, animationSpeed: 'normal' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Instrument Sans', fontWeight: 'normal' },
    controls: { buttonSize: 'medium' },
  },
  shell: { sidebar: 'top', tone: 'light' },
  widgetVariants: {
    'product-cards': 'rows',
    'product-grid': 'list',
    'category-bar': 'underline',
    cart: 'line',
    'payment-pad': 'minimal',
    'kpi-tile': 'minimal',
    'ranked-list': 'clean',
    'search-barcode': 'minimal',
  },
  pages: () => modelPages({ sales: [families([0, 0, 5, 3]), search([5, 0, 3, 3]), products([0, 3, 8, 19], 2), ticket([8, 0, 4, 22])], dashboard: EPURE_DASHBOARD_SPECS }),
};
