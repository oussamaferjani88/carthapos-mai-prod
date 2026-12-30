import type { WidgetInstance } from '../../contract/layoutDocument';
import type { WidgetPropSpec } from '../../contract/widgetDefinition';
import type { WidgetType } from '../../contract/widgetTypes';
import { STOCK_PAGE_ID } from '../../templates/posPages';
import type { KpiMetric } from '../../widgets/dashboardLive';
import { ICON_NAMES } from '../../widgets/icons';
import { resolveVariant, variantPropOf } from '../../widgets/variants/catalog';

import { propsForType } from './inspectorModel';

/**
 * WHICH SETTINGS A CARD OFFERS. The registry lists everything a design may hold; this table
 * keeps what a shop owner can use. The rule for every entry: it visibly changes the till, and
 * it needs no explanation. Nothing is erased: a saved value that is not offered still draws.
 */

type Names = readonly string[];
type ByType = Readonly<Partial<Record<WidgetType, Names>>>;

/** The finer ones, behind « Plus de réglages ». */
const FINER: ByType = {
  'header-bar': ['align'],
  'nav-bar': ['maxItems'],
  'search-barcode': ['statusChip', 'statusLabel'],
  cart: ['showTotals', 'showGlyphs', 'showEmptyState', 'showAutoPrint'],
  'payment-pad': ['title', 'showOperators'],
  'kpi-tile': ['tone', 'align'],
  'greeting-header': ['statusLabel'],
  'ranked-list': ['showCurrency'],
  'revenue-panel': ['subtitle', 'showGrid'],
  'recent-transactions': ['subtitle'],
};

/**
 * Never offered: a figure typed by hand is not shown by the till, the currency follows the
 * figure chosen, and a text only a screen reader says changes nothing on screen.
 */
const NOT_OFFERED: ByType = {
  'kpi-tile': ['value', 'isCurrency'],
  'key-value-card': ['variant'],
  'logo-image': ['altText'],
  // The till lists every product; only the editor's sample stops at five.
  'product-cards': ['maxCards'],
};

/** Settings that only mean something with a module of the shop. */
const NEEDS_MODULE: Readonly<Partial<Record<WidgetType, Readonly<Record<string, string>>>>> = {
  'product-grid': { showStock: 'inventory' },
};

/** What a style does not draw (measured by rendering every style with every setting). */
const PAD = ['columns', 'showTotal', 'title', 'quickActions', 'showOperators'];
const TICKET = ['showTotals', 'showGlyphs', 'showEmptyState', 'showAutoPrint'];
const WITHOUT_EFFECT: Readonly<Partial<Record<WidgetType, Readonly<Record<string, Names>>>>> = {
  'product-grid': Object.fromEntries(
    ['buttons', 'cards', 'comptoir', 'dense', 'glow', 'keys', 'letters', 'list', 'menu', 'mosaic', 'photo', 'poster', 'quick', 'results', 'services', 'showcase', 'studio', 'tiles'].map((style) => [
      style,
      // Five styles are made of words only; no style but the first can hide its icons.
      ['showGlyphs', ...(['buttons', 'dense', 'letters', 'menu', 'quick'].includes(style) ? ['photoSize'] : []), ...(style === 'dense' ? ['showStock'] : [])],
    ]),
  ),
  'category-bar': {
    carte: ['showGlyphs', 'maxItems'],
    column: ['showGlyphs', 'maxItems'],
    comptoir: ['showGlyphs', 'maxItems'],
    'chips-icons': ['showGlyphs'],
    blocks: ['maxItems'],
    counts: ['showGlyphs', 'maxItems'],
    stack: ['maxItems'],
    tabs: ['showGlyphs'],
    underline: ['showGlyphs'],
  },
  cart: {
    ...Object.fromEntries(['bag', 'bill', 'check', 'comptoir', 'counter', 'dense', 'ink', 'line', 'minimal', 'order', 'register'].map((style) => [style, TICKET])),
    ticket: ['showTotals', 'showEmptyState', 'showAutoPrint'],
  },
  'payment-pad': { 'compact-tiles': PAD, minimal: PAD, cash: PAD, smart: PAD, 'service-actions': PAD },
  'kpi-tile': {
    bold: ['tone', 'align'],
    minimal: ['icon', 'tint', 'tone'],
    sparkline: ['icon', 'tint', 'tone', 'align'],
    solid: ['tone', 'align'],
    accent: ['tone', 'align'],
  },
  'recent-transactions': { clean: ['showPaymentPills'], cards: ['subtitle'] },
  'search-barcode': { minimal: ['statusChip', 'statusLabel'], pill: ['statusChip', 'statusLabel'] },
};

