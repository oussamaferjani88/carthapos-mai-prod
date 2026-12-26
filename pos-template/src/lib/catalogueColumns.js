/**
 * What the columns of a product list mean. The titles owners, suppliers and other tills
 * use are recognised; the owner corrects the rest on screen before anything is imported.
 */

import { fitsUnit } from './units';
import { tr } from '@/lib/i18n';

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** In the order they are shown. `module`: only for a shop that has it. */
export const FIELDS = [
  { id: 'name', label: tr('Nom'), required: true, titles: ['nom', 'nom du produit', 'produit', 'article', 'designation', 'libelle', 'name', 'product', 'product name', 'titre', 'title'] },
  { id: 'price', label: tr('Prix de vente'), required: true, titles: ['prix', 'prix de vente', 'prix vente', 'prix ttc', 'prix de vente ttc', 'prix vente ttc', 'pv', 'pv ttc', 'pvttc', 'prix unitaire', 'tarif', 'price', 'sale price', 'selling price'] },
  { id: 'family', label: tr('Famille'), titles: ['famille', 'categorie', 'rayon', 'type', 'category', 'family', 'groupe'] },
  { id: 'stock', label: tr('Stock'), titles: ['stock', 'quantite', 'qte', 'qte en stock', 'quantite en stock', 'stock actuel', 'quantity', 'qty'] },
  { id: 'barcode', label: tr('Code-barres'), titles: ['code barres', 'code barre', 'codebarre', 'codebarres', 'cab', 'ean', 'ean13', 'gencod', 'isbn', 'barcode', 'code ean', 'upc'] },
  { id: 'cost', label: tr('Prix d\'achat'), titles: ['cout', 'prix achat', 'prix d achat', 'prix d achat ttc', 'prix achat ht', 'prix d achat ht', 'pa', 'pa ht', 'prix de revient', 'cost', 'cost price', 'purchase price'] },
  { id: 'size', label: tr('Taille'), module: 'variants', titles: ['taille', 'pointure', 'size'] },
  { id: 'color', label: tr('Couleur'), module: 'variants', titles: ['couleur', 'coloris', 'color', 'colour'] },
  { id: 'minStock', label: tr('Stock minimum'), titles: ['stock min', 'stock minimum', 'stock mini', 'seuil', 'seuil d alerte', 'stock alerte', 'min stock'] },
  { id: 'unit', label: tr('Unité'), titles: ['unite', 'unit'] },
  { id: 'supplier', label: tr('Fournisseur'), module: 'suppliers', titles: ['fournisseur', 'supplier', 'vendor'] },
  { id: 'kitchen', label: tr('Cuisine'), module: 'kitchen', titles: ['cuisine', 'en cuisine', 'prepare en cuisine', 'kitchen'] },
  { id: 'description', label: tr('Description'), titles: ['description', 'details', 'note', 'notes'] },
];

export const fieldsFor = (modules = []) => FIELDS.filter((field) => !field.module || modules.includes(field.module));

/** The line of titles (the first of the top lines naming at least two columns) and what each field reads. */
export function detectColumns(rows, fields) {
  let best = { line: -1, columns: {} };
  for (const [line, row] of rows.slice(0, 15).entries()) {
    const columns = {};
    for (const field of fields) {
      const index = row.findIndex((title, at) => field.titles.includes(fold(title)) && !Object.values(columns).includes(at));
      if (index >= 0) columns[field.id] = index;
    }
    if (Object.keys(columns).length > Object.keys(best.columns).length) best = { line, columns };
  }
  if (Object.keys(best.columns).length >= 2) return { titles: best.line, columns: best.columns };
  // No known title: the first line that holds something is taken for the titles.
  return { titles: Math.max(0, rows.findIndex((row) => row.some(Boolean))), columns: best.columns };
}

/** « 1 234,50 DT », « 12.5 », « 1,234.50 » -> cents; null when empty, undefined when unreadable. */
export function centsFromCell(cell) {
  let clean = String(cell ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/(dt|tnd|dinars?|eur|€|\$|usd|mad|da|dzd)$/i, '').replace(/^(dt|tnd|€|\$)/i, '');
  if (clean === '') return null;
  // Both marks: the last one is the decimal.
  if (clean.includes(',') && clean.includes('.')) clean = clean.lastIndexOf(',') > clean.lastIndexOf('.') ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, '');
  else clean = clean.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(clean) ? Math.round(Number(clean) * 100) : undefined;
}

/** « 12 », « 12,00 », « 12 pièces » -> 12; a till that let the stock go below zero gives 0. */
export function unitsFromCell(cell) {
  const clean = String(cell ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace(/[a-zéè]+\.?$/i, '');
  if (clean === '') return String(cell ?? '').trim() === '' ? null : undefined;
  const number = Number(clean);
  // « 12,5 kg »: the till says whether this product takes decimals.
  return Number.isFinite(number) && fitsUnit(number, 'kg') ? Math.max(0, number) : undefined;
}

/**
 * A barcode as Excel leaves it. « ="619…" » keeps the digits as text (our own export);
 * « 6,19E+12 » is a long number whose end is lost unless every digit is still written.
 * @returns {string|undefined} undefined: damaged
 */
export function codeFromCell(text) {
  const code = text.replace(/^="(.*)"$/, '$1').trim();
  const number = /^(\d)(?:[.,](\d+))?E\+?(\d+)$/i.exec(code);
  if (!number) return code;
  const decimals = number[2] ?? '';
  return decimals.length === Number(number[3]) ? number[1] + decimals : undefined;
}

/** The file's lines as the import takes them; `problem` says what could not be read. */
export function readCatalogue(rows, titles, columns) {
  const cell = (row, field) => (columns[field] === undefined ? '' : String(row[columns[field]] ?? '').trim());
  return rows.flatMap((row, index) => {
    if (index <= titles || !row.some(Boolean)) return [];
    const numbers = { priceCents: centsFromCell(cell(row, 'price')), costCents: centsFromCell(cell(row, 'cost')), stock: unitsFromCell(cell(row, 'stock')), minStock: unitsFromCell(cell(row, 'minStock')) };
    const wrong = [['priceCents', 'price', tr('Prix')], ['costCents', 'cost', tr('Prix d\'achat')], ['stock', 'stock', tr('Stock')], ['minStock', 'minStock', tr('Stock minimum')]].find(([key]) => numbers[key] === undefined);
    const barcode = codeFromCell(cell(row, 'barcode'));
    return [{
      line: index + 1,
      ...Object.fromEntries(['name', 'family', 'supplier', 'unit', 'description', 'size', 'color', 'kitchen'].map((field) => [field, cell(row, field)])),
      ...numbers,
      barcode: barcode ?? '',
      ...(barcode === undefined ? { problem: tr('Code-barres abîmé par Excel : « {row} ». Mettez la colonne au format Texte.', { row: cell(row, 'barcode') }) } : {}),
      ...(wrong ? { problem: tr('{v} illisible : « {v2} »', { v: wrong[2], v2: cell(row, wrong[1]).slice(0, 30) }) } : {}),
    }];
  });
}
