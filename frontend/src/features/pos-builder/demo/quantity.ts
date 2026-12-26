/**
 * Products sold by measure: a kilo of tomatoes is sold as 0.350 kg, a coffee is not. The
 * product's own unit decides. kg, L and m take three decimals; g, cl and ml are typed whole.
 *
 * The till's main process has the same rules (pos-template/src/electron/stock/units.cjs),
 * which has the last word; a test pins the two.
 */
import { figures } from './money';
export interface Measure {
  readonly unit: string;
  readonly decimals: number;
}

const MEASURES: readonly (Measure & { readonly names: readonly string[] })[] = [
  { unit: 'kg', decimals: 3, names: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes', 'kilogram'] },
  { unit: 'L', decimals: 3, names: ['l', 'litre', 'litres', 'liter', 'liters'] },
  { unit: 'm', decimals: 3, names: ['m', 'metre', 'metres', 'meter', 'meters'] },
  { unit: 'g', decimals: 0, names: ['g', 'gr', 'gramme', 'grammes', 'gram', 'grams'] },
  { unit: 'cl', decimals: 0, names: ['cl', 'centilitre', 'centilitres'] },
  { unit: 'ml', decimals: 0, names: ['ml', 'millilitre', 'millilitres'] },
];

/** How a product with this unit is measured, else null: it is counted by the piece. */
export function measureOf(unit: string | null | undefined): Measure | null {
  const name = String(unit ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.]/g, '');
  const found = MEASURES.find((measure) => measure.names.includes(name));
  return found ? { unit: found.unit, decimals: found.decimals } : null;
}

/** Sums of quantities, without the dust of 0.1 + 0.2. */
export const roundQuantity = (value: number): number => Math.round((Number(value) || 0) * 1000) / 1000;

/** A quantity this product can have: whole, or up to three decimals for kg, L and m. */
export function fitsUnit(quantity: number, unit?: string | null): boolean {
  const step = 10 ** (measureOf(unit)?.decimals ?? 0);
  return Number.isFinite(quantity) && Math.abs(quantity * step - Math.round(quantity * step)) < 1e-6;
}

/** What a line counts for in « 5 articles »: a weight is one article. */
export const articlesOf = (quantity: number, unit?: string | null): number => (measureOf(unit) ? Math.sign(quantity) : quantity);

/** « 0.350 kg », « 2 ». */
export function quantityText(quantity: number, unit?: string | null): string {
  const measure = measureOf(unit);
  return measure ? figures(`${(Number(quantity) || 0).toFixed(measure.decimals)} ${measure.unit}`) : String(roundQuantity(quantity));
}

/** « /kg » after a price per kilo; nothing for a price per piece. */
/** « 2.40/kg », « 3.00 · −20 % »: a tile's price, with the promotion running on the product. */
export const tilePrice = (money: string, product: { readonly unit?: string | null; readonly offer?: string }): string =>
  (product.offer || measureOf(product.unit) ? figures(`${money}${perUnit(product.unit)}${product.offer ? ` · ${product.offer}` : ''}`) : money);

export const perUnit = (unit?: string | null): string => {
  const measure = measureOf(unit);
  return measure ? `/${measure.unit}` : '';
};

/** A line's price before VAT and discount, in whole cents. */
export const lineCents = (line: { readonly unitPriceCents: number; readonly quantity: number }): number => Math.round(line.unitPriceCents * line.quantity);
