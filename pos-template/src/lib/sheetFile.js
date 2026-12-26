import { tr } from '@/lib/i18n';
/**
 * Reads a product list as the owner has it: an Excel file (.xlsx) or a text table (.csv)
 * from Excel, another till or a supplier. Gives back rows of text cells; nothing is
 * guessed here about what the columns mean (catalogueColumns.js does).
 *
 * An .xlsx file is a zip of XML files: the browser already knows how to inflate one and to
 * read the other, so no library is needed.
 */

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SHEET_BYTES = 80 * 1024 * 1024;

/** A file the owner can do something about: the message is shown as is. */
export class SheetError extends Error {}

/** Text of a .csv file: UTF-8, or the Windows encoding Excel still writes in French. */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The separator of the first line, outside quotes: « ; » (French Excel), « , » or a tab. */
function separatorOf(text) {
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '\n') break;
    else if (!quoted && char in counts) counts[char] += 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

export function parseCsv(source) {
  const text = source.replace(/\r\n?/g, '\n');
  const separator = separatorOf(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (char === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else cell += char;
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

/** name -> its place in the zip, from the directory at its end. */
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new SheetError(tr('Ce fichier Excel est illisible. Enregistrez-le à nouveau, puis réessayez.'));
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n -= 1) {
    const nameLength = view.getUint16(at + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), header: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.size > MAX_SHEET_BYTES) throw new SheetError(tr('Ce fichier est trop grand.'));
    const start = entry.header + 30 + view.getUint16(entry.header + 26, true) + view.getUint16(entry.header + 28, true);
    const data = bytes.subarray(start, start + entry.packed);
    if (entry.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

const parseXml = (text) => new DOMParser().parseFromString(text, 'application/xml');
const named = (node, name) => [...node.getElementsByTagNameNS('*', name)];
/** « BC12 » -> 54 (the column, from 0) */
const columnOf = (ref) => [...ref.replace(/\d/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** A number as Excel stores it, without its binary noise (19.899999999999999) or its exponent (6.19E+12). */
const numberText = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  return Number.isInteger(number) ? number.toFixed(0) : String(Number(number.toFixed(6)));
};

export async function parseXlsx(bytes) {
  const read = zipEntries(bytes);
  const workbook = await read('xl/workbook.xml');
  if (!workbook) throw new SheetError(tr('Ce fichier n\'est pas un classeur Excel.'));
  // The first sheet's file, by its relation; its usual name when the file says nothing.
  const first = named(parseXml(workbook), 'sheet')[0];
  const relation = first && [...first.attributes].find((attribute) => attribute.localName === 'id' && attribute.name !== 'id')?.value;
  const links = named(parseXml(await read('xl/_rels/workbook.xml.rels') ?? '<a/>'), 'Relationship');
  const target = links.find((link) => link.getAttribute('Id') === relation)?.getAttribute('Target') ?? 'worksheets/sheet1.xml';
  const sheet = await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw new SheetError(tr('La première feuille de ce classeur est illisible.'));

  // Shared texts; a phonetic guide (rPh) is not part of the text.
  const textOf = (node) => named(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
  const shared = named(parseXml(await read('xl/sharedStrings.xml') ?? '<a/>'), 'si').map(textOf);
  const rows = [];
  for (const node of named(parseXml(sheet), 'row')) {
    const row = [];
    for (const cell of named(node, 'c')) {
      const type = cell.getAttribute('t');
      const raw = named(cell, 'v')[0]?.textContent ?? '';
      const value = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? textOf(cell) : type === 'str' || type === 'b' || type === 'e' ? raw : raw === '' ? '' : numberText(raw);
      const ref = cell.getAttribute('r');
      row[ref ? columnOf(ref) : row.length] = value.trim();
    }
    const place = Number(node.getAttribute('r')) || rows.length + 1;
    rows[place - 1] = Array.from(row, (value) => value ?? '');
  }
  return Array.from(rows, (row) => row ?? []);
}

/** The file's rows, its line numbers kept (an empty line is an empty row). */
export async function readSheet(file) {
  if (file.size > MAX_BYTES) throw new SheetError(tr('Ce fichier est trop grand (20 Mo au plus).'));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError(tr('Ancien format Excel (.xls). Ouvrez-le dans Excel et enregistrez-le en « Classeur Excel (.xlsx) ».'));
  if (!isZip && /\.(xlsx|pdf|docx?|ods)$/i.test(file.name)) throw new SheetError(tr('Ce fichier n\'est pas une liste. Choisissez un fichier Excel (.xlsx) ou CSV.'));
  const rows = isZip ? await parseXlsx(bytes) : parseCsv(decodeText(bytes));
  if (!rows.some((row) => row.some(Boolean))) throw new SheetError(tr('Ce fichier est vide.'));
  return rows;
}
