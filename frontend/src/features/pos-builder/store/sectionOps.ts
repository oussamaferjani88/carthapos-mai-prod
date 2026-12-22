import type { Breakpoint } from '../contract/breakpoints';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import type { Page, Placement, WidgetInstance } from '../contract/layoutDocument';
import type { WidgetDefinition } from '../contract/widgetDefinition';
import { defaultPropsFor } from '../widgets/registry';

import { defaultBoxFor, sizeConstraintsFor } from './insertion';
import { insertCard, type CellPoint, type SectionContext } from './sections';

/** A figure and a summary are bound to real data when they arrive, never to an empty sample. */
function startingProps(type: string, pageId?: string): WidgetInstance['props'] {
  if (type === 'key-value-card') return { source: 'register' };
  if (type !== 'kpi-tile') return {};
  return pageId === 'stock'
    ? { metric: 'totalProducts', icon: 'package' }
    : { metric: 'revenue', icon: 'wallet', isCurrency: true };
}

/** A fresh copy of a block, as both the list and a drop create it. */
export function newInstanceOf(definition: WidgetDefinition, pageId?: string): WidgetInstance {
  return {
    instanceId: crypto.randomUUID(),
    type: definition.type,
    props: { ...defaultPropsFor(definition.type), ...startingProps(definition.type, pageId) },
    ...(definition.requiresModule ? { requiresModule: [...definition.requiresModule] } : {}),
    ...(definition.required === true ? { required: true } : {}),
    ...(definition.singleton === true ? { singleton: true } : {}),
  };
}

/** What the section engine needs to know about a page. */
export function sectionContextFor(
  instances: readonly WidgetInstance[],
  breakpoint: Breakpoint,
): SectionContext {
  const types = new Map(instances.map((instance) => [instance.instanceId, instance.type as string]));
  return { columns: BREAKPOINT_COLUMNS[breakpoint], typeOf: (id) => types.get(id) };
}

/**
 * The page's boxes with a new card added: next to `point` when it was dropped there,
 * otherwise where that kind of card belongs (see `insertCard`).
 */
export function placementsWithNewCard(
  page: Pick<Page, 'instances' | 'placements'>,
  instance: WidgetInstance,
  breakpoint: Breakpoint,
  point: CellPoint | null = null,
): Placement[] {
  const placed = insertCard(
    page.placements[breakpoint],
    { id: instance.instanceId, type: instance.type, ...defaultBoxFor(instance, breakpoint) },
    point,
    sectionContextFor(page.instances, breakpoint),
  );
  const limits = sizeConstraintsFor(instance);
  return placed.map((placement) =>
    placement.instanceId !== instance.instanceId
      ? placement
      : {
          ...placement,
          ...(instance.required === true || instance.locked === true ? { locked: true } : {}),
          ...(limits.minW === undefined
            ? {}
            : {
                minW: Math.min(limits.minW, placement.w),
                minH: Math.min(limits.minH ?? placement.h, placement.h),
                maxW: Math.max(limits.maxW ?? placement.w, placement.w),
                maxH: Math.max(limits.maxH ?? placement.h, placement.h),
              }),
        },
  );
}

const SALES_PAGE = 'sales';
const SALES_ESSENTIALS: ReadonlySet<string> = new Set(['cart', 'product-grid']);

/**
 * The sale screen cannot sell without its products and its ticket (the ticket carries the
 * pay button), so the last one of each stays: it can change side and size, never go.
 */
export function isEssential(page: Pick<Page, 'pageId' | 'instances'>, instance: WidgetInstance): boolean {
  if (instance.required === true) return true;
  return (
    page.pageId === SALES_PAGE &&
    SALES_ESSENTIALS.has(instance.type) &&
    page.instances.filter((other) => other.type === instance.type).length === 1
  );
}
