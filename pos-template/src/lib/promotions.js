/** Promotions on screen (what they take off: promotionRules.js; the main process decides). */
import { isRunning } from './promotionRules';

export const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/** « 20 % de remise », « 3 articles pour le prix de 2 ». */
export function offerText(promotion, money) {
  const { kind, value, buy, free } = promotion;
  if (kind === 'percent') return `${value} % de remise`;
  if (kind === 'amount') return `${money(value)} de remise par article`;
  if (kind === 'lot') return `${buy} articles pour ${money(value)}`;
  if (kind === 'bundle') {
    if (value === 100) return `${buy} articles pour le prix de ${buy - free}`;
    return `Pour ${buy} articles, ${free > 1 ? `les ${free} moins chers` : 'le moins cher'} à −${value} %`;
  }
  const off = kind === 'ticket_percent' ? `${value} %` : money(value);
  return `${off} sur le ticket${promotion.minCents ? ` dès ${money(promotion.minCents)}` : ''}`;
}

/** What it applies to, in words. `names`: product id -> name. */
export function scopeText(promotion, names) {
  if (promotion.kind.startsWith('ticket_')) return 'Tout le ticket';
  if (promotion.scope === 'all') return 'Tout le magasin';
  const targets = promotion.scope === 'family' ? promotion.targets : promotion.targets.map((id) => names.get(id)).filter(Boolean);
  if (targets.length === 0) return 'Aucun produit : ils ont été supprimés';
  return targets.length > 3 ? `${targets.slice(0, 3).join(', ')} et ${targets.length - 3} autres` : targets.join(', ');
}

const day = (text) => text.split('-').reverse().join('/');

/** « Lun, Mar, de 15:00 à 17:00, jusqu'au 31/12/2026 ». */
export function whenText({ days, fromTime, toTime, startsOn, endsOn }) {
  const parts = [];
  if (days.length > 0) parts.push(days.map((one) => DAYS[one - 1]).join(', '));
  if (fromTime || toTime) parts.push(fromTime && toTime ? `de ${fromTime} à ${toTime}` : fromTime ? `dès ${fromTime}` : `avant ${toTime}`);
  if (startsOn && endsOn) parts.push(startsOn === endsOn ? `le ${day(startsOn)}` : `du ${day(startsOn)} au ${day(endsOn)}`);
  else if (startsOn) parts.push(`dès le ${day(startsOn)}`);
  else if (endsOn) parts.push(`jusqu'au ${day(endsOn)}`);
  const text = parts.join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Tout le temps';
}

/** Where a promotion stands: { label, tone }. `today`: YYYY-MM-DD. */
export function statusOf(promotion, today) {
  if (!promotion.active) return { label: 'Arrêtée', tone: 'off' };
  if (promotion.maxUses !== null && promotion.uses >= promotion.maxUses) return { label: 'Épuisée', tone: 'off' };
  if (promotion.endsOn && promotion.endsOn < today) return { label: 'Terminée', tone: 'off' };
  if (promotion.startsOn && promotion.startsOn > today) return { label: 'Programmée', tone: 'soon' };
  return promotion.running ? { label: 'En cours', tone: 'on' } : { label: "Pas à cette heure", tone: 'soon' };
}

/** The promotion a product's tile tells about, in two words: « −20 % », « 3 = 2 ». */
export function offerTag(product, promotions, now, money) {
  for (const promotion of promotions) {
    if (promotion.kind.startsWith('ticket_') || !isRunning(promotion, now)) continue;
    const named = promotion.scope === 'all' || (promotion.scope === 'family' ? promotion.targets.includes(product.category) : [product.id, product.parentId].some((id) => id && promotion.targets.includes(String(id))));
    if (!named) continue;
    if (promotion.kind === 'percent') return `−${promotion.value} %`;
    if (promotion.kind === 'amount') return `−${money(promotion.value)}`;
    if (product.unit) continue; // a weight never makes a lot
    if (promotion.kind === 'lot') return `${promotion.buy} = ${money(promotion.value)}`;
    return promotion.value === 100 ? `${promotion.buy} = ${promotion.buy - promotion.free}` : `${promotion.buy}e −${promotion.value} %`;
  }
  return '';
}
