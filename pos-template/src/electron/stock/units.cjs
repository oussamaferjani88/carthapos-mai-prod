/**
 * Products sold by measure: a kilo of tomatoes is sold as 0.350 kg, a coffee is not. The
 * product's own unit decides, in every shop. kg, L and m take three decimals; g, cl and ml
 * are typed whole. Anything else is counted by the piece.
 *
 * The screens have the same rules (vendored `demo/quantity.ts`); a test pins the two.
 */
const MEASURES = [
  { unit: 'kg', decimals: 3, names: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes', 'kilogram'] },
  { unit: 'L', decimals: 3, names: ['l', 'litre', 'litres', 'liter', 'liters'] },
  { unit: 'm', decimals: 3, names: ['m', 'metre', 'metres', 'meter', 'meters'] },
  { unit: 'g', decimals: 0, names: ['g', 'gr', 'gramme', 'grammes', 'gram', 'grams'] },
  { unit: 'cl', decimals: 0, names: ['cl', 'centilitre', 'centilitres'] },
  { unit: 'ml', decimals: 0, names: ['ml', 'millilitre', 'millilitres'] },
];

/** { unit, decimals } of a product sold by measure, else null. */
function measureOf(unit) {
  const name = String(unit ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.]/g, '');
  const found = MEASURES.find((measure) => measure.names.includes(name));
  return found ? { unit: found.unit, decimals: found.decimals } : null;
}

/** Sums of quantities, without the dust of 0.1 + 0.2. */
const roundQuantity = (value) => Math.round((Number(value) || 0) * 1000) / 1000;

/** A quantity this product can have: whole, or up to three decimals for kg, L and m. */
function fitsUnit(quantity, unit) {
  const step = 10 ** (measureOf(unit)?.decimals ?? 0);
  return Number.isFinite(quantity) && Math.abs(quantity * step - Math.round(quantity * step)) < 1e-6;
}

/** What a line counts for in « 5 articles »: a weight is one article. */
const articlesOf = (quantity, unit) => (measureOf(unit) ? Math.sign(quantity) : quantity);

/** « 0.350 kg », « 2 ». */
function quantityText(quantity, unit) {
  const measure = measureOf(unit);
  return measure ? `${(Number(quantity) || 0).toFixed(measure.decimals)} ${measure.unit}` : String(roundQuantity(quantity));
}

module.exports = { measureOf, roundQuantity, fitsUnit, articlesOf, quantityText };
