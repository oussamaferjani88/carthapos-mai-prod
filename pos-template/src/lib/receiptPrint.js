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
import { barcodePicture, qrPicture } from './ticketCodes';
import { logoPicture } from './ticketLogo';
import { escapeHtml, ticketPage } from './ticketPage';
import { headerOf, normalizeReceiptConfig, qrContent, shopDetails } from './receiptConfig';
import { figures, isRtl, tr, getLocale } from '@/lib/i18n';

const WIDTH = 32;

const METHOD_LABELS = { cash: tr('Espèces'), card: tr('Carte'), other: tr('Autre'), mixed: tr('Mixte') };

export { escapeHtml };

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

/** A date of the till's database (UTC without a marker), else now. */
function dateOf(createdAt, now) {
  if (!createdAt) return now;
  const text = String(createdAt);
  const date = new Date(text.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? now : date;
}

/**
 * The receipt's lines (kinds: lib/ticketPage.js) from the checkout's receipt
 * { receiptNumber, createdAt, cashier, method, lines[{ name, quantity, lineTotalCents, vatRate }],
 *   grossCents, discountCents, taxCents, totalCents, receivedCents, changeCents }.
 * A return (`refundOf`: the ticket given back) says so at the top and by its total.
 * `shop`: the details of Paramètres for what the ticket's own fields leave empty; `logo`: its dots.
 * Each line says the `part` of the ticket it is of, for the designer.
 */
export function receiptLines(receipt, receiptConfig = {}, { currency, currencyPosition, tableNumber, shop = {}, logo = null, now = new Date() } = {}) {
  const config = normalizeReceiptConfig(receiptConfig);
  const { style, content, footer } = config;
  const header = headerOf(config, shop);
  const money = (cents) => formatReceiptMoney(cents, currency, currencyPosition);
  const sideways = style.align;

  let lines = [];
  const add = (line) => lines.push(line);
  const p = (text, align = 'center', more = {}) => add({ text: String(text), align, ...more });
  /** A price row, with its text as an old printer would write it. */
  const row = (label, value, more = {}) => add({ text: label + ' '.repeat(Math.max(1, WIDTH - label.length - value.length)) + value, align: 'right', label, value, ...more });
  const priceCol = (label, cents, more) => row(label, money(cents), more);

  const parts = {
    header() {
      if (header.showLogo && logo) add({ text: '', picture: logo, align: sideways });
      if (header.showBusinessName && header.businessName) {
        const name = style.upper ? String(header.businessName).toUpperCase() : String(header.businessName);
        p(name, sideways, { bold: true, ...(style.title === 'plain' ? {} : { size: 'xl' }), ...(style.title === 'band' ? { band: true } : style.title === 'frame' ? { frame: true } : {}) });
      }
      if (header.showBusinessName && header.slogan) p(header.slogan, sideways);
      if (header.showAddress && header.address) String(header.address).split(/\r?\n/).forEach((line) => p(line, sideways));
      if (header.showPhone && header.phone) p(tr('Tél: {phone}', { phone: figures(header.phone) }), sideways);
      if (header.showEmail && header.email) p(header.email, sideways);
      if (header.showWebsite && header.website) p(String(header.website).replace(/^https?:\/\//i, '').replace(/\/$/, ''), sideways);
      if (header.showTaxId && header.taxId) p(tr('MF : {taxId}', { taxId: figures(header.taxId) }), sideways);
    },

    transaction() {
      if (receipt.refundOf) {
        p(tr('RETOUR'), 'center', { bold: true });
        p(tr('du ticket {refundOf}', { refundOf: figures(receipt.refundOf) }));
      }
      const date = dateOf(receipt.createdAt, now);
      // In Arabic too the figures of a date go from left to right.
      const locale = isRtl() ? 'en-GB' : getLocale();
      const when = [content.showDate && date.toLocaleDateString(locale), content.showTime && date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' ');
      const count = receipt.itemCount ?? (receipt.lines || []).reduce((sum, line) => sum + (line.unit ? 1 : line.quantity), 0);
      const infos = [
        content.showReceiptNumber && receipt.receiptNumber && [tr('Ticket'), receipt.receiptNumber, tr('Reçu #{receiptNumber}', { receiptNumber: figures(receipt.receiptNumber) })],
        when && [content.showDate ? tr('Date') : tr('Heure'), when, when],
        content.showCashier && receipt.cashier && [tr('Caissier'), receipt.cashier, tr('Caissier: {cashier}', { cashier: receipt.cashier })],
        content.showTable && tableNumber && [tr('Table'), tableNumber, tr('Table: {tableNumber}', { tableNumber })],
        content.showCustomer && receipt.customer && !receipt.loyalty && !receipt.order?.name && [tr('Client'), receipt.customer, tr('Client: {customer}', { customer: receipt.customer })],
        content.showCount && count > 0 && [tr('Articles'), count, tr('Articles : {count}', { count })],
      ].filter(Boolean);
      for (const [label, value, sentence] of infos) if (style.infos === 'rows') row(label, String(value)); else p(sentence);
      if (receipt.order) {
        p(receipt.order.type === 'delivery' ? tr('LIVRAISON') : tr('À EMPORTER'), 'center', { bold: true });
        for (const value of [receipt.order.name, receipt.order.phone, receipt.order.address]) if (value) p(value);
      }
    },

    items() {
      const list = receipt.lines || [];
      const quantity = (line) => (line.unit ? quantityText(line.quantity, line.unit) : `${line.quantity}`);
      const plain = (cents) => (cents / 100).toFixed(2);
      const unitPrice = (line) => line.unitPriceCents ?? (line.quantity ? Math.round(line.lineTotalCents / line.quantity) : 0);
      const vat = (line) => (content.showVat && line.vatRate > 0 ? tr('  TVA {vatRate}%', { vatRate: line.vatRate }) : '');
      if (style.items === 'columns') {
        const width = (title, texts) => Math.max(title.length, ...texts.map((text) => text.length));
        const titles = [tr('Qté'), tr('Article'), tr('P.U.'), tr('Total')];
        const [first, unit, total] = [width(titles[0], list.map(quantity)), width(titles[2], list.map((line) => plain(unitPrice(line)))), width(titles[3], list.map((line) => plain(line.lineTotalCents)))];
        const cells = (texts, more = {}) => add({
          text: texts.join('  '), align: 'left', ...more,
          cells: [{ text: texts[0], width: first, align: 'left' }, { text: texts[1], width: 0, align: 'left' }, ...(content.showUnitPrice ? [{ text: texts[2], width: unit, align: 'right' }] : []), { text: texts[3], width: total, align: 'right' }],
        });
        cells(titles, { bold: true });
        for (const line of list) {
          cells([quantity(line), line.name, plain(unitPrice(line)), plain(line.lineTotalCents)]);
          if (content.showDetail && line.detail) p(`    ${line.detail}`, 'left', { size: 's' });
          if (vat(line)) p(`  ${vat(line)}`, 'left', { size: 's' });
          if (line.offer) priceCol(`    ${line.offer.name.slice(0, 20)}`, -line.offer.cents, { size: 's' });
        }
        return;
      }
      const short = style.items === 'short';
      if (!short) p(tr('Qté  Article'), 'left', { bold: true });
      for (const line of list) {
        const name = line.unit ? `${quantityText(line.quantity, line.unit)}  ${line.name}` : `${line.quantity}x  ${line.name}`;
        const price = content.showUnitPrice && line.quantity !== 1 ? `  x ${money(unitPrice(line))}${line.unit ? `/${line.unit}` : ''}` : '';
        if (short) {
          priceCol(name, line.lineTotalCents);
          if (content.showDetail && line.detail) p(`    ${line.detail}`, 'left', { size: 's' });
          if (price || vat(line)) p(`   ${price}${vat(line)}`, 'left', { size: 's' });
        } else {
          p(name, 'left');
          if (content.showDetail && line.detail) p(`    ${line.detail}`, 'left');
          priceCol(`${price}${vat(line)}`, line.lineTotalCents);
        }
        if (line.offer) priceCol(`  ${line.offer.name.slice(0, 20)}`, -line.offer.cents);
      }
    },

    totals() {
      if (footer.showSubtotal) priceCol(tr('Sous-total'), receipt.grossCents ?? receipt.totalCents);
      const offered = receipt.reward?.cents || 0;
      const promotions = receipt.offerCents || 0;
      const discount = (receipt.discountCents || 0) - offered - promotions;
      if (promotions > 0) priceCol(receipt.ticketOffer?.cents === promotions ? receipt.ticketOffer.name.slice(0, 18) : tr('Promotions'), -promotions);
      if (discount > 0 && footer.showDiscount) priceCol(tr('Réduction'), -discount);
      if (offered > 0) priceCol(receipt.reward.name.slice(0, 18), -offered);
      if (footer.showTax && receipt.taxCents > 0) priceCol(receipt.taxAdded ? tr('TVA') : tr('dont TVA'), receipt.taxCents);
      const total = receipt.refundOf ? tr('TOTAL REMBOURSÉ') : tr('TOTAL');
      if (style.total === 'big') {
        p(total, 'left', { bold: true });
        p(money(receipt.totalCents), 'right', { size: 'xl', bold: true });
      } else priceCol(total, receipt.totalCents, { bold: true, ...(style.total === 'plain' ? {} : { size: 'l', [style.total]: true }) });
      if (footer.showPaymentMethod) p(`${receipt.refundOf ? tr('Remboursé en') : tr('Paiement')}: ${METHOD_LABELS[receipt.method] || receipt.method}`, style.infos === 'rows' ? 'left' : 'center');
      if (footer.showChange && receipt.method === 'cash' && receipt.receivedCents !== null && receipt.receivedCents !== undefined) {
        priceCol(tr('Reçu'), receipt.receivedCents);
        priceCol(tr('Rendu'), receipt.changeCents ?? 0);
      }
      if (footer.showSavings && !receipt.refundOf && receipt.discountCents > 0) p(tr('Vous avez économisé {amount}', { amount: figures(money(receipt.discountCents)) }), 'center', { bold: true });
    },

    footer() {
      if (receipt.loyalty) {
        const { gained, used, balance } = receipt.loyalty;
        const signed = (points) => figures(points > 0 ? `+${points}` : `${points}`);
        if (receipt.customer) p(receipt.customer);
        if (gained) p(tr('Points : {gained}', { gained: signed(gained) }));
        if (used) p(tr('Récompense : {used} points', { used: signed(used) }));
        p(tr('Solde : {balance} points', { balance }));
        add({ text: '', space: true });
      }
      for (const message of footer.customMessages) if (message.enabled && message.text) p(message.text, message.align, { bold: message.bold });
      if (footer.showWifi && footer.wifiName) {
        p(tr('Wi-Fi : {name}', { name: footer.wifiName }));
        if (footer.wifiPassword) p(tr('Mot de passe : {password}', { password: figures(footer.wifiPassword) }));
      }
      if (footer.showSocialMedia) {
        for (const [name, value] of [['Instagram', footer.instagram], ['Facebook', footer.facebook], ['TikTok', footer.tiktok], ['WhatsApp', footer.whatsapp]]) if (value) p(`${name} : ${figures(value)}`);
      }
      if (footer.showQr) {
        const said = qrContent(config, { shop, receiptNumber: receipt.receiptNumber });
        const picture = said ? qrPicture(said, { small: 130, medium: 190, large: 270 }[footer.qrSize] || 190) : null;
        if (picture) {
          add({ text: '', picture, align: 'center' });
          if (footer.qrLabel) p(footer.qrLabel);
        }
      }
      if (footer.showBarcode && !receipt.refundOf) {
        const picture = barcodePicture(receipt.receiptNumber);
        if (picture) {
          add({ text: '', picture, align: 'center' });
          p(receipt.receiptNumber, 'center', { size: 's' });
        }
      }
      if (footer.showReturnPolicy && footer.returnPolicyText) p(footer.returnPolicyText, 'center', { size: 's' });
    },
  };

  const all = [];
  for (const part of config.layout.sections) {
    lines = [];
    parts[part]();
    if (lines.length === 0) continue;
    if (all.length > 0) all.push(style.rule === 'none' ? { text: '', space: true } : { text: '─'.repeat(WIDTH), align: 'center', sep: true, rule: style.rule });
    all.push(...lines.map((line) => ({ ...line, part })));
  }
  return all;
}

/** The printable page of those lines. */
export const receiptHtml = (lines, paperWidth = 80, style = {}) => ticketPage(lines, { paperWidth, style, rtl: isRtl() });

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
export async function printLines(api, lines, paperWidth = 80, { style = {}, copies = 1 } = {}) {
  const result = api?.printReceiptLines ? await api.printReceiptLines(lines, { style, copies }) : { reason: 'no-printer' };
  if (result.printed) return true;
  if (result.reason === 'failed') throw new Error(result.message);
  return printHtml(receiptHtml(lines, paperWidth, style));
}

/** What the ticket takes from the shop: its details and its logo as dots. */
export async function ticketShop(api, config, settings) {
  const [saved, appConfig] = await Promise.all([
    settings ?? Promise.resolve(api?.getAllSettings?.()).catch(() => null), Promise.resolve(api?.getAppConfig?.()).catch(() => null),
  ]);
  const shop = shopDetails(saved ?? {}, appConfig);
  const { showLogo, logoUrl, logoSize, logoDrawing } = config.header;
  return { shop, logo: showLogo ? await logoPicture(logoUrl || shop.logoUrl, { size: logoSize, drawing: logoDrawing }) : null };
}

/** Prints a receipt as « Conception du ticket » has it (`config`: normalized). */
export async function printReceiptWith(api, receipt, config, options = {}) {
  const lines = receiptLines(receipt, config, { ...options, ...(await ticketShop(api, config)) });
  return printLines(api, lines, config.paperWidth, { style: config.style, copies: config.print.copies });
}

/** Builds and prints the receipt of a designed-screen sale. */
export async function printSaleReceipt(api, receipt, options = {}) {
  return printReceiptWith(api, receipt, normalizeReceiptConfig(await loadReceiptConfig(api)), options);
}

/** Whether a stored setting is on; `fallback` when it was never set. */
export function settingOn(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return value === true || value === 'true' || value === 1 || value === '1';
}
