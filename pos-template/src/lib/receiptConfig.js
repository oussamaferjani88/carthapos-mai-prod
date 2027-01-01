/**
 * What a till ticket looks like and says: the setting `receiptConfig`, written by « Conception du
 * ticket » and read at each print. A setting saved by an older version keeps its texts and choices.
 */
import { tr } from '@/lib/i18n';

/** Looks to start from. A model changes the look only, never the shop's texts nor what is shown. */
export const TICKET_MODELS = [
  { id: 'classique', name: tr('Classique'), hint: tr('Le ticket de caisse que tout le monde connaît'), style: { font: 'printer', size: 'normal', spacing: 'normal', rule: 'dashed', align: 'center', title: 'big', upper: true, infos: 'centered', items: 'lines', total: 'big' } },
  { id: 'epure', name: tr('Épuré'), hint: tr('De l\'air, peu de traits'), style: { font: 'modern', size: 'normal', spacing: 'relaxed', rule: 'none', align: 'left', title: 'big', upper: false, infos: 'rows', items: 'short', total: 'big' } },
  { id: 'elegant', name: tr('Élégant'), hint: tr('Écriture de carte de restaurant'), style: { font: 'elegant', size: 'normal', spacing: 'relaxed', rule: 'line', align: 'center', title: 'big', upper: false, infos: 'centered', items: 'short', total: 'frame' } },
  { id: 'bandeau', name: tr('Bandeau'), hint: tr('Le nom et le total en blanc sur noir'), style: { font: 'modern', size: 'normal', spacing: 'normal', rule: 'line', align: 'center', title: 'band', upper: true, infos: 'rows', items: 'columns', total: 'band' } },
  { id: 'bistrot', name: tr('Bistrot'), hint: tr('Cadre autour du nom, étoiles entre les parties'), style: { font: 'elegant', size: 'normal', spacing: 'normal', rule: 'stars', align: 'center', title: 'frame', upper: true, infos: 'centered', items: 'lines', total: 'big' } },
  { id: 'retro', name: tr('Machine à écrire'), hint: tr('Comme les anciennes caisses'), style: { font: 'typewriter', size: 'normal', spacing: 'normal', rule: 'double', align: 'center', title: 'big', upper: true, infos: 'rows', items: 'columns', total: 'plain' } },
  { id: 'compact', name: tr('Économe'), hint: tr('Le plus court, pour user moins de papier'), style: { font: 'condensed', size: 'small', spacing: 'compact', rule: 'dotted', align: 'center', title: 'plain', upper: true, infos: 'rows', items: 'short', total: 'plain' } },
  { id: 'grand', name: tr('Grands caractères'), hint: tr('Facile à lire pour tous'), style: { font: 'strong', size: 'large', spacing: 'relaxed', rule: 'line', align: 'left', title: 'big', upper: false, infos: 'rows', items: 'lines', total: 'band' } },
];

/** The answers each choice takes; the first is the usual one. */
export const STYLE_CHOICES = {
  font: ['printer', 'modern', 'elegant', 'typewriter', 'condensed', 'strong'], size: ['normal', 'small', 'large'], spacing: ['normal', 'compact', 'relaxed'],
  rule: ['dashed', 'dotted', 'line', 'double', 'stars', 'none'], align: ['center', 'left'], title: ['big', 'plain', 'band', 'frame'],
  infos: ['centered', 'rows'], items: ['lines', 'short', 'columns'], total: ['big', 'plain', 'band', 'frame'],
};
export const SECTIONS = ['header', 'transaction', 'items', 'totals', 'footer'];
export const QR_KINDS = ['website', 'review', 'instagram', 'facebook', 'whatsapp', 'wifi', 'ticket', 'other'];

const DEFAULTS = {
  version: 2,
  paperWidth: 80,
  model: 'classique',
  style: TICKET_MODELS[0].style,
  header: {
    showLogo: true, logoUrl: '', logoSize: 'medium', logoDrawing: 'photo',
    showBusinessName: true, businessName: '', slogan: '', showAddress: true, address: '', showPhone: true, phone: '',
    showEmail: false, email: '', showWebsite: false, website: '', showTaxId: true, taxId: '',
  },
  content: {
    showDate: true, showTime: true, showReceiptNumber: true, showCashier: true, showTable: true, showCustomer: true, showCount: false,
    showUnitPrice: false, showVat: true, showDetail: true,
  },
  footer: {
    showSubtotal: true, showDiscount: true, showSavings: false, showTax: true, showPaymentMethod: true, showChange: true,
    customMessages: [{ enabled: true, text: tr('Merci pour votre visite !'), align: 'center', bold: true }],
    showSocialMedia: false, facebook: '', instagram: '', tiktok: '', whatsapp: '',
    showWifi: false, wifiName: '', wifiPassword: '',
    showReturnPolicy: false, returnPolicyText: '',
    showQr: false, qrKind: 'website', qrText: '', qrLabel: '', qrSize: 'medium', showBarcode: false,
  },
  layout: { sections: SECTIONS },
  print: { copies: 1 },
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** The known fields of `saved`, each only when it is of the kind expected. */
const known = (defaults, saved) => Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, typeof saved?.[key] === typeof value && Array.isArray(saved[key]) === Array.isArray(value) ? saved[key] : value]));

