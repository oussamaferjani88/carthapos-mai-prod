/**
 * A ticket (receipt, kitchen order, test page) as a list of lines, and its two printed forms:
 * the bytes a network ticket printer reads (ESC/POS) and the page a Windows printer gets.
 *
 * A line: { text, align: 'left'|'center'|'right', bold, big }, { label, value } (a price row,
 * the value at the right edge) or { sep: true } (a rule across the paper); the other kinds
 * (table rows, pictures, bands) are listed in ticketPage.cjs, which draws the page.
 * Text comes from the shop: it is escaped on the page and stripped of control bytes for the printer.
 */

const { getLanguage } = require('../i18n/index.cjs');
const { DOTS, sizeOf, ticketPage } = require('./ticketPage.cjs');
const ESC = 0x1b;
const GS = 0x1d;
/** Characters per line in the printer's normal font. */
const COLUMNS = { 58: 32, 80: 48 };
const paperOf = (width) => (Number(width) === 58 ? 58 : 80);

const PC437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
const PC858 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈ€ÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';
const WPC1252 = Array.from({ length: 128 }, (_, index) => String.fromCharCode(index + 128)).join('')
  .replace('\u0080', '€').replace('\u008c', 'Œ').replace('\u009c', 'œ');
const pageOf = (table, number) => ({ number, codes: new Map([...table].map((char, index) => [char, index + 128])) });
const PAGES = { PC437: pageOf(PC437, 0), PC858: pageOf(PC858, 19), 'ISO-8859-1': pageOf(WPC1252, 16) };
const codePage = (name) => PAGES[name] || PAGES.PC437;

