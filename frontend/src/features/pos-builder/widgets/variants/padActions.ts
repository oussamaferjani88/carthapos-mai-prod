import type { DemoAction, DemoDiscount } from '../../demo/demoState';

/** The house discount the "Remise" actions toggle (service and minimal pads). */
export const HOUSE_DISCOUNT_PERCENT = 10;

/**
 * Toggles the house discount on the ticket: on when it is not exactly the house
 * percentage, off otherwise. Returns whether it is now on, for the toast.
 */
export function toggleHouseDiscount(current: DemoDiscount | null, dispatch: (action: DemoAction) => void): boolean {
  const on = !(current?.type === 'percent' && current.value === HOUSE_DISCOUNT_PERCENT);
  dispatch({ type: 'cart/setDiscount', discount: on ? { type: 'percent', value: HOUSE_DISCOUNT_PERCENT } : null });
  return on;
}
