import type { Breakpoint } from '../contract/breakpoints';
import { BREAKPOINT_COLUMNS } from '../contract/breakpoints';
import type { LayoutDocument, PageId, Placement, WidgetInstance } from '../contract/layoutDocument';
import { GUTTER, ROW_HEIGHT } from '../components/canvas/gridMetrics';

/**
 * Layout guardrails. Every rule the builder enforces lives here, as a pure
 * function, so each one is unit-testable without React.
 *
 * The hard constraints come from the Phase 0 accessibility and grid findings:
 *  - the grid is 12 / 8 / 4 columns depending on the breakpoint,
 *  - interactive targets stay at or above 44px so they remain tappable,
 *  - nothing may hang off the right edge of the grid.
 *
 * Where cards go is the section engine's answer (`sections.ts`); these rules are the last
 * check on every write.
 */

/**
 * Minimum interactive target, in grid rows.
 *
 * DERIVED, never a literal: the fewest rows whose block height
 * (`ROW_HEIGHT * rows + GUTTER * (rows - 1)`) reaches the 44px touch-target
 * floor. At 22px rows and an 8px gutter that is 2 rows = 52px. Deriving it from
 * `ROW_HEIGHT` means a future row-height change keeps the floor honest instead of
 * leaving a stale constant behind.
 */
const MIN_TARGET_PX = 44;
export const MIN_TARGET_ROWS = Math.ceil((MIN_TARGET_PX + GUTTER) / (ROW_HEIGHT + GUTTER));

/** A placement whose geometry the builder will not accept. */
export interface PlacementProblem {
  readonly instanceId: string;
  readonly code: PlacementProblemCode;
  readonly message: string;
}

export type PlacementProblemCode =
  | 'out-of-bounds'
  | 'too-small'
  | 'below-min-size'
  | 'above-max-size'
  | 'zero-size'
  | 'not-on-breakpoint'
  | 'not-allowed-on-page'
  | 'duplicate-singleton'
  | 'unresolved-overlap';

export type GuardrailResult =
  | { readonly status: 'ok'; readonly placements: readonly Placement[] }
  | { readonly status: 'error'; readonly problems: readonly PlacementProblem[] };

export interface GuardrailContext {
  readonly breakpoint: Breakpoint;
  /** Every widget on the page, so min/max sizes can be honoured per instance. */
  readonly instances: readonly WidgetInstance[];
  /** Canonical nav ids this page may appear on, for the `allowedPages` rule. */
  readonly allowedPages?: readonly PageId[];
  /** The nav id this page currently targets, when it has one. */
  readonly requiresModule?: PageId;
}

/** A pair of placements occupying the same grid cell. */
export interface Overlap {
  readonly a: string;
  readonly b: string;
}

/** True when two boxes share at least one cell. Edge-touching is not overlap. */
export function boxesOverlap(a: Placement, b: Placement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Every overlapping pair, for diagnostics and tests. */
export function findOverlaps(placements: readonly Placement[]): readonly Overlap[] {
  const overlaps: Overlap[] = [];
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      if (boxesOverlap(placements[i]!, placements[j]!)) {
        overlaps.push({ a: placements[i]!.instanceId, b: placements[j]!.instanceId });
      }
    }
  }
  return overlaps;
}

/**
 * Pushes overlapping boxes downward until nothing overlaps.
 *
 * The REDUCER is AUTHORITATIVE: the canvas proposes a layout on
 * drag/resize STOP, and this is the function that decides the final geometry.
 * We resolve overlap by pushing DOWN rather than rejecting, because a drag that
 * lands on top of another widget should produce a sensible stacked layout
 * instead of a dead-end error the user cannot act on.
 *
 * `locked` placements are immovable: they anchor the push, so a shell widget
 * never moves to accommodate a content widget.
 */
export function resolveOverlaps(
  placements: readonly Placement[],
  columns: number,
): readonly Placement[] {
  const result: Placement[] = [];
  const anchors = placements.filter((placement) => placement.locked === true);
  const movable = placements.filter((placement) => placement.locked !== true);

  // Fixed widgets win: the moving box is the one that yields.
  for (const anchor of anchors) {
    const pushed = pushDown(anchor, [...anchors.filter((a) => a !== anchor), ...result], columns);
    result.push(pushed);
  }

  for (const placement of movable) {
    const pushed = pushDown(placement, [...anchors, ...result], columns);
    result.push(pushed);
  }

  // Preserve the caller's ordering so the array stays comparable and stable.
  return placements.map(
    (original) => result.find((r) => r.instanceId === original.instanceId) ?? original,
  );
}

