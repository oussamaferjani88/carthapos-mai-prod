import type { Breakpoint } from '../../contract/breakpoints';
import type { WidgetDefinition } from '../../contract/widgetDefinition';
import type { BuilderAction } from '../../store/actions';
import { newInstanceOf } from '../../store/sectionOps';

/**
 * The click-to-add action, shared by the block list and the command palette. No position is
 * given: the reducer puts the card where its kind belongs (figures with the figures, sale
 * tools under the products, the rest at the end of the page).
 */
export function addWidgetAction(
  definition: WidgetDefinition,
  context: { readonly pageId: string; readonly breakpoint: Breakpoint },
): BuilderAction {
  return {
    type: 'widget/add',
    pageId: context.pageId,
    breakpoint: context.breakpoint,
    instance: newInstanceOf(definition, context.pageId),
    gestureId: crypto.randomUUID(),
  };
}
