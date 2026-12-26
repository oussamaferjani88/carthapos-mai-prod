/** What the delivery, counting and supplier pages share. */
import { fitsUnit, lineCents, roundQuantity } from './units';
import { tr } from '@/lib/i18n';

/** An IPC failure in the words of the main process, without Electron's prefix. */
export const reasonOf = (error) => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

/** `till` is the open register's cash: it lowers what the drawer must hold at closing. */
export const PAYMENT_METHODS = [
  { id: 'till', label: tr('Argent de la caisse') },
  { id: 'cash', label: tr('Espèces hors caisse') },
  { id: 'card', label: tr('Carte') },
  { id: 'transfer', label: tr('Virement') },
  { id: 'cheque', label: tr('Chèque') },
];

/** Today in the shop, as a date field wants it. */
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** « 2026-12-19 » -> « 19/12/2026 ». */
export const dayLabel = (day) => (day ? day.split('-').reverse().join('/') : '');

/** Accents and case do not matter in a search. */
export const fold = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** A quantity typed by hand: whole, or « 0,350 » for a product kept by the kilo; null when it is not one. */
export function quantityOf(text, unit) {
  const clean = String(text ?? '').trim().replace(',', '.');
  if (!/^(\d{1,6}(\.\d*)?|\.\d+)$/.test(clean)) return null;
  const quantity = Number(clean);
  return fitsUnit(quantity, unit) ? quantity : null;
}

/** A delivery's lines as the main process wants them, or what is wrong with them. */
export function readDelivery(lines, centsFromText) {
  const read = lines.map((line) => ({ ...line, units: quantityOf(line.quantity, line.unit), cents: centsFromText(line.cost) }));
  return {
    read,
    valid: read.length > 0 && read.every((line) => line.units > 0 && line.cents !== null),
    totalCents: read.reduce((sum, line) => sum + lineCents({ unitPriceCents: line.cents ?? 0, quantity: line.units ?? 0 }), 0),
  };
}

/** What a count shows: how far it is, and what differs from the till. */
export function countSummary(products) {
  const counted = products.filter((product) => product.counted !== null);
  const gaps = counted.filter((product) => product.counted !== product.expected);
  return {
    counted: counted.length,
    left: products.length - counted.length,
    gaps: gaps.length,
    missing: roundQuantity(gaps.reduce((sum, product) => sum + Math.max(0, product.expected - product.counted), 0)),
    surplus: roundQuantity(gaps.reduce((sum, product) => sum + Math.max(0, product.counted - product.expected), 0)),
    valueCents: gaps.reduce((sum, product) => sum + Math.round(roundQuantity(product.counted - product.expected) * product.costCents), 0),
  };
}
