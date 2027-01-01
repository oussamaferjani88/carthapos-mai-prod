import type { Spec } from '../templates/posPages';
import type { Design } from './designTypes';
import { families, modelPages, products, search, ticket } from './pages';

/**
 * "Analytique": the most information on one screen, quiet and precise. A wide catalogue
 * of three columns of short lines (family mark, stock, price), a narrow dense ticket, the
 * search on the families' row; and a Dashboard of sparklines and an area chart. Navy on a
 * cool grey, thin lines, a light icon rail. For long catalogues: grocery, pharmacy.
 */

/**
 * Dashboard: a compact greeting, four sparkline KPIs, a wide area chart with the
 * best sellers as bars beside it, then the transactions and the three key-value
 * cards. 22 rows, so it fits the frame like the Sales page.
 */
export const ANALYTIQUE_DASHBOARD_SPECS: readonly Spec[] = [
  { id: 'greeting', type: 'greeting-header', x: 0, y: 0, w: 12, h: 2 },
  {
    id: 'kpi-revenus',
    type: 'kpi-tile',
    x: 0,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, showDelta: true },
  },
  { id: 'kpi-commandes', type: 'kpi-tile', x: 3, y: 2, w: 3, h: 4, props: { label: 'Commandes', metric: 'orders', showDelta: false } },
  {
    id: 'kpi-ticket',
    type: 'kpi-tile',
    x: 6,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, showDelta: false },
  },
  {
    id: 'kpi-profit',
    type: 'kpi-tile',
    x: 9,
    y: 2,
    w: 3,
    h: 4,
    props: { label: 'Profit du jour', metric: 'profit', isCurrency: true, showDelta: false },
  },
  { id: 'revenus', type: 'revenue-panel', x: 0, y: 6, w: 8, h: 8, props: { defaultPeriod: 'today', showGrid: true } },
  { id: 'meilleures-ventes', type: 'ranked-list', x: 8, y: 6, w: 4, h: 8, props: { maxItems: 5, showCurrency: true } },
  { id: 'transactions', type: 'recent-transactions', x: 0, y: 14, w: 6, h: 8, props: { maxRows: 5, showPaymentPills: false } },
  { id: 'sante', type: 'key-value-card', x: 6, y: 14, w: 3, h: 8, props: { variant: 'status-icon', source: 'health' } },
  { id: 'inventaire', type: 'key-value-card', x: 9, y: 14, w: 3, h: 4, props: { variant: 'key-value', source: 'inventory' } },
  { id: 'caisse', type: 'key-value-card', x: 9, y: 18, w: 3, h: 4, props: { variant: 'status', source: 'register' } },
];

export const ANALYTIQUE: Design = {
  id: 'analytique',
  nameKey: 'designs.analytique.name',
  descriptionKey: 'designs.analytique.description',
  tokens: {
    color: {
      primary: '#1F3F6E',
      secondary: '#475569',
      accent: '#1F6F78',
      background: '#EAEFF4',
      text: '#0F1B2A',
      muted: '#54616F',
      cardBackground: '#FFFFFF',
      cardBorder: '#D8E0E8',
    },
    shape: { borderRadius: 'small' },
    motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'normal' },
    shell: { compactMode: false },
    typography: { fontFamily: 'IBM Plex Sans' },
    controls: { buttonSize: 'medium' },
  },
  shell: { sidebar: 'rail', tone: 'light' },
  widgetVariants: {
    'product-cards': 'rows',
    'product-grid': 'dense',
    'category-bar': 'underline',
    cart: 'dense',
    'payment-pad': 'minimal',
    'search-barcode': 'minimal',
    'kpi-tile': 'sparkline',
    'revenue-panel': 'area',
    'ranked-list': 'bars',
    'recent-transactions': 'clean',
    'key-value-card': 'compact',
    'greeting-header': 'compact',
  },
  pages: () =>
    modelPages({
      sales: [families([0, 0, 6, 3]), search([6, 0, 3, 3]), products([0, 3, 9, 19], 3), ticket([9, 0, 3, 22])],
      dashboard: ANALYTIQUE_DASHBOARD_SPECS,
    }),
};
