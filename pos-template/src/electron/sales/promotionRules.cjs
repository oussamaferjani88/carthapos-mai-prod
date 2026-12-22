/**
 * What the shop's promotions take off a ticket (licence module `promotions`). Pure.
 *
 * TWO COPIES, the same text: electron/sales/promotionRules.cjs (the main process, which
 * decides) and src/lib/promotionRules.js (the sale screen, which shows it before payment).
 * tests/unit/posPromotions.test.js fails when they differ: change both.
 *
 * A promotion: { id, name, kind, value, buy, free, scope, targets, minCents, startsOn, endsOn,
 * days, fromTime, toTime, code }
 *   - percent        value % off each article
 *   - amount         value cents off each unit (each kilo of a weighed article)
 *   - bundle         `buy` articles taken together, the `free` cheapest at value % off
 *                    (3 for the price of 2: buy 3, free 1, value 100)
 *   - lot            `buy` articles together for `value` cents
 *   - ticket_percent, ticket_amount   off the whole ticket, from `minCents`
 * `scope`: 'all', or 'family' / 'product' with their names / ids in `targets` (an item's id
 * covers its sizes and colours).
 *
 * An article never gets two promotions: the customer gets the better one. One promotion on
 * the ticket may come on top. Bundles and lots count whole articles, never a weight, and
 * supplements stay paid.
 */

const LINE_KINDS = ['percent', 'amount', 'bundle', 'lot'];
const TICKET_KINDS = ['ticket_percent', 'ticket_amount'];

const pad = (number) => String(number).padStart(2, '0');
const dayText = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Whether a promotion runs at `now` (the shop's local time). « 22:00 → 02:00 » belongs to the evening's day. */
function isRunning(promotion, now) {
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const { fromTime, toTime } = promotion;
  let day = now;
  if (fromTime && toTime && fromTime > toTime) {
    if (time >= toTime && time < fromTime) return false;
    if (time < toTime) day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  } else {
    if (fromTime && time < fromTime) return false;
    if (toTime && time >= toTime) return false;
  }
  const date = dayText(day);
  if (promotion.startsOn && date < promotion.startsOn) return false;
  if (promotion.endsOn && date > promotion.endsOn) return false;
  const days = promotion.days || [];
  return days.length === 0 || days.includes(day.getDay() || 7);
}

/** `cents` for the customer: VAT on top of an « HT » price. */
const withVat = (cents, line) => (line.vatRate && line.priceType === 'ht' ? cents + Math.round((cents * line.vatRate) / 100) : cents);

function covers(promotion, line) {
  if (promotion.scope === 'all') return true;
  const targets = promotion.targets || [];
  if (promotion.scope === 'family') return targets.includes(line.family || '');
  return [line.productId, line.parentId].some((id) => id !== null && id !== undefined && targets.includes(String(id)));
}

/** What percent and amount promotions take off one line; the better one. */
function simpleOffer(line, grossCents, promotions) {
  let best = null;
  for (const promotion of promotions) {
    if (!covers(promotion, line)) continue;
    const cents = Math.min(grossCents, promotion.kind === 'percent'
      ? Math.round((grossCents * promotion.value) / 100)
      : Math.round(promotion.value * line.quantity));
    if (cents > 0 && (!best || cents > best.cents)) best = { promotion, cents };
  }
  return best;
}

/** What a bundle or a lot takes off the lines still free: Map line index -> cents (0: it counts, at full price). */
function groupOffer(promotion, lines, free) {
  const units = [];
  for (const index of free) {
    const line = lines[index];
    if (line.unit || !Number.isInteger(line.quantity) || !covers(promotion, line)) continue;
    const cents = withVat(line.ownPriceCents, line);
    for (let n = 0; n < line.quantity; n++) units.push({ index, cents });
  }
  units.sort((a, b) => b.cents - a.cents || a.index - b.index);
  const off = new Map();
  const take = (index, cents) => off.set(index, (off.get(index) || 0) + cents);
  for (let start = 0; start + promotion.buy <= units.length; start += promotion.buy) {
    const group = units.slice(start, start + promotion.buy);
    if (promotion.kind === 'bundle') {
      group.forEach((unit, place) => take(unit.index, place >= promotion.buy - promotion.free ? Math.round((unit.cents * promotion.value) / 100) : 0));
    } else {
      const sum = group.reduce((total, unit) => total + unit.cents, 0);
      const gain = Math.max(0, sum - promotion.value);
      let seen = 0;
      let given = 0;
      for (const unit of group) {
        seen += unit.cents;
        const upTo = sum > 0 ? Math.round((gain * seen) / sum) : 0;
        take(unit.index, upTo - given);
        given = upTo;
      }
    }
  }
  return off;
}

/**
 * `lines`: [{ productId, parentId, family, unit, quantity, unitPriceCents, ownPriceCents, vatRate, priceType }].
 * → { lines: [{ cents, id, name } | null], ticket: { cents, id, name } | null, applied: [{ id, name, cents }] }
 */
function promotionOffers(lines, promotions, now) {
  const running = (promotions || []).filter((promotion) => isRunning(promotion, now));
  const gross = lines.map((line) => withVat(Math.round(line.unitPriceCents * line.quantity), line));
  const simple = running.filter((promotion) => promotion.kind === 'percent' || promotion.kind === 'amount');
  const offers = lines.map((line, index) => simpleOffer(line, gross[index], simple));

  // A bundle replaces what its articles had, when that is better for the customer.
  const free = new Set(lines.keys());
  let groups = running.filter((promotion) => promotion.kind === 'bundle' || promotion.kind === 'lot');
  while (groups.length > 0) {
    let best = null;
    for (const promotion of groups) {
      const off = groupOffer(promotion, lines, free);
      let gain = 0;
      for (const [index, cents] of off) gain += cents - (offers[index]?.cents || 0);
      if (gain > 0 && (!best || gain > best.gain)) best = { promotion, off, gain };
    }
    if (!best) break;
    for (const [index, cents] of best.off) {
      free.delete(index);
      offers[index] = cents > 0 ? { promotion: best.promotion, cents: Math.min(cents, gross[index]) } : null;
    }
    groups = groups.filter((promotion) => promotion !== best.promotion);
  }

  const left = gross.reduce((sum, cents, index) => sum + cents - (offers[index]?.cents || 0), 0);
  let ticket = null;
  for (const promotion of running) {
    if (!TICKET_KINDS.includes(promotion.kind) || left < (promotion.minCents || 0)) continue;
    const cents = Math.min(left, promotion.kind === 'ticket_percent' ? Math.round((left * promotion.value) / 100) : promotion.value);
    if (cents > 0 && (!ticket || cents > ticket.cents)) ticket = { id: promotion.id, name: promotion.name, cents };
  }

  const applied = new Map();
  for (const offer of [...offers.map((one) => one && { id: one.promotion.id, name: one.promotion.name, cents: one.cents }), ticket]) {
    if (offer) applied.set(offer.id, { ...offer, cents: (applied.get(offer.id)?.cents || 0) + offer.cents });
  }
  return {
    lines: offers.map((offer) => (offer ? { id: offer.promotion.id, name: offer.promotion.name, cents: offer.cents } : null)),
    ticket,
    applied: [...applied.values()],
  };
}

module.exports = { LINE_KINDS, TICKET_KINDS, isRunning, promotionOffers };