/** The settings to show for a card, in the registry's order. */
export function offeredProps(
  instance: WidgetInstance,
  part: 'main' | 'more',
  enabledModules: readonly string[],
): readonly (readonly [string, WidgetPropSpec])[] {
  const type = instance.type;
  const finer = FINER[type] ?? [];
  const needs = NEEDS_MODULE[type] ?? {};
  const silent = [
    ...(NOT_OFFERED[type] ?? []),
    ...(WITHOUT_EFFECT[type]?.[resolveVariant(type, instance.props)] ?? []),
    // The register's own state is the only card with a label of its own.
    ...(type === 'key-value-card' && instance.props.source !== 'register' ? ['statusLabel'] : []),
  ];
  return Object.entries(propsForType(type)).filter(
    ([name, spec]) =>
      !silent.includes(name) &&
      (needs[name] === undefined || enabledModules.includes(needs[name]!)) &&
      !(name === variantPropOf(type) && spec.labelKey === 'designVariant') &&
      finer.includes(name) === (part === 'more'),
  );
}

/* ------------------------------------------------------- what a figure shows */

const STOCK_METRICS: readonly KpiMetric[] = ['totalProducts', 'lowStock', 'outOfStock', 'stockValue'];
const TABLE_METRICS: readonly string[] = ['covers', 'tablesOpen'];

const MONEY: readonly string[] = ['revenue', 'averageTicket', 'profit', 'stockValue'];
const METRIC_ICON: Readonly<Record<KpiMetric, string>> = {
  revenue: 'wallet',
  orders: 'receipt',
  averageTicket: 'trending-up',
  profit: 'dollar-sign',
  clients: 'users',
  lowStock: 'alert-triangle',
  totalProducts: 'package',
  outOfStock: 'boxes',
  stockValue: 'wallet',
  covers: 'users',
  tablesOpen: 'grid-2x2',
};

export interface OptionContext {
  readonly pageId: string;
  readonly enabledModules: readonly string[];
}

/**
 * The choices of a list that this card can really show: the figures the page has, the ones of
 * the shop's modules, and « à la main » only while a saved card still uses it.
 */
export function offeredSpec(
  instance: WidgetInstance,
  name: string,
  spec: WidgetPropSpec,
  { pageId, enabledModules }: OptionContext,
): WidgetPropSpec {
  if (spec.control.kind !== 'select') return spec;
  const isMetric = instance.type === 'kpi-tile' && name === 'metric';
  if (!isMetric && !(instance.type === 'key-value-card' && name === 'source')) return spec;
  const current = instance.props[name] ?? spec.defaultValue;
  const options = spec.control.options.filter(({ value }) => {
    if (value === current) return true;
    if (value === '') return false;
    if (!isMetric) return true;
    if (pageId === STOCK_PAGE_ID && !STOCK_METRICS.includes(value as KpiMetric)) return false;
    return !TABLE_METRICS.includes(value) || enabledModules.includes('tables');
  });
  return { ...spec, control: { kind: 'select', options } };
}

/** Choosing a figure brings its own name, icon and currency along. */
export function propsAfter(
  instance: WidgetInstance,
  name: string,
  value: unknown,
): Record<string, unknown> {
  const props: Record<string, unknown> = { ...instance.props, [name]: value };
  if (instance.type !== 'kpi-tile' || name !== 'metric' || typeof value !== 'string' || value === '') return props;
  return {
    ...props,
    value: '',
    label: '',
    isCurrency: MONEY.includes(value),
    icon: METRIC_ICON[value as KpiMetric],
  };
}

/* ------------------------------------------------------------------- icons */

const ICONS_FOR: Readonly<Partial<Record<WidgetType, Names>>> = {
  'kpi-tile': [
    'wallet',
    'euro',
    'receipt',
    'shopping-cart',
    'trending-up',
    'users',
    'package',
    'boxes',
    'alert-triangle',
    'gauge',
    'trophy',
    'clock',
  ],
};

/** The dozen icons that suit a card, and its current one. */
export function iconsFor(type: string, current: string): readonly string[] {
  const suited = ICONS_FOR[type as WidgetType] ?? ICON_NAMES.slice(0, 12);
  return current !== '' && !suited.includes(current) && ICON_NAMES.includes(current) ? [current, ...suited] : suited;
}
