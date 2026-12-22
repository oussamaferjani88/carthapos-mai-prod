import type { CartProps } from '../Cart';
import { CartComptoir } from './CartComptoir';

/**
 * The Comptoir ticket in other clothes: same lines, payments, buttons and « Ticket »
 * settings, so a model can look different without selling differently.
 *
 *   bill   Bistrot: the paper bill, dashed rules and a torn lower edge
 *   ink    Nuit: a dark panel, the total in the brand colour
 *   dense  Analytique: short lines, for long tickets
 *   line   Épure: no card at all, a single vertical rule
 */
export const CartBill = (props: CartProps) => <CartComptoir {...props} skin="bill" />;
export const CartInk = (props: CartProps) => <CartComptoir {...props} skin="ink" />;
export const CartDense = (props: CartProps) => <CartComptoir {...props} skin="dense" />;
export const CartLine = (props: CartProps) => <CartComptoir {...props} skin="line" />;
