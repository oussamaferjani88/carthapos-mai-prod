import type { WidgetType } from '../../contract/widgetTypes';

/**
 * Widget VARIANTS: different ways of DRAWING the same widget (same data, same
 * demo behaviour, same props), chosen per instance through its `variant` prop.
 *
 * A missing or unknown `variant` is `classic`, so every saved document renders
 * exactly as before. Designs (`designs/`) pick variants by type; the inspector
 * offers them as a select. Only widgets listed here have variants; the others are
 * always drawn the one classic way.
 *
 * The drawing variant lives in the `variant` prop, except on `key-value-card`,
 * whose own `variant` prop is a CONTENT layout (status-icon / key-value / status)
 * that predates this: there it lives in `look` ({@link variantPropOf}), so the two
 * never collide and an old card keeps its layout.
 */

export const CLASSIC_VARIANT = 'classic';

export interface WidgetVariant {
  readonly id: string;
  /** Full i18n key under the builder namespace. */
  readonly nameKey: string;
}

const classic: WidgetVariant = { id: CLASSIC_VARIANT, nameKey: 'variants.classic' };

export const WIDGET_VARIANTS: Readonly<Partial<Record<WidgetType, readonly WidgetVariant[]>>> = {
  'product-grid': [
    classic,
    { id: 'tiles', nameKey: 'variants.tiles' },
    { id: 'buttons', nameKey: 'variants.buttons' },
    { id: 'list', nameKey: 'variants.list' },
    { id: 'menu', nameKey: 'variants.menu' },
    { id: 'photo', nameKey: 'variants.photo' },
    { id: 'dense', nameKey: 'variants.dense' },
    { id: 'glow', nameKey: 'variants.glow' },
    { id: 'keys', nameKey: 'variants.keys' },
    { id: 'comptoir', nameKey: 'variants.comptoir' },
    { id: 'mosaic', nameKey: 'variants.mosaic' },
    { id: 'poster', nameKey: 'variants.poster' },
    { id: 'showcase', nameKey: 'variants.showcase' },
    { id: 'quick', nameKey: 'variants.quick' },
    { id: 'services', nameKey: 'variants.services' },
    { id: 'letters', nameKey: 'variants.letters' },
    { id: 'studio', nameKey: 'variants.studio' },
    { id: 'results', nameKey: 'variants.results' },
    { id: 'cards', nameKey: 'variants.cards' },
  ],
  'category-bar': [
    classic,
    { id: 'chips-icons', nameKey: 'variants.chipsIcons' },
    { id: 'tabs', nameKey: 'variants.tabs' },
    { id: 'underline', nameKey: 'variants.underline' },
    { id: 'column', nameKey: 'variants.column' },
    { id: 'carte', nameKey: 'variants.carte' },
    { id: 'comptoir', nameKey: 'variants.comptoir' },
    { id: 'blocks', nameKey: 'variants.blocks' },
    { id: 'counts', nameKey: 'variants.counts' },
    { id: 'stack', nameKey: 'variants.stack' },
  ],
  cart: [
    classic,
    { id: 'ticket', nameKey: 'variants.ticket' },
    { id: 'order', nameKey: 'variants.order' },
    { id: 'bill', nameKey: 'variants.bill' },
    { id: 'ink', nameKey: 'variants.ink' },
    { id: 'dense', nameKey: 'variants.denseTicket' },
    { id: 'line', nameKey: 'variants.line' },
    { id: 'minimal', nameKey: 'variants.minimal' },
    { id: 'comptoir', nameKey: 'variants.comptoir' },
    { id: 'check', nameKey: 'variants.check' },
    { id: 'bag', nameKey: 'variants.bag' },
    { id: 'register', nameKey: 'variants.register' },
    { id: 'counter', nameKey: 'variants.counter' },
  ],
  'payment-pad': [
    classic,
    { id: 'compact-tiles', nameKey: 'variants.compactTiles' },
    { id: 'service-actions', nameKey: 'variants.serviceActions' },
    { id: 'minimal', nameKey: 'variants.minimal' },
    { id: 'cash', nameKey: 'variants.cash' },
    { id: 'smart', nameKey: 'variants.smart' },
  ],
  'ranked-list': [classic, { id: 'bars', nameKey: 'variants.bars' }, { id: 'clean', nameKey: 'variants.clean' },
    { id: 'podium', nameKey: 'variants.podium' },
  ],
  'revenue-panel': [classic, { id: 'area', nameKey: 'variants.area' }],
  'recent-transactions': [classic, { id: 'clean', nameKey: 'variants.clean' },
    { id: 'cards', nameKey: 'variants.saleCards' },
  ],
  'key-value-card': [classic, { id: 'compact', nameKey: 'variants.compact' },
    { id: 'tiles', nameKey: 'variants.bigFigures' },
  ],
  'search-barcode': [classic, { id: 'pill', nameKey: 'variants.pill' }, { id: 'minimal', nameKey: 'variants.minimal' }],
  'kpi-tile': [
    classic,
    { id: 'bold', nameKey: 'variants.bold' },
    { id: 'minimal', nameKey: 'variants.minimal' },
    { id: 'sparkline', nameKey: 'variants.sparkline' },
    { id: 'solid', nameKey: 'variants.solid' },
    { id: 'accent', nameKey: 'variants.accentEdge' },
  ],
  'greeting-header': [classic, { id: 'compact', nameKey: 'variants.compact' },
    { id: 'banner', nameKey: 'variants.banner' },
  ],
  'text-block': [classic, { id: 'accent', nameKey: 'variants.accentEdge' }, { id: 'filled', nameKey: 'variants.filled' }, { id: 'plain', nameKey: 'variants.line' }],
  'clock-date': [classic, { id: 'filled', nameKey: 'variants.filled' }, { id: 'line', nameKey: 'variants.oneLine' }],
  'logo-image': [classic, { id: 'plain', nameKey: 'variants.line' }, { id: 'round', nameKey: 'variants.round' }],
  'product-cards': [classic, { id: 'rows', nameKey: 'variants.rows' }],
  'stock-table': [classic, { id: 'striped', nameKey: 'variants.striped' }],
};

/** The prop an instance of `type` keeps its drawing variant in. */
export function variantPropOf(type: WidgetType): string {
  return type === 'key-value-card' ? 'look' : 'variant';
}

/** True when `type` declares a variant with this id. */
export function hasVariant(type: WidgetType, variant: string): boolean {
  return (WIDGET_VARIANTS[type] ?? []).some((entry) => entry.id === variant);
}

/**
 * The variant an instance renders with: its own `variant` prop when the type
 * declares it, otherwise classic (missing, unknown, or a type without variants).
 */
export function resolveVariant(type: WidgetType, props: Readonly<Record<string, unknown>>): string {
  if (!WIDGET_VARIANTS[type]) return CLASSIC_VARIANT;
  const value = props[variantPropOf(type)];
  return typeof value === 'string' && hasVariant(type, value) ? value : CLASSIC_VARIANT;
}
