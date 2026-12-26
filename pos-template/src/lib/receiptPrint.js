/**
 * The till receipt of the designed sale screen (layout-renderer/LiveSalesProvider.jsx).
 *
 * The same ticket as the template's Sales page prints (pages/Sales.jsx printReceipt):
 * the shop's receipt settings (`get-receipt-config`: header, which lines show, custom
 * messages, paper width). It goes straight to the shop's receipt printer
 * (electron/printing/); with none set up in Paramètres, Windows' print window opens on a
 * hidden frame. Figures come from the main process's own receipt (`pos:checkout`), never
 * from the screen.
 *
 * Text from the shop (product names, header, messages) is escaped: it is data, not markup.
 */

import { getCurrencySymbol } from '../utils/currency';
import { quantityText } from './units';
import { isRtl, tr, getLocale } from '@/lib/i18n';

const WIDTH = 32;

const METHOD_LABELS = { cash: tr('Espèces'), card: tr('Carte'), other: tr('Autre'), mixed: tr('Mixte') };

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** cents → "12.50 DT" / "€12.50", as the Sales page's formatPrice; `currency`: code or symbol. */
export function formatReceiptMoney(cents, currency = 'DT', currencyPosition = 'after') {
  const value = (Number(cents) || 0) / 100;
  const sign = value < 0 ? '-' : '';
  const amount = Math.abs(value).toFixed(2);
  const symbol = getCurrencySymbol(currency);
  return currencyPosition === 'before' ? `${sign}${symbol}${amount}` : `${sign}${amount} ${symbol}`;
}

/** The receipt settings, parsed; {} when absent or unreadable. */
export async function loadReceiptConfig(api) {
  try {
    const raw = api?.getReceiptConfig ? await api.getReceiptConfig() : null;
    const text = raw || (typeof localStorage !== 'undefined' ? localStorage.getItem('receiptConfig') : null);
    if (!text) return {};
    return typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return {};
  }
}

/**
 * The receipt's lines [{ text, align }] from the checkout's receipt
 * { receiptNumber, createdAt, cashier, method, lines[{ name, quantity, lineTotalCents, vatRate }],
 *   grossCents, discountCents, taxCents, totalCents, receivedCents, changeCents }.
 * A return (`refundOf`: the ticket given back) says so at the top and by its total.
 */
export function receiptLines(receipt, receiptConfig = {}, { currency, currencyPosition, tableNumber, now = new Date() } = {}) {
  const lines = [];
  const money = (cents) => formatReceiptMoney(cents, currency, currencyPosition);
  const p = (text, align = 'center') => lines.push({ text: String(text), align });
  const sep = () => lines.push({ text: '─'.repeat(WIDTH), align: 'center', sep: true });
  const priceCol = (label, cents) => {
    const value = money(cents);
    const pad = Math.max(1, WIDTH - label.length - value.length);
    lines.push({ text: label + ' '.repeat(pad) + value, align: 'right', label, value });
  };
  const header = receiptConfig.header || {};
  const content = receiptConfig.content || {};
  const footer = receiptConfig.footer || {};

  if (header.showBusinessName && header.businessName) p(String(header.businessName).toUpperCase());
  if (header.showAddress && header.address) p(header.address);
  if (header.showPhone && header.phone) p(tr('Tél: {phone}', { phone: header.phone }));
  if (header.showTaxId && header.taxId) p(`N°: ${header.taxId}`);
  sep();
  if (receipt.refundOf) {
    p(tr('RETOUR'));
    p(tr('du ticket {refundOf}', { refundOf: receipt.refundOf }));
  }
  if (content.showDate !== false) {
    const date = receipt.createdAt ? new Date(String(receipt.createdAt).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(receipt.createdAt)) ? '' : 'Z')) : now;
    p((Number.isNaN(date.getTime()) ? now : date).toLocaleString(getLocale()));
  }
  if (content.showReceiptNumber !== false && receipt.receiptNumber) p(tr('Reçu #{receiptNumber}', { receiptNumber: receipt.receiptNumber }));
  if (content.showCashier !== false && receipt.cashier) p(tr('Caissier: {cashier}', { cashier: receipt.cashier }));
  if (content.showTable !== false && tableNumber) p(tr('Table: {tableNumber}', { tableNumber }));
  if (receipt.order) {
    p(receipt.order.type === 'delivery' ? 'LIVRAISON' : tr('À EMPORTER'));
    for (const value of [receipt.order.name, receipt.order.phone, receipt.order.address]) if (value) p(value);
  }
  sep();

  p(tr('Qté  Article'), 'left');
  for (const line of receipt.lines || []) {
    p(line.unit ? `${quantityText(line.quantity, line.unit)}  ${line.name}` : `${line.quantity}x  ${line.name}`, 'left');
    if (line.detail) p(`    ${line.detail}`, 'left');
    priceCol(line.vatRate > 0 ? tr('  TVA {vatRate}%', { vatRate: line.vatRate }) : '', line.lineTotalCents);
    if (line.offer) priceCol(`  ${line.offer.name.slice(0, 20)}`, -line.offer.cents);
  }
  sep();

  if (footer.showSubtotal !== false) priceCol(tr('Sous-total'), receipt.grossCents ?? receipt.totalCents);
  const offered = receipt.reward?.cents || 0;
  const promotions = receipt.offerCents || 0;
  const discount = receipt.discountCents - offered - promotions;
  if (promotions > 0) priceCol(receipt.ticketOffer?.cents === promotions ? receipt.ticketOffer.name.slice(0, 18) : tr('Promotions'), -promotions);
  if (discount > 0 && footer.showDiscount !== false) priceCol(tr('Réduction'), -discount);
  if (offered > 0) priceCol(receipt.reward.name.slice(0, 18), -offered);
  if (footer.showTax !== false && receipt.taxCents > 0) priceCol(tr('dont TVA'), receipt.taxCents);
  sep();
  if (footer.showTotal !== false) {
    lines.push({ text: receipt.refundOf ? tr('TOTAL REMBOURSÉ') : tr('TOTAL'), align: 'left', bold: true });
    lines.push({ text: money(receipt.totalCents), align: 'right', big: true });
    p('');
  }
  if (footer.showPaymentMethod !== false) p(`${receipt.refundOf ? tr('Remboursé en') : tr('Paiement')}: ${METHOD_LABELS[receipt.method] || receipt.method}`);
  if (receipt.method === 'cash' && receipt.receivedCents !== null && receipt.receivedCents !== undefined) {
    priceCol(tr('Reçu'), receipt.receivedCents);
    priceCol(tr('Rendu'), receipt.changeCents ?? 0);
  }
  if (receipt.loyalty) {
    const { gained, used, balance } = receipt.loyalty;
    const signed = (points) => (points > 0 ? `+${points}` : `${points}`);
    sep();
    if (receipt.customer) p(receipt.customer);
    if (gained) p(tr('Points : {gained}', { gained: signed(gained) }));
    if (used) p(tr('Récompense : {used} points', { used: signed(used) }));
    p(tr('Solde : {balance} points', { balance }));
  }
  for (const message of footer.customMessages || []) {
    if (message?.enabled && message.text) p(message.text, message.align || 'center');
  }
  return lines;
}

