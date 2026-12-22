import type { Placement, WidgetInstance } from '../contract/layoutDocument';

/**
 * One rule for "is this widget locked".
 *
 * `WidgetInstance.locked` is the page-level flag the UI writes.
 * `Placement.locked` predates it and is still what `guardrails.resolveOverlaps`
 * and the canvas read, because they only ever see placements.
 *
 * Two fields describing one fact is a divergence waiting to happen, so this module
 * is the only place either is consulted or written:
 *   - `isLocked(instance, placement)` is the single predicate,
 *   - `syncLocks(placements, instances)` is the only way a placement gets its
 *     `locked` flag, and the reducer runs it on every geometry write.
 *
 * After any lock toggle, both agree by construction, which
 * `locking.test.ts` asserts rather than assuming.
 */

/** True when either the instance or its placement says the widget is fixed. */
export function isLocked(
  instance: WidgetInstance | undefined,
  placement: Placement | undefined,
): boolean {
  return instance?.locked === true || placement?.locked === true;
}

/**
 * Required widgets are locked by definition. A required widget is shell chrome
 * with a fixed position, so offering to drag it would let the user break the
 * shell; the lock is derived rather than stored so a document cannot ship a
 * required widget that is draggable.
 */
export function lockForInstance(instance: WidgetInstance): boolean {
  return instance.required === true || instance.locked === true;
}

/**
 * Returns placements whose `locked` flag matches the instances.
 *
 * Unchanged placements are returned by reference so the 100-deep history ring
 * keeps sharing structure (see `history.memory.test.ts`).
 */
export function syncLocks(
  placements: readonly Placement[],
  instances: readonly WidgetInstance[],
): readonly Placement[] {
  const byId = new Map(instances.map((instance) => [instance.instanceId, instance]));
  let changed = false;

  const synced = placements.map((placement) => {
    const instance = byId.get(placement.instanceId);
    const wanted = lockForInstance(
      instance ?? ({ instanceId: placement.instanceId, type: 'spacer', props: {} } as WidgetInstance),
    );

    if (wanted === (placement.locked === true)) return placement;
    changed = true;
    if (wanted) return { ...placement, locked: true };
    const { locked: _dropped, ...rest } = placement;
    return rest;
  });

  return changed ? synced : placements;
}