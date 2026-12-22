/** Recipes on screen (electron/production/recipes.cjs keeps every quantity in the ingredient's own unit). */
import { quantityText, roundQuantity } from './units';

/** Units a quantity may be typed in: flour is bought by the kilo and weighed in grams. */
const SCALES = { kg: [['g', 1000], ['kg', 1]], L: [['ml', 1000], ['cl', 100], ['L', 1]] };
export const scalesOf = (unit) => (SCALES[unit] ?? []).map(([label]) => label);
const timesOf = (unit, scale) => (SCALES[unit] ?? []).find(([label]) => label === scale)?.[1] ?? 1;

/** 0.25 (kg) -> { text: '250', scale: 'g' }. */
export function typedOf(quantity, unit) {
  const scales = SCALES[unit];
  if (!scales) return { text: String(quantity), scale: '' };
  const [label, times] = quantity < 1 ? scales[0] : scales.at(-1);
  return { text: String(roundQuantity(quantity * times)), scale: label };
}

/** What was typed -> the quantity in the ingredient's unit; null when it is not one. */
export function quantityFrom(text, unit, scale) {
  const clean = String(text ?? '').trim().replace(',', '.');
  if (!/^(\d{1,6}(\.\d*)?|\.\d+)$/.test(clean)) return null;
  const quantity = roundQuantity(Number(clean) / timesOf(unit, scale));
  return quantity > 0 ? quantity : null;
}

/** « 250 g », « 2 œufs » are « 250 g », « 2 ». */
export function needText(quantity, unit) {
  const { text, scale } = typedOf(quantity, unit);
  return scale ? `${text} ${scale}` : quantityText(quantity, unit);
}

/** Cost of one unit in cents, or null while an ingredient has no price. `lines`: [{ product, quantity }]. */
export function costOfOne(lines, made) {
  if (!(made > 0) || lines.length === 0 || lines.some(({ product, quantity }) => !quantity || !product.costCents)) return null;
  return lines.reduce((sum, { product, quantity }) => sum + quantity * product.costCents, 0) / made;
}

/** What is left of the price once the ingredients are paid, in percent; null without a price or a cost. */
export const marginOf = (priceCents, costCents) => (priceCents > 0 && costCents > 0 ? Math.round(((priceCents - costCents) / priceCents) * 100) : null);
