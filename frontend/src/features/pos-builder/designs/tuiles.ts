import type { Spec } from '../templates/posPages';
import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Tuiles": touch-first and cheerful. A labelled violet menu, the families as icon chips
 * across the whole page, every product tile entirely in its family's pastel with a round
 * icon or photo, a side ticket with one large charge button, bold KPI figures.
 */

/**
 * Dashboard: four bold KPI tiles first, the revenue panel and the best sellers
 * side by side, then the transactions and the three key-value cards.
 */
export const TUILES_DASHBOARD_SPECS: readonly Spec[] = [
  { id: 'greeting', type: 'greeting-header', x: 0, y: 0, w: 12, h: 2 },
  {
    id: 'kpi-revenus',
    type: 'kpi-tile',
    x: 0,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, icon: 'euro', tint: 'green', showDelta: true },
  },
  {
    id: 'kpi-commandes',
    type: 'kpi-tile',
    x: 3,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Commandes', metric: 'orders', icon: 'shopping-cart', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-ticket',
    type: 'kpi-tile',
    x: 6,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, icon: 'dollar-sign', tint: 'purple', showDelta: false },
  },
  {
    id: 'kpi-profit',
    type: 'kpi-tile',
    x: 9,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Profit du jour', metric: 'profit', isCurrency: true, icon: 'trending-up', tint: 'teal', showDelta: false },
  },
  { id: 'revenus', type: 'revenue-panel', x: 0, y: 6, w: 7, h: 9, props: { defaultPeriod: 'week', showGrid: true } },
  { id: 'meilleures-ventes', type: 'ranked-list', x: 7, y: 6, w: 5, h: 9, props: { maxItems: 5, showCurrency: true } },
  { id: 'transactions', type: 'recent-transactions', x: 0, y: 15, w: 6, h: 10, props: { maxRows: 5, showPaymentPills: true } },
  { id: 'sante', type: 'key-value-card', x: 6, y: 15, w: 3, h: 10, props: { variant: 'status-icon', source: 'health' } },
  { id: 'inventaire', type: 'key-value-card', x: 9, y: 15, w: 3, h: 5, props: { variant: 'key-value', source: 'inventory' } },
  { id: 'caisse', type: 'key-value-card', x: 9, y: 20, w: 3, h: 5, props: { variant: 'status', source: 'register' } },
];

export const TUILES: Design = {
  id: 'tuiles',
  nameKey: 'designs.tuiles.name',
  descriptionKey: 'designs.tuiles.description',
  tokens: {
    color: {
      primary: '#5B2FB8',
      secondary: '#0F766E',
      accent: '#EA580C',
      background: '#F3F0FA',
      text: '#1E1830',
      muted: '#5A5468',
      cardBackground: '#FFFFFF',
      cardBorder: '#E4DEF2',
    },
    shape: { borderRadius: 'xl' },
    motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'fast' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Fredoka' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'labeled' },
  widgetVariants: {
    'product-grid': 'tiles',
    'category-bar': 'chips-icons',
    cart: 'ticket',
    'payment-pad': 'compact-tiles',
    'search-barcode': 'pill',
    'kpi-tile': 'bold',
    'greeting-header': 'compact',
  },
  pages: () => modelPages({ sales: [families([0, 0, 12, 3]), products([0, 3, 8, 19], 4), ticket([8, 3, 4, 19], { showGlyphs: true, showEmptyState: false })], dashboard: TUILES_DASHBOARD_SPECS }),
};
