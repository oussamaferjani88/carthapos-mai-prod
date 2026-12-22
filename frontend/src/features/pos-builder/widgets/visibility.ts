import type { VisibilityRule, WidgetInstance } from '../contract/layoutDocument';
import type { RoleId, OrderTypeId } from '../registry/contextValues';

/**
 * The PREVIEW-AS CONTEXT the operator pins from the top bar (UI state only, never
 * persisted). Every member is optional: absent means "not pinned", which the
 * evaluator treats as rules of that kind FAILING — the conservative direction
 * for preview and the generated POS alike.
 */
export interface PreviewContext {
  readonly role?: RoleId;
  readonly orderType?: OrderTypeId;
  /** Minutes 0-1439 (00:00-23:59); absent falls back to the local clock. */
  readonly timeOfDay?: number;
}

/**
 * The context against which a widget's visibility is evaluated at render time.
 * Every optional member being absent means "not known right now"; the evaluator
 * treats an unknown input as any rule of that kind FAILING, which is the
 * conservative direction for both the generated POS and the preview.
 */
export interface VisibilityContext extends PreviewContext {
  readonly enabledModules: ReadonlySet<string>;
}

export interface VisibilityResult {
  readonly visible: boolean;
  /** The rule kinds that decided the outcome — set when a kind failed. */
  readonly failedKinds: readonly VisibilityRule['kind'][];
}

const KIND_OF = new Set<VisibilityRule['kind']>(['role', 'orderType', 'timeRange', 'module']);

/**
 * Spec: `isVisible` is CONJUNCTIVE across rule kinds (every kind that has a rule
 * must be satisfied) and DISJUNCTIVE within a kind (one matching rule of that
 * kind suffices). Minutes-only granularity keeps the wire format small and the
 * semantics obviously non-ambiguous:
 *
 *   - a rule's window is `[from, to)` (from inclusive, to exclusive);
 *   - a window where from < to is elapsed-in-day, `from <= t < to`;
 *   - a window where from > to CROSSES MIDNIGHT, `t >= from || t < to`.
 *
 * `from == to` is rejected by the schema as a zero-length window.
 *
 * A widget with no visibility rules is always visible. A widget whose rules
 * reference a role/order type absent from the current context is NOT visible —
 * matching it to "everybody" would pretend a preview-as is active when it is not,
 * and would leak a `manager`-only widget into a plain render.
 */
export function isVisible(
  instance: Pick<WidgetInstance, 'visibility'>,
  context: VisibilityContext,
): VisibilityResult {
  const rules = instance.visibility;
  if (rules === undefined || rules.length === 0) return { visible: true, failedKinds: [] };

  const failed: VisibilityRule['kind'][] = [];

  for (const kind of KIND_OF) {
    const ofKind = rules.filter((rule) => rule.kind === kind);
    if (ofKind.length === 0) continue;

    const matched = ofKind.some((rule) => ruleMatches(rule, context));
    if (!matched) failed.push(kind);
  }

  return { visible: failed.length === 0, failedKinds: failed };
}

function ruleMatches(rule: VisibilityRule, context: VisibilityContext): boolean {
  switch (rule.kind) {
    case 'role':
      return context.role !== undefined && rule.values.includes(context.role);
    case 'orderType':
      return context.orderType !== undefined && rule.values.includes(context.orderType);
    case 'module':
      return context.enabledModules.has(rule.module);
    case 'timeRange': {
      // Zod's inferred object members degrade to `{ h?: number; m?: number }`
      // under the app-wide NON-strict config (strictNullChecks off, a known zod
      // limitation). `timeInWindow` accepts that possible-empty shape so the
      // same source compiles under both this config and the builder's strict
      // one; the schema has already guaranteed `h`/`m` are present at runtime.
      const timeOfDay = context.timeOfDay;
      return timeOfDay !== undefined && timeInWindow(timeOfDay, rule.from, rule.to);
    }
  }
}

/** A `timeRange` endpoint as seen by the evaluator (see the zod note in `timeInWindow`). */
type TimeOfDayShape = { h?: number; m?: number };

function timeInWindow(t: number, from: TimeOfDayShape, to: TimeOfDayShape): boolean {
  const start = (from.h ?? 0) * 60 + (from.m ?? 0);
  const end = (to.h ?? 0) * 60 + (to.m ?? 0);
  if (start < end) return t >= start && t < end;
  return t >= start || t < end;
}