const SPELLED = { '\u202f': ' ', '\u00a0': ' ', '\u2009': ' ', '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '─': '-', '═': '=', '…': '...', 'œ': 'oe', 'Œ': 'OE', '€': 'EUR', '→': '->', '×': 'x', '•': '-' };

/** One character as the page writes it, or the nearest it can; null when there is no way. */
function byteOf(char, page) {
  const code = char.codePointAt(0);
  if (code >= 32 && code < 127) return [code];
  if (page.codes.has(char) && char !== '\u00a0') return [page.codes.get(char)];
  const spelled = SPELLED[char] ?? char.normalize('NFD').replace(/\p{M}/gu, '');
  if (spelled !== char && /^[\x20-\x7e]*$/.test(spelled)) return [...spelled].map((one) => one.charCodeAt(0));
  return null;
}

/** `text` -> bytes; what the page cannot write is left out. */
const encode = (text, page) => [...String(text ?? '')].flatMap((char) => byteOf(char, page) || []);

const textsOf = (line) => (line.sep || line.space || line.picture ? [] : line.cells ? line.cells.map((cell) => cell.text) : line.label !== undefined || line.value !== undefined ? [line.label, line.value] : [line.text]);
/** Whether some word (Arabic, for example) would be missing from the ticket: it is then printed as a picture. */
const needsPicture = (lines, encoding) => {
  const page = codePage(encoding);
  return lines.some((line) => textsOf(line).some((text) => [...String(text ?? '')].some((char) => /\p{L}|\p{N}/u.test(char) && !byteOf(char, page))));
};

/** Cuts a run of bytes in rows of `width`, at a space when there is one; keeps the indent. */
function wrap(bytes, width) {
  const rows = [];
  let rest = bytes;
  while (rest.length > width) {
    const space = rest.lastIndexOf(32, width);
    const indent = rest.findIndex((byte) => byte !== 32);
    const cut = space > indent ? space : width;
    rows.push(rest.slice(0, cut));
    rest = rest.slice(rest[cut] === 32 ? cut + 1 : cut);
  }
  rows.push(rest);
  return rows;
}

/** A look the printer's own letters cannot give: the ticket is then printed as a picture too. */
const isDrawn = (style = {}) => (style.font ?? 'printer') !== 'printer' || (style.size ?? 'normal') !== 'normal';

const ending = (cut) => (cut ? [GS, 0x56, 0x42, 0x00] : [10, 10, 10, 10]);

/** A picture as bands of dots, no higher than what the printer's memory can hold. */
function bandsOf({ width, height, bytes }) {
  const perRow = Math.ceil(width / 8);
  const parts = [];
  for (let top = 0; top < height; top += 200) {
    const rows = Math.min(200, height - top);
    parts.push(Buffer.from([GS, 0x76, 0x30, 0, perRow & 255, perRow >> 8, rows & 255, rows >> 8]), bytes.subarray(top * perRow, (top + rows) * perRow));
  }
  return Buffer.concat(parts);
}

const RULE_CHARS = { dashed: 45, dotted: 46, double: 61, stars: 42 };
const LINE_SPACING = { compact: 26, relaxed: 40 };
const LETTERS = { l: 0x01, xl: 0x11 };

/** The ticket for a network printer. */
function ticketBytes(lines, { paperWidth = 80, encoding = 'PC437', cut = true, style = {} } = {}) {
  const page = codePage(encoding);
  const columns = COLUMNS[paperOf(paperWidth)];
  const parts = [];
  let out = [ESC, 0x40, ESC, 0x74, page.number, ...(LINE_SPACING[style.spacing] ? [ESC, 0x33, LINE_SPACING[style.spacing]] : [])];
  const put = (row, { align = 'center', bold = false, band = false, letters = 0 } = {}) => {
    out.push(ESC, 0x61, { left: 0, center: 1, right: 2 }[align] ?? 1, ESC, 0x45, bold ? 1 : 0, GS, 0x21, letters, ...(band ? [GS, 0x42, 1] : []), ...row, ...(band ? [GS, 0x42, 0] : []), 10);
  };
  /** A rule across the paper; a plain line only where the printer has the character for it. */
  const rule = (kind) => put(Array(columns).fill(kind === 'line' ? page.codes.get('─') ?? 45 : RULE_CHARS[kind] ?? 45), { align: 'left' });
  /** The two ends of a row; a long label takes several, the value is on the last one. */
  const ends = (label, value, width) => {
    const rows = wrap(label, Math.max(6, width - value.length - 1));
    return rows.map((row, index) => (index < rows.length - 1 ? row : [...row, ...Array(Math.max(1, width - row.length - value.length)).fill(32), ...value]));
  };
  const filled = (row, width) => [...row, ...Array(Math.max(0, width - row.length)).fill(32)];
  for (const line of lines) {
    if (line.sep) { rule(line.rule); continue; }
    if (line.space) { out.push(10); continue; }
    if (line.picture) {
      out.push(ESC, 0x61, { left: 0, center: 1, right: 2 }[line.align] ?? 1);
      parts.push(Buffer.from(out), bandsOf({ ...line.picture, bytes: Buffer.from(line.picture.bits, 'base64') }));
      out = [10];
      continue;
    }
    const letters = LETTERS[sizeOf(line)] || 0;
    const width = letters & 0x10 ? columns / 2 : columns;
    const look = { align: line.align, band: line.band, bold: Boolean(line.bold || line.band || line.frame || letters), letters };
    if (line.frame) rule('line');
    if (line.cells) {
      const cells = line.cells.map((cell) => ({ ...cell, bytes: encode(cell.text, page) }));
      const taken = cells.reduce((sum, cell) => sum + (cell.width ? cell.width + 1 : 0), 0);
      const columnsOf = cells.map((cell) => { const room = cell.width || Math.max(6, width - taken); return { ...cell, room, rows: wrap(cell.bytes, room) }; });
      const height = Math.max(...columnsOf.map((cell) => cell.rows.length));
      for (let index = 0; index < height; index++) {
        put(columnsOf.flatMap(({ rows, room, align }, at) => {
          const row = rows[index] || [];
          const blank = Array(Math.max(0, room - row.length)).fill(32);
          return [...(at ? [32] : []), ...(align === 'right' ? [...blank, ...row] : [...row, ...blank])];
        }), { ...look, align: 'left' });
      }
    } else if (line.label !== undefined || line.value !== undefined) {
      for (const row of ends(encode(line.label, page), encode(line.value, page), width)) put(line.band ? filled(row, width) : row, { ...look, align: 'left' });
    } else {
      for (const row of wrap(encode(line.text, page), width)) {
        // A band goes from one edge of the paper to the other.
        const before = line.band && line.align !== 'left' ? Math.floor((width - row.length) / (line.align === 'right' ? 1 : 2)) : 0;
        if (line.band) put(filled([...Array(before).fill(32), ...row], width), { ...look, align: 'left' });
        else put(row, look);
      }
    }
    if (line.frame) rule('line');
  }
  return Buffer.concat([...parts, Buffer.from([...out, GS, 0x21, 0, ESC, 0x45, 0, ...ending(cut)])]);
}

/** A whole ticket drawn (one byte per dot, 1 = black) for a network printer. */
function pictureBytes({ width, height, dots }, { cut = true } = {}) {
  const perRow = Math.ceil(width / 8);
  const bytes = Buffer.alloc(perRow * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dots[y * width + x]) bytes[y * perRow + (x >> 3)] |= 0x80 >> (x & 7);
  return Buffer.concat([Buffer.from([ESC, 0x40, ESC, 0x61, 0]), bandsOf({ width, height, bytes }), Buffer.from(ending(cut))]);
}

/** The ticket's page; an Arabic one reads from right to left, whatever the letters of one line. */
const ticketHtml = (lines, options = {}) => ticketPage(lines, { ...options, paperWidth: paperOf(options.paperWidth), rtl: getLanguage() === 'ar' });

module.exports = { ticketBytes, pictureBytes, ticketHtml, needsPicture, isDrawn, encode, codePage, paperOf, PAGES, COLUMNS, DOTS };