/** Lowest row at which `placement` clears every box already placed. */
function pushDown(
  placement: Placement,
  occupied: readonly Placement[],
  columns: number,
): Placement {
  const width = Math.min(placement.w, columns);
  const x = Math.min(placement.x, Math.max(0, columns - width));
  let y = Math.max(0, placement.y);

  // Each iteration moves below at least one blocker, so this terminates: y
  // strictly increases and is bounded by the tallest occupied box.
  for (let guard = 0; guard < 10_000; guard += 1) {
    const blocker = occupied.find(
      (other) =>
        other.instanceId !== placement.instanceId &&
        x < other.x + other.w &&
        other.x < x + width &&
        y < other.y + other.h &&
        other.y < y + placement.h,
    );
    if (!blocker) return { ...placement, x, y, w: width };
    y = blocker.y + blocker.h;
  }
  return { ...placement, x, y, w: width };
}

/**
 * `allowedPages`: a page targeting a nav id outside the page's allowed list is
 * rejected outright. This is a licensing rule, not a geometry nicety, so it is
 * not silently repaired.
 */
export function checkAllowedPages(context: GuardrailContext): readonly PlacementProblem[] {
  const { requiresModule, allowedPages } = context;
  if (!requiresModule || !allowedPages || allowedPages.length === 0) return [];
  if (allowedPages.includes(requiresModule)) return [];
  return [
    {
      instanceId: 'page',
      code: 'not-allowed-on-page',
      message: `page targets "${requiresModule}", which is not in allowedPages [${allowedPages.join(', ')}]`,
    },
  ];
}

/**
 * `singleton`: at most one instance of a singleton type per page.
 *
 * Enforced on ADD, not on commit, because rejecting at commit time would leave
 * the offending widget visible with no way to explain itself. `dedupeSingletons`
 * keeps the first and reports the rest.
 */
export function dedupeSingletons(
  instances: readonly WidgetInstance[],
): { readonly kept: readonly WidgetInstance[]; readonly duplicates: readonly string[] } {
  const seenTypes = new Set<string>();
  const kept: WidgetInstance[] = [];
  const duplicates: string[] = [];

  for (const instance of instances) {
    if (instance.singleton !== true) {
      kept.push(instance);
      continue;
    }
    if (seenTypes.has(instance.type)) {
      duplicates.push(instance.instanceId);
      continue;
    }
    seenTypes.add(instance.type);
    kept.push(instance);
  }

  return { kept, duplicates };
}

/** Column count for a breakpoint. */
export function columnsFor(breakpoint: Breakpoint): number {
  return BREAKPOINT_COLUMNS[breakpoint];
}

/**
 * Clamps a placement into the grid without changing its size when possible.
 * A widget wider than the grid is narrowed to the grid, because leaving it
 * hanging off the edge is never what the user meant.
 */
export function clampPlacement(
  placement: Placement,
  breakpoint: Breakpoint,
  minSize?: { readonly minW?: number; readonly minH?: number },
): Placement {
  const columns = columnsFor(breakpoint);

  // Constraints may travel on the placement itself (which is what
  // `enforceGuardrails` reads) or arrive via the caller, so honour both.
  const minW = Math.max(1, placement.minW ?? minSize?.minW ?? 1);
  const minH = Math.max(1, placement.minH ?? minSize?.minH ?? 1);
  const maxW = Math.min(placement.maxW ?? minSize?.minW ?? columns, columns);
  const maxH = Math.max(1, placement.maxH ?? minSize?.minH ?? Number.MAX_SAFE_INTEGER);

  const width = Math.min(Math.max(placement.w, minW), Math.max(minW, maxW));
  const height = Math.min(Math.max(placement.h, minH), Math.max(minH, maxH));

  const x = Math.min(Math.max(0, placement.x), Math.max(0, columns - width));
  const y = Math.max(0, placement.y);

  return { ...placement, x, y, w: width, h: height };
}

/** True when the placement fits inside the breakpoint's column count. */
export function isWithinBounds(placement: Placement, breakpoint: Breakpoint): boolean {
  const columns = columnsFor(breakpoint);
  return (
    placement.x >= 0 &&
    placement.w >= 1 &&
    placement.h >= 1 &&
    placement.x + placement.w <= columns
  );
}

/**
 * Applies every rule and reports the first problem found, or the clamped
 * placements. Returning a result union rather than throwing keeps a bad drag
 * from tearing down the canvas.
 */