/** The older designer: other names for the same choices, most of which were never printed. */
function fromFirstVersion(saved) {
  const { header = {}, content = {}, footer = {}, layout = {}, advanced = {} } = saved;
  const style = {
    ...DEFAULTS.style,
    ...(STYLE_CHOICES.size.includes(content.fontSize) ? { size: content.fontSize } : {}),
    ...(STYLE_CHOICES.spacing.includes(content.lineSpacing) ? { spacing: content.lineSpacing } : {}),
    rule: { dashed: 'dashed', dotted: 'dotted', solid: 'line', double: 'double', none: 'none' }[layout.separatorStyle] || 'dashed',
  };
  return {
    ...saved, style, model: '',
    header: { ...header, logoSize: header.logoWidth <= 130 ? 'small' : header.logoWidth > 260 ? 'large' : 'medium' },
    content: { ...content, showTime: content.showDate !== false, showUnitPrice: content.columns?.showUnitPrice === true },
    footer: { ...footer, showQr: footer.showBarcode === true && footer.barcodeType === 'qr', qrKind: 'ticket', showBarcode: footer.showBarcode === true && footer.barcodeType !== 'qr' },
    print: { copies: advanced.printCopies },
  };
}

/** A complete configuration from whatever was saved; {} or null gives the usual ticket. */
export function normalizeReceiptConfig(raw) {
  let saved = isObject(raw) ? raw : {};
  if (saved.version !== 2 && isObject(saved.header)) saved = fromFirstVersion(saved);
  const style = Object.fromEntries(Object.entries(STYLE_CHOICES).map(([key, list]) => [key, list.includes(saved.style?.[key]) ? saved.style[key] : DEFAULTS.style[key]]));
  const footer = known(DEFAULTS.footer, saved.footer);
  const sections = Array.isArray(saved.layout?.sections) ? saved.layout.sections.filter((id, at, all) => SECTIONS.includes(id) && all.indexOf(id) === at) : [];
  const copies = Math.round(Number(saved.print?.copies)) || 1;
  return {
    version: 2,
    paperWidth: Number(saved.paperWidth) === 58 ? 58 : 80,
    model: TICKET_MODELS.some(({ id }) => id === saved.model) ? saved.model : saved.model === '' ? '' : DEFAULTS.model,
    style: { ...style, upper: typeof saved.style?.upper === 'boolean' ? saved.style.upper : DEFAULTS.style.upper },
    header: known(DEFAULTS.header, saved.header),
    content: known(DEFAULTS.content, saved.content),
    footer: {
      ...footer,
      qrKind: QR_KINDS.includes(footer.qrKind) ? footer.qrKind : 'website',
      customMessages: footer.customMessages.filter(isObject).map((message) => ({ enabled: message.enabled !== false, text: String(message.text ?? ''), align: ['left', 'right'].includes(message.align) ? message.align : 'center', bold: message.bold === true })),
    },
    layout: { sections: sections.length === SECTIONS.length ? sections : SECTIONS },
    print: { copies: Math.min(3, Math.max(1, copies)) },
  };
}

/** The shop's details of Paramètres, Général: what the ticket says when its own field is empty. */
export const shopDetails = (settings = {}, appConfig = null) => ({
  businessName: settings?.businessName || appConfig?.theme?.businessName || '', address: settings?.businessAddress || '', phone: settings?.businessPhone || '',
  email: settings?.businessEmail || '', website: settings?.businessWebsite || '', taxId: settings?.businessTaxId || '', logoUrl: settings?.businessLogo || '',
});

/** The header as printed: the ticket's own text, else the shop's. */
export const headerOf = (config, shop = {}) => Object.fromEntries(Object.entries(config.header).map(([key, value]) => [key, value === '' && shop[key] ? shop[key] : value]));

const link = (value, site) => {
  const text = String(value ?? '').trim();
  if (text === '') return '';
  if (/^https?:\/\//i.test(text)) return text;
  return site && !text.includes('/') ? `${site}${text.replace(/^@/, '')}` : `https://${text}`;
};
const wifiText = (value) => String(value ?? '').replace(/([\\;,:"])/g, '\\$1');

/** What the QR code says; '' when the owner has not written it yet. */
export function qrContent(config, { shop = {}, receiptNumber = '' } = {}) {
  const { footer } = config;
  switch (footer.qrKind) {
    case 'website': return link(headerOf(config, shop).website);
    case 'review': return link(footer.qrText);
    case 'instagram': return link(footer.instagram, 'https://instagram.com/');
    case 'facebook': return link(footer.facebook, 'https://facebook.com/');
    case 'whatsapp': return footer.whatsapp.replace(/\D/g, '') ? `https://wa.me/${footer.whatsapp.replace(/\D/g, '').replace(/^00/, '')}` : '';
    case 'wifi': return footer.wifiName ? `WIFI:T:${footer.wifiPassword ? 'WPA' : 'nopass'};S:${wifiText(footer.wifiName)};${footer.wifiPassword ? `P:${wifiText(footer.wifiPassword)};` : ''};` : '';
    case 'ticket': return String(receiptNumber);
    default: return footer.qrText.trim();
  }
}