/** The printable page of those lines. */
export function receiptHtml(lines, paperWidth = 80) {
  const width = Number(paperWidth) === 58 ? 58 : 80;
  // An Arabic ticket reads from right to left: a price row is two ends of a line, not padded text.
  const rtl = isRtl();
  const css = rtl ? { left: 'r', right: 'l', center: 'c' } : { left: 'l', right: 'r', center: 'c' };
  const row = (line) => (rtl && line.label !== undefined
    ? `<div class="line row"><span dir="auto">${escapeHtml(line.label)}</span><span dir="ltr">${escapeHtml(line.value)}</span></div>`
    : `<div class="line ${css[line.align] || 'c'}"${rtl ? ' dir="auto"' : ''}>${escapeHtml(line.text)}</div>`);
  return `<!DOCTYPE html><html${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><style>
    @page { margin: 0; width: ${width}mm; }
    body { font-family: 'Courier New', monospace; font-size: 12px; width: ${width}mm; margin: 0 auto; padding: 10px; }
    .l { text-align: left; } .c { text-align: center; } .r { text-align: right; }
    .row { display: flex; justify-content: space-between; gap: 1ch; }
    .line { white-space: pre-wrap; margin: 2px 0; }
  </style></head><body>${lines.map(row).join('')}</body></html>`;
}

/** Prints a page through a hidden frame (the Sales page's way). */
export function printHtml(html, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return false;
  const frame = doc.createElement('iframe');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: 'none', opacity: '0' });
  doc.body.appendChild(frame);
  const frameDoc = frame.contentDocument || frame.contentWindow.document;
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  setTimeout(() => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (error) {
      console.warn('Receipt print error:', error);
    }
    setTimeout(() => {
      try { doc.body.removeChild(frame); } catch { /* already gone */ }
    }, 1000);
  }, 200);
  return true;
}

/**
 * Prints a ticket's lines on the receipt printer; throws, with the reason, when it does not
 * come out. Without a receipt printer: Windows' own print window.
 */
export async function printLines(api, lines, paperWidth = 80) {
  const result = api?.printReceiptLines ? await api.printReceiptLines(lines) : { reason: 'no-printer' };
  if (result.printed) return true;
  if (result.reason === 'failed') throw new Error(result.message);
  return printHtml(receiptHtml(lines, paperWidth));
}

/** Builds and prints the receipt of a designed-screen sale. */
export async function printSaleReceipt(api, receipt, options = {}) {
  const receiptConfig = await loadReceiptConfig(api);
  return printLines(api, receiptLines(receipt, receiptConfig, options), receiptConfig.paperWidth || 80);
}

/** Whether a stored setting is on; `fallback` when it was never set. */
export function settingOn(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return value === true || value === 'true' || value === 1 || value === '1';
}
