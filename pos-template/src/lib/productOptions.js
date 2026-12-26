import { tr } from '@/lib/i18n';
/**
 * A ticket line's id carries the choices made with the product: « 12 » is product 12 alone,
 * « 12~3.7 » the same with choices 3 and 7 (electron/sales/productOptions.cjs, which prices
 * them again and has the last word).
 */

/** The product of a line. */
export const baseId = (id) => String(id).split('~')[0];

/** The choices offered now; one taken away since is kept only for orders that already hold it. */
export const offered = (group) => group.options.filter((option) => !option.hidden);

/** The ticket line for a product and its choices' ids. */
export function lineWith(product, optionIds) {
  const ids = [...new Set(optionIds)].sort((a, b) => a - b);
  const chosen = (product.optionGroups ?? []).flatMap((group) => group.options.filter((option) => ids.includes(option.id)));
  // Its size and colour under the item's name, where a narrow ticket does not cut them.
  const size = product.itemName ? [product.size, product.color].filter(Boolean).join(' / ') : '';
  const detail = [size, ...chosen.map((option) => option.name)].filter(Boolean).join(', ');
  return {
    productId: ids.length > 0 ? `${product.id}~${ids.join('.')}` : String(product.id),
    ...(product.parentId ? { itemId: product.parentId } : {}),
    name: product.itemName ?? product.name,
    emoji: product.emoji ?? '',
    unitPriceCents: product.priceCents + chosen.reduce((sum, option) => sum + option.priceCents, 0),
    ...(product.unit ? { unit: product.unit } : {}),
    ...(detail ? { detail } : {}),
  };
}

/** A saved line put back on the ticket, at today's prices; null when it can no longer be sold. */
export function configuredLine(product, id) {
  if (!product) return null;
  const ids = (id.split('~')[1] ?? '').split('.').filter(Boolean).map(Number);
  const groups = product.optionGroups ?? [];
  const known = new Set(groups.flatMap((group) => group.options.map((option) => option.id)));
  if (ids.some((optionId) => !known.has(optionId))) return null;
  if (groups.some((group) => group.options.filter((option) => ids.includes(option.id)).length < group.min)) return null;
  return lineWith(product, ids);
}

/** What is chosen before the cashier touches anything: a step with one possible answer. */
export function startingChoice(product) {
  return (product?.optionGroups ?? []).flatMap((group) => {
    const options = offered(group);
    return group.min > 0 && options.length === 1 && !options[0].soldOut ? [options[0].id] : [];
  });
}

/** A touch on a choice: one answer replaces the other, several add up to their number. */
export function toggleChoice(group, chosen, optionId) {
  const own = group.options.map((option) => option.id);
  if (chosen.includes(optionId)) {
    return group.min > 0 && group.max === 1 ? chosen : chosen.filter((id) => id !== optionId);
  }
  if (group.max === 1) return [...chosen.filter((id) => !own.includes(id)), optionId];
  return chosen.filter((id) => own.includes(id)).length >= group.max ? chosen : [...chosen, optionId];
}

/** The first question still waiting for its answer. */
export const missingGroup = (product, chosen) =>
  (product?.optionGroups ?? []).find((group) => group.options.filter((option) => chosen.includes(option.id)).length < group.min);

/** « 1 choix », « 2 au plus »: the rule beside each question. */
export function ruleOf(group) {
  if (group.min > 0) return group.max === 1 ? tr('Un choix') : tr('De 1 à {max} choix', { max: group.max });
  return group.max === 1 || group.max >= group.options.filter((option) => !option.hidden).length ? tr('Facultatif') : tr('Facultatif, {max} au plus', { max: group.max });
}
