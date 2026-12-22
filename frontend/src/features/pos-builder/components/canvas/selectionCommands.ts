import type { Breakpoint } from '../../contract/breakpoints';
import type { BuilderAction } from '../../store/actions';

/**
 * The selection commands, shared by the keyboard shortcuts and the floating
 * selection toolbar so a click and a keystroke can never drift apart: both build
 * their actions here and both go through the same reducer rules.
 */

export interface SelectionContext {
  readonly pageId: string;
  readonly breakpoint: Breakpoint;
  readonly selectedInstanceIds: readonly string[];
}

/** Ctrl/Cmd+D: duplicates the FIRST selected widget, or nothing when none is. */
export function duplicateSelectionAction(context: SelectionContext): BuilderAction | null {
  const target = context.selectedInstanceIds[0];
  if (!target) return null;
  return {
    type: 'widget/duplicate',
    pageId: context.pageId,
    breakpoint: context.breakpoint,
    instanceId: target,
    newInstanceId: crypto.randomUUID(),
  };
}

/**
 * Delete / Backspace: removes every selected widget under ONE gesture id, so a
 * single undo brings them all back. Dispatched in reverse document order, so
 * undo unwinds in the order the user pressed.
 */
export function deleteSelectionActions(context: SelectionContext): BuilderAction[] {
  if (context.selectedInstanceIds.length === 0) return [];
  const gestureId = crypto.randomUUID();
  return [...context.selectedInstanceIds].reverse().map((instanceId) => ({
    type: 'widget/remove' as const,
    pageId: context.pageId,
    instanceId,
    gestureId,
  }));
}
