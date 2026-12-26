/** Promotions on screen (what they take off: promotionRules.js; the main process decides). */
import { isRunning } from './promotionRules';
import { figures, tr } from '@/lib/i18n';

export const DAYS = [tr('Lun'), tr('Mar'), tr('Mer'), tr('Jeu'), tr('Ven'), tr('Sam'), tr('Dim')];

/** « 20 % de remise », « 3 articles pour le prix de 2 ». */
export function offerText(promotion, money) {
  const { kind, value, buy, free } = promotion;
  if (kind === 'percent') return tr('{value} % de remise', { value });
  if (kind === 'amount') return tr('{value} de remise par article', { value: money(value) });
  if (kind === 'lot') return tr('{buy} articles pour {value}', { buy, value: money(value) });
  if (kind === 'bundle') {
    if (value === 100) return tr('{buy} articles pour le prix de {v}', { buy, v: buy - free });
    return tr('Pour {buy} articles, {v} à −{value} %', { buy, v: free > 1 ? tr('les {free} moins chers', { free }) : tr('le moins cher'), value });
  }
  const off = kind === 'ticket_percent' ? `${value} %` : money(value);
  return tr('{off} sur le ticket{v}', { off, v: promotion.minCents ? tr(' dès {v}', { v: money(promotion.minCents) }) : '' });
}

/** What it applies to, in words. `names`: product id -> name. */
export function scopeText(promotion, names) {
  if (promotion.kind.startsWith('ticket_')) return tr('Tout le ticket');
  if (promotion.scope === 'all') return tr('Tout le magasin');
  const targets = promotion.scope === 'family' ? promotion.targets : promotion.targets.map((id) => names.get(id)).filter(Boolean);
  if (targets.length === 0) return tr('Aucun produit : ils ont été supprimés');
  return targets.length > 3 ? tr('{v} et {v2} autres', { v: targets.slice(0, 3).join(', '), v2: targets.length - 3 }) : targets.join(', ');
}

const day = (text) => text.split('-').reverse().join('/');

/** « Lun, Mar, de 15:00 à 17:00, jusqu'au 31/12/2026 ». */
export function whenText({ days, fromTime, toTime, startsOn, endsOn }) {
  const parts = [];
  if (days.length > 0) parts.push(days.map((one) => DAYS[one - 1]).join(', '));
  if (fromTime || toTime) parts.push(fromTime && toTime ? tr('de {fromTime} à {toTime}', { fromTime, toTime }) : fromTime ? tr('dès {fromTime}', { fromTime }) : tr('avant {toTime}', { toTime }));
  if (startsOn && endsOn) parts.push(startsOn === endsOn ? tr('le {day}', { day: day(startsOn) }) : tr('du {from} au {to}', { from: day(startsOn), to: day(endsOn) }));
  else if (startsOn) parts.push(tr('dès le {startsOn}', { startsOn: day(startsOn) }));
  else if (endsOn) parts.push(tr('jusqu\'au {endsOn}', { endsOn: day(endsOn) }));
  const text = parts.join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : tr('Tout le temps');
}

/** Where a promotion stands: { label, tone }. `today`: YYYY-MM-DD. */
export function statusOf(promotion, today) {
  if (!promotion.active) return { label: tr('Arrêtée'), tone: 'off' };
  if (promotion.maxUses !== null && promotion.uses >= promotion.maxUses) return { label: tr('Épuisée'), tone: 'off' };
  if (promotion.endsOn && promotion.endsOn < today) return { label: tr('Terminée'), tone: 'off' };
  if (promotion.startsOn && promotion.startsOn > today) return { label: tr('Programmée'), tone: 'soon' };
  return promotion.running ? { label: tr('En cours'), tone: 'on' } : { label: tr('Pas à cette heure'), tone: 'soon' };
}

/** The promotion a product's tile tells about, in two words: « −20 % », « 3 = 2 ». */
export function offerTag(product, promotions, now, money) {
  for (const promotion of promotions) {
    if (promotion.kind.startsWith('ticket_') || !isRunning(promotion, now)) continue;
    const named = promotion.scope === 'all' || (promotion.scope === 'family' ? promotion.targets.includes(product.category) : [product.id, product.parentId].some((id) => id && promotion.targets.includes(String(id))));
    if (!named) continue;
    if (promotion.kind === 'percent') return `−${promotion.value} %`;
    if (promotion.kind === 'amount') return figures(`−${money(promotion.value)}`);
    if (product.unit) continue; // a weight never makes a lot
    if (promotion.kind === 'lot') return `${promotion.buy} = ${money(promotion.value)}`;
    return promotion.value === 100 ? `${promotion.buy} = ${promotion.buy - promotion.free}` : `${promotion.buy}e −${promotion.value} %`;
  }
  return '';
}