export function enforceGuardrails(
  proposed: readonly Placement[],
  context: GuardrailContext,
): GuardrailResult {
  const problems: PlacementProblem[] = [...checkAllowedPages(context)];

  const byInstance = new Map(context.instances.map((instance) => [instance.instanceId, instance]));
  const columns = columnsFor(context.breakpoint);

  const accepted: Placement[] = [];

  for (const placement of proposed) {
    const instance = byInstance.get(placement.instanceId);

    if (!instance) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'not-on-breakpoint',
        message: `${placement.instanceId} is not a widget on this page`,
      });
      continue;
    }

    if (placement.w < 1 || placement.h < 1) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'zero-size',
        message: `${placement.instanceId} must be at least 1x1`,
      });
      continue;
    }

    if (placement.minW !== undefined && placement.w < placement.minW) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'below-min-size',
        message: `${placement.instanceId} cannot be narrower than ${placement.minW} columns`,
      });
      continue;
    }

    if (placement.minH !== undefined && placement.h < placement.minH) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'below-min-size',
        message: `${placement.instanceId} cannot be shorter than ${placement.minH} rows`,
      });
      continue;
    }

    if (placement.maxW !== undefined && placement.w > placement.maxW) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'above-max-size',
        message: `${placement.instanceId} cannot be wider than ${placement.maxW} columns`,
      });
      continue;
    }

    if (placement.maxH !== undefined && placement.h > placement.maxH) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'above-max-size',
        message: `${placement.instanceId} cannot be taller than ${placement.maxH} rows`,
      });
      continue;
    }

    // Clamp rather than reject for geometry: a user dragging past the edge
    // expects the widget to stop at the edge, not to snap back.
    accepted.push(clampPlacement(placement, context.breakpoint));

    if (accepted[accepted.length - 1]!.x + accepted[accepted.length - 1]!.w > columns) {
      problems.push({
        instanceId: placement.instanceId,
        code: 'out-of-bounds',
        message: `${placement.instanceId} must fit within ${columns} columns`,
      });
    }
  }

  if (problems.length > 0) return { status: 'error', problems };

  // Overlap is ADJUSTED, not rejected: push the offending boxes down, then prove
  // the result is clean. A leftover overlap here would mean the push loop failed,
  // so it is reported rather than persisted.
  const resolved = resolveOverlaps(accepted, columns);
  const remaining = findOverlaps(resolved);
  if (remaining.length > 0) {
    return {
      status: 'error',
      problems: [
        {
          instanceId: remaining[0]!.a,
          code: 'unresolved-overlap',
          message: `${remaining[0]!.a} still overlaps ${remaining[0]!.b} after push-down`,
        },
      ],
    };
  }

  return { status: 'ok', placements: resolved };
}

/**
 * A widget may not be dragged smaller than the accessibility floor. Applied on
 * drop, not during the drag, so the user sees the true minimum while resizing
 * rather than a jump at the end.
 */
export function applyMinimumTarget(placement: Placement): Placement {
  if (placement.h >= MIN_TARGET_ROWS) return placement;
  return { ...placement, h: MIN_TARGET_ROWS };
}

/**
 * Widgets whose module is not licensed are suspended, not deleted: the instance
 * and its props stay in the document so re-enabling the module restores the
 * client's layout exactly (risk R9).
 */
export function partitionByAvailability(
  instances: readonly WidgetInstance[],
  isAvailable: (instance: WidgetInstance) => boolean,
): {
  readonly visible: readonly WidgetInstance[];
  readonly suspended: readonly WidgetInstance[];
} {
  const visible: WidgetInstance[] = [];
  const suspended: WidgetInstance[] = [];
  for (const instance of instances) {
    (isAvailable(instance) ? visible : suspended).push(instance);
  }
  return { visible, suspended };
}

/**
 * Marks the instances a module change made unavailable.
 *
 * Returns the ORIGINAL array when nothing changes. That matters for memory: this
 * runs on every `layout/commit`, and an unconditional `.map()` would allocate a
 * fresh array each time, breaking the structural sharing the 100-deep history
 * ring depends on (measured in `history.memory.test.ts`).
 */
export function markSuspended(
  instances: readonly WidgetInstance[],
  suspendedIds: ReadonlySet<string>,
): WidgetInstance[] {
  let changed = false;
  const marked = instances.map((instance) => {
    if (!suspendedIds.has(instance.instanceId)) return instance;
    if (instance.suspended === true) return instance;
    changed = true;
    return { ...instance, suspended: true };
  });
  return changed ? marked : (instances as WidgetInstance[]);
}

/** Placements for one breakpoint, or an empty array when the page has none. */
export function placementsFor(
  page: LayoutDocument['pages'][number],
  breakpoint: Breakpoint,
): readonly Placement[] {
  return page.placements[breakpoint];
}
