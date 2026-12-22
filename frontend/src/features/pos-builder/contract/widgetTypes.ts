import { z } from 'zod';

/**
 * The 28 widget types in the v1 builder: the approved widget set plus
 * `users-table` (the Users page, Preview RBAC).
 *
 * A `WidgetType` names a renderer and a `WidgetDefinition` (see
 * `widgetDefinition.ts`); it is never used to look up legacy components.
 */
export const WIDGET_TYPES = [
  'header-bar',
  'nav-bar',
  'product-grid',
  'category-bar',
  'search-barcode',
  'cart',
  'payment-pad',
  'quick-actions',
  'order-queue',
  'table-map',
  'kpi-tile',
  'customer-panel',
  'clock-date',
  'logo-image',
  'text-block',
  'spacer',
  'greeting-header',
  'key-value-card',
  'ranked-list',
  'revenue-panel',
  'recent-transactions',
  'stock-table',
  'entity-table',
  'record-cards',
  'product-cards',
  'pie-chart',
  'menu-cards',
  'users-table',
] as const;

export const widgetTypeSchema = z.enum(WIDGET_TYPES);
export type WidgetType = z.infer<typeof widgetTypeSchema>;

/**
 * Stable identity for a widget instance. Deliberately not the React key and not
 * derived from position, so moving a widget never changes its identity.
 */
export const widgetInstanceIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'must be lowercase kebab-case');

export type WidgetInstanceId = z.infer<typeof widgetInstanceIdSchema>;