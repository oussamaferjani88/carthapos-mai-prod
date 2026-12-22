import type { WidgetDefinition } from '../../contract/widgetDefinition';
import type { ModuleId } from '../../registry/moduleIds';

/**
 * Palette grouping.
 *
 * The categories are a PRESENTATION concern: they decide the order and the
 * headings in the widgets panel, and nothing else. They are deliberately not a
 * field on `WidgetDefinition`, because that type is also what the inspector and
 * `WidgetRenderer` read, and putting a palette heading on it would make a
 * reflow of the panel a change to the widget contract.
 *
 * The six ids match `palette.categories` in the bundles. A widget with no entry
 * here still renders — it lands in the last group rather than disappearing, which
 * is the failure mode worth avoiding: an invisible widget in the palette looks
 * exactly like a widget the editor cannot add.
 */
export const PALETTE_CATEGORIES = [
  'dashboard',
  'structure',
  'sales',
  'operations',
  'insight',
  'content',
] as const;

export type PaletteCategory = (typeof PALETTE_CATEGORIES)[number];

/** Which group each widget type belongs to. Total, so no widget can go missing. */
const CATEGORY_BY_TYPE: Readonly<Record<string, PaletteCategory>> = {
  'greeting-header': 'dashboard',
  'key-value-card': 'dashboard',
  'ranked-list': 'dashboard',
  'revenue-panel': 'dashboard',
  'recent-transactions': 'dashboard',
  'pie-chart': 'dashboard',
  'header-bar': 'structure',
  'nav-bar': 'structure',
  'table-map': 'structure',
  'product-grid': 'sales',
  'category-bar': 'sales',
  'search-barcode': 'sales',
  cart: 'sales',
  'payment-pad': 'sales',
  'order-queue': 'operations',
  'quick-actions': 'operations',
  'customer-panel': 'operations',
  'entity-table': 'operations',
  'users-table': 'operations',
  'record-cards': 'operations',
  'kpi-tile': 'insight',
  'stock-table': 'insight',
  'product-cards': 'insight',
  'clock-date': 'insight',
  'logo-image': 'content',
  'text-block': 'content',
  spacer: 'content',
  'menu-cards': 'content',
};

/** Group for `definition`, falling back to the last category. */
export function paletteCategoryOf(definition: WidgetDefinition): PaletteCategory {
  return CATEGORY_BY_TYPE[definition.type] ?? 'content';
}

/**
 * Why a widget cannot be dragged onto the canvas right now, or `null` when it can.
 *
 * The answer has two independent reasons and they are NOT the same:
 *
 *  - a MODULE gate is temporary. The license will include the module later, so the
 *    entry stays listed and simply cannot be dragged.
 *  - a SINGLETON that is already on the page is permanent for this page. Dragging
 *    a second copy would be refused by the reducer on drop, after the user had
 *    already aimed and released — so the entry says so up front instead.
 *
 * `required` widgets are NOT blocked here: they are shell chrome, and adding one is
 * legal.
 */
export function blockedReason(
  definition: WidgetDefinition,
  context: { readonly enabledModules: readonly string[]; readonly presentTypes: ReadonlySet<string> },
): 'module' | 'singleton' | null {
  const modules = definition.requiresModule ?? [];
  if (
    modules.length > 0 &&
    !modules.every((module: ModuleId) => context.enabledModules.includes(module))
  ) {
    return 'module';
  }
  if (definition.singleton === true && context.presentTypes.has(definition.type)) {
    return 'singleton';
  }
  return null;
}

/**
 * Does this entry match a free-text query?
 *
 * Matching is on the TRANSLATED label and description, not on the widget type or
 * its i18n key. A French operator searching "paiement" has to find the payment pad,
 * and matching on `payment-pad` or on `paymentPad.name` would find nothing.
 *
 * Diacritics are folded, because "carte" should match "cartes" and a French user
 * types accents inconsistently. Matching is case-insensitive for the same reason.
 */
export function matchesQuery(query: string, label: string, description: string): boolean {
  // Trimmed before the empty check, so a stray space in the search box does not hide
  // the entire library — a whitespace-only query means "no filter".
  const needle = fold(query.trim());
  if (needle === '') return true;
  return fold(label).includes(needle) || fold(description).includes(needle);
}

/** Lowercase and strip diacritics, so "ré" and "re" match. */
function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}