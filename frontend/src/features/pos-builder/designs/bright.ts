import type { Spec } from '../templates/posPages';
import type { Design } from './designTypes';

/**
 * What the nine bright models (Mosaïque to Minute) have in common: a plain page, one filled
 * button, no shadows. Each brings its own colours, frame, blocks and till screen.
 */
export const BRIGHT_STYLE = {
  shape: { borderRadius: 'large' },
  motion: { shadows: false, shadowIntensity: 'none', animations: true, animationSpeed: 'fast' },
  shell: { compactMode: false },
  typography: { fontFamily: 'Inter' },
  controls: { buttonSize: 'large' },
} as const satisfies Design['tokens'];

export const BRIGHT_VARIANTS = {
  'ranked-list': 'bars',
  'recent-transactions': 'clean',
  'key-value-card': 'compact',
  'greeting-header': 'compact',
  'revenue-panel': 'area',
} as const satisfies Design['widgetVariants'];

/** Four figures, the day's curve beside the best sellers, then the last tickets: one screen. */
export const BRIGHT_DASHBOARD_SPECS: readonly Spec[] = [
  { id: 'kpi-revenus', type: 'kpi-tile', x: 0, y: 0, w: 3, h: 4, props: { label: 'Revenus du jour', metric: 'revenue', isCurrency: true, icon: 'wallet', tint: 'blue', showDelta: true } },
  { id: 'kpi-commandes', type: 'kpi-tile', x: 3, y: 0, w: 3, h: 4, props: { label: 'Commandes', metric: 'orders', icon: 'receipt', tint: 'purple', showDelta: false } },
  { id: 'kpi-ticket', type: 'kpi-tile', x: 6, y: 0, w: 3, h: 4, props: { label: 'Ticket moyen', metric: 'averageTicket', isCurrency: true, icon: 'trending-up', tint: 'orange', showDelta: false } },
  { id: 'kpi-profit', type: 'kpi-tile', x: 9, y: 0, w: 3, h: 4, props: { label: 'Profit du jour', metric: 'profit', isCurrency: true, icon: 'dollar-sign', tint: 'green', showDelta: false } },
  { id: 'revenus', type: 'revenue-panel', x: 0, y: 4, w: 8, h: 8, props: { defaultPeriod: 'week', showGrid: true } },
  { id: 'meilleures-ventes', type: 'ranked-list', x: 8, y: 4, w: 4, h: 8, props: { maxItems: 4, showCurrency: true } },
  { id: 'transactions', type: 'recent-transactions', x: 0, y: 12, w: 8, h: 10, props: { maxRows: 5, showPaymentPills: true } },
  { id: 'inventaire', type: 'key-value-card', x: 8, y: 12, w: 4, h: 5, props: { variant: 'key-value', source: 'inventory' } },
  { id: 'caisse', type: 'key-value-card', x: 8, y: 17, w: 4, h: 5, props: { variant: 'status', source: 'register' } },
];
