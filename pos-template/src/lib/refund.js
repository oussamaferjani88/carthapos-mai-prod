import { tr } from '@/lib/i18n';
/**
 * Opening the return window from any screen (components/RefundHost.jsx listens), and
 * telling the screens that show money or stock that a return was recorded.
 */
export const OPEN_REFUND = 'open-refund';
export const SALE_REFUNDED = 'sale-refunded';

/** `query`: a ticket number to open directly; without one the window starts on the search. */
export function openRefund(query = '') {
  window.dispatchEvent(new CustomEvent(OPEN_REFUND, { detail: { query: String(query || '') } }));
}

/** The reasons, as electron/sales/refundSale.cjs knows them. */
export const REFUND_REASONS = [
  { id: 'changed-mind', label: tr('Le client a changé d\'avis') },
  { id: 'defective', label: tr('Produit abîmé') },
  { id: 'wrong-item', label: tr('Mauvais article') },
  { id: 'cashier-error', label: tr('Erreur de caisse') },
  { id: 'other', label: tr('Autre raison') },
];

/**
 * What giving back `quantity` more units of a line is worth: the same rounded cumulative
 * parts as the main process, which refuses a total that differs from its own.
 */
export function refundCents({ paidCents, quantity: sold, returned }, quantity) {
  return Math.round((paidCents * (returned + quantity)) / sold) - Math.round((paidCents * returned) / sold);
}
