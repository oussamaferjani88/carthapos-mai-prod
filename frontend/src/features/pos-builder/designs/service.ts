import type { Spec } from '../templates/posPages';
import type { Design } from './designTypes';
import { families, modelPages, products, ticket } from './pages';

/**
 * "Service": the restaurant floor, bold and fast. Charcoal frame, charcoal menu buttons
 * with an edge in their family's colour, the table's order on the left grouped by course
 * with "send to kitchen", "split" and the payments, the waiter's action tiles under it.
 */

/**
 * Dashboard, service-oriented: revenue, covers, average ticket and open tables in
 * bold, the revenue panel and the best sellers as bars, the transactions below.
 * 22 rows, so it fits the frame like the Sales page.
 */
export const SERVICE_DASHBOARD_SPECS: readonly Spec[] = [
  {
    id: 'kpi-revenus',
    type: 'kpi-tile',
    x: 0,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, icon: 'euro', tint: 'green', showDelta: true },
  },
  {
    id: 'kpi-couverts',
    type: 'kpi-tile',
    x: 3,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Couverts', metric: 'covers', icon: 'users', tint: 'blue', showDelta: false },
  },
  {
    id: 'kpi-ticket',
    type: 'kpi-tile',
    x: 6,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, icon: 'receipt', tint: 'purple', showDelta: false },
  },
  {
    id: 'kpi-tables',
    type: 'kpi-tile',
    x: 9,
    y: 0,
    w: 3,
    h: 4,
    props: { label: 'Tables ouvertes', metric: 'tablesOpen', icon: 'table', tint: 'red', showDelta: false },
  },
  { id: 'revenus', type: 'revenue-panel', x: 0, y: 4, w: 8, h: 10, props: { defaultPeriod: 'today', showGrid: true } },
  { id: 'meilleures-ventes', type: 'ranked-list', x: 8, y: 4, w: 4, h: 10, props: { maxItems: 5, showCurrency: true } },
  { id: 'transactions', type: 'recent-transactions', x: 0, y: 14, w: 12, h: 8, props: { maxRows: 5, showPaymentPills: true } },
];

export const SERVICE: Design = {
  id: 'service',
  nameKey: 'designs.service.name',
  descriptionKey: 'designs.service.description',
  tokens: {
    color: {
      primary: '#1C1917',
      secondary: '#15803D',
      accent: '#C2410C',
      background: '#E7E5E4',
      text: '#0C0A09',
      muted: '#44403C',
      cardBackground: '#FFFFFF',
      cardBorder: '#D6D3D1',
    },
    shape: { borderRadius: 'medium' },
    motion: { shadows: false, animations: true, animationSpeed: 'fast' },
    shell: { compactMode: false },
    typography: { fontFamily: 'Work Sans' },
    controls: { buttonSize: 'large' },
  },
  shell: { sidebar: 'rail', tone: 'ink', header: 'ink' },
  widgetVariants: {
    'product-grid': 'buttons',
    'category-bar': 'tabs',
    cart: 'order',
    'payment-pad': 'service-actions',
    'kpi-tile': 'bold',
    'ranked-list': 'bars',
    'search-barcode': 'pill',
  },
  pages: () =>
    modelPages({
      sales: [
        ticket([0, 0, 4, 14], { showEmptyState: false }),
        { id: 'actions', type: 'payment-pad', x: 0, y: 14, w: 4, h: 8, props: { showTotal: false } },
        families([4, 0, 8, 3], { showGlyphs: false }),
        products([4, 3, 8, 19], 4, { showGlyphs: false }),
      ],
      dashboard: SERVICE_DASHBOARD_SPECS,
    }),
};
