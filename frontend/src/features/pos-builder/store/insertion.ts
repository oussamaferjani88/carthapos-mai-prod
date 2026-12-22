import type { Breakpoint } from '../contract/breakpoints';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import type { Placement, WidgetInstance } from '../contract/layoutDocument';
import type { WidgetDefinition } from '../contract/widgetDefinition';
import { widgetDefinition } from '../widgets/registry';

/**
 * Where a newly added widget goes.
 *
 * WHY THIS IS A SEPARATE MODULE AND NOT A REDUCER BRANCH. Three callers need
 * the same answer — the palette drop, `Ctrl+D`, and `widget/add` from a
 * template or a script — and all three need it BEFORE the reducer runs, because
 * `widget/add` takes the complete post-insert placement list rather than
 * inventing geometry inside the reducer. Keeping it pure means "find the first
 * free slot" is unit-tested directly instead of only being observable through a
 * dispatch.
 *
 * The scan is top-down, left-to-right, which is where a person's eye lands first,
 * so a dropped widget appears at the top of the page rather than at the bottom of
 * a long scroll.
 */

/** Size constraints stamped onto every placement this module creates. */
export function sizeConstraintsFor(
  instance: WidgetInstance,
): Pick<Placement, 'minW' | 'minH' | 'maxW' | 'maxH'> {
  const definition: WidgetDefinition | undefined = widgetDefinition(instance.type);
  if (!definition) return {};
  return {
    minW: definition.minSize.w,
    minH: definition.minSize.h,
    maxW: definition.maxSize.w,
    maxH: definition.maxSize.h,
  };
}

/**
 * The default box for `instance` on `breakpoint`, narrowed if the breakpoint has
 * fewer columns than the desktop default. `narrowDefaultSize` is used on tablet
 * and mobile so a 12-column default does not have to be squeezed into 4 columns.
 */
export function defaultBoxFor(
  instance: WidgetInstance,
  breakpoint: Breakpoint,
): { w: number; h: number } {
  const definition = widgetDefinition(instance.type);
  const columns = BREAKPOINT_COLUMNS[breakpoint];
  if (!definition) return { w: Math.min(4, columns), h: 6 };

  const preferred =
    breakpoint === 'desktop'
      ? definition.defaultSize
      : (definition.narrowDefaultSize ?? definition.defaultSize);

  const w = Math.min(Math.max(preferred.w, definition.minSize.w), columns, definition.maxSize.w);
  const h = Math.min(
    Math.max(preferred.h, definition.minSize.h),
    definition.maxSize.h,
  );
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

function overlaps(a: Placement, box: { x: number; y: number; w: number; h: number }): boolean {
  return (
    box.x < a.x + a.w && a.x < box.x + box.w && box.y < a.y + a.h && a.y < box.y + box.h
  );
}

/** The lowest bottom edge in the list, which bounds the scan. */
function lowestBottomEdge(placements: readonly Placement[]): number {
  return placements.reduce((max, p) => Math.max(max, p.y + p.h), 0);
}

/**
 * The topmost, then leftmost, box that fits `size` without overlapping anything,
 * or `null` when there is none within the occupied band.
 *
 * Pure, so "first free slot" is unit-tested directly rather than only through a
 * dispatch. The scan stops at the lowest occupied bottom edge: a box placed below
 * that is in empty space by definition, so the only way to find nothing is a
 * widget wider than the grid. Kept separate from {@link insertionFor} because the
 * palette's click-to-add needs to know whether a slot EXISTS (to fall back to the
 * guardrail path) without building a placement.
 */
export function firstFreeSlot(
  placements: readonly Placement[],
  size: { readonly w: number; readonly h: number },
  columns: number,
): { x: number; y: number } | null {
  if (size.w > columns) return null;
  const bottom = lowestBottomEdge(placements);
  for (let y = 0; y <= bottom; y += 1) {
    for (let x = 0; x + size.w <= columns; x += 1) {
      const box = { x, y, w: size.w, h: size.h };
      if (!placements.some((placement) => overlaps(placement, box))) {
        return { x, y };
      }
    }
  }
  return null;
}

/**
 * Returns a NEW placement list with `instance` inserted at the first free slot.
 *
 * `locked` is set for required widgets, because a required shell widget is fixed
 * chrome by definition and the canvas must not offer to drag it.
 */
export function insertionFor(
  placements: readonly Placement[],
  instance: WidgetInstance,
  breakpoint: Breakpoint,
): Placement[] {
  const columns = BREAKPOINT_COLUMNS[breakpoint];
  const { w, h } = defaultBoxFor(instance, breakpoint);
  const locked = instance.required === true || instance.locked === true;

  const slot = firstFreeSlot(placements, { w, h }, columns);
  // No free slot (the widget is wider than the grid): park it directly under the
  // existing content rather than failing the add. The guardrails then report why.
  const fallback = { x: 0, y: lowestBottomEdge(placements) };

  return [
    ...placements,
    {
      instanceId: instance.instanceId,
      x: slot?.x ?? fallback.x,
      y: slot?.y ?? fallback.y,
      w,
      h,
      ...(locked ? { locked: true } : {}),
      ...sizeConstraintsFor(instance),
    },
  ];
}