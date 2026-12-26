/**
 * A ticket (receipt, kitchen order, test page) as a list of lines, and its two printed forms:
 * the bytes a network ticket printer reads (ESC/POS) and the page a Windows printer gets.
 *
 * A line: { text, align: 'left'|'center'|'right', bold, big }, { label, value } (a price row,
 * the value at the right edge) or { sep: true } (a rule across the paper).
 * Text comes from the shop: it is escaped on the page and stripped of control bytes for the printer.
 */

const { getLanguage } = require('../i18n/index.cjs');
const ESC = 0x1b;
const GS = 0x1d;
/** Characters per line in the printer's normal font, and dots across the head. */
const COLUMNS = { 58: 32, 80: 48 };
const DOTS = { 58: 384, 80: 576 };
/** What a head can really print on that paper. */
const PRINTABLE_MM = { 58: 48, 80: 72 };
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

const textsOf = (line) => (line.sep ? [] : line.label !== undefined || line.value !== undefined ? [line.label, line.value] : [line.text]);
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

const ending = (cut) => (cut ? [GS, 0x56, 0x42, 0x00] : [10, 10, 10, 10]);

/** The ticket for a network printer. */
function ticketBytes(lines, { paperWidth = 80, encoding = 'PC437', cut = true } = {}) {
  const page = codePage(encoding);
  const columns = COLUMNS[paperOf(paperWidth)];
  const out = [ESC, 0x40, ESC, 0x74, page.number];
  const put = (row, { align = 'center', bold = false, big = false } = {}) => {
    out.push(ESC, 0x61, { left: 0, center: 1, right: 2 }[align] ?? 1, ESC, 0x45, bold || big ? 1 : 0, GS, 0x21, big ? 0x11 : 0, ...row, 10);
  };
  for (const line of lines) {
    if (line.sep) put(Array(columns).fill(45), { align: 'left' });
    else if (line.label !== undefined || line.value !== undefined) {
      const value = encode(line.value, page);
      const label = wrap(encode(line.label, page), Math.max(8, columns - value.length - 1));
      label.forEach((row, index) => {
        const last = index === label.length - 1;
        put(last ? [...row, ...Array(Math.max(1, columns - row.length - value.length)).fill(32), ...value] : row, { ...line, align: 'left', big: false });
      });
    } else for (const row of wrap(encode(line.text, page), line.big ? columns / 2 : columns)) put(row, line);
  }
  return Buffer.from([...out, GS, 0x21, 0, ESC, 0x45, 0, ...ending(cut)]);
}

/** A picture (one byte per dot, 1 = black) for a network printer, in bands its memory can hold. */
function pictureBytes({ width, height, dots }, { cut = true } = {}) {
  const perRow = Math.ceil(width / 8);
  const parts = [Buffer.from([ESC, 0x40, ESC, 0x61, 0])];
  for (let top = 0; top < height; top += 200) {
    const rows = Math.min(200, height - top);
    const band = Buffer.alloc(perRow * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) if (dots[(top + y) * width + x]) band[y * perRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
    parts.push(Buffer.from([GS, 0x76, 0x30, 0, perRow & 255, perRow >> 8, rows & 255, rows >> 8]), band);
  }
  return Buffer.concat([...parts, Buffer.from(ending(cut))]);
}

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The ticket's page. `dots`: drawn for the picture above, one pixel per dot of the head. */
function ticketHtml(lines, { paperWidth = 80, dots = false } = {}) {
  const paper = paperOf(paperWidth);
  const width = dots ? `${DOTS[paper]}px` : `${PRINTABLE_MM[paper]}mm`;
  const size = dots ? 24 : paper === 58 ? 11 : 12;
  // An Arabic ticket reads from right to left, whatever the letters of one line.
  const rtl = getLanguage() === 'ar';
  const [start, end] = rtl ? ['right', 'left'] : ['left', 'right'];
  const row = (line) => {
    if (line.sep) return '<hr>';
    const css = [line.align === 'left' ? 'l' : line.align === 'right' ? 'r' : 'c', line.bold && 'b', line.big && 'big'].filter(Boolean).join(' ');
    if (line.label !== undefined || line.value !== undefined) return `<div class="row ${line.bold ? 'b' : ''}"><span dir="auto">${escapeHtml(line.label)}</span><span class="v" dir="ltr">${escapeHtml(line.value)}</span></div>`;
    return `<div class="${css}" dir="auto">${escapeHtml(line.text) || '&nbsp;'}</div>`;
  };
  return `<!DOCTYPE html><html${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
@page { margin: 0; } * { box-sizing: border-box; } html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { width: ${dots ? width : `${paper}mm`}; padding: 0 ${dots ? 0 : (paper - PRINTABLE_MM[paper]) / 2}mm; font: ${size}px/1.35 Consolas, 'Courier New', Tahoma, monospace; }
div { white-space: pre-wrap; overflow-wrap: anywhere; } hr { border: 0; border-top: ${dots ? 2 : 1}px dashed #000; margin: ${size / 3}px 0; }
.l { text-align: ${start}; } .c { text-align: center; } .r { text-align: ${end}; } .b { font-weight: 700; } .big { font-size: ${size * 1.7}px; font-weight: 700; }
.row { display: flex; justify-content: space-between; gap: 1ch; } .v { white-space: nowrap; }
</style></head><body>${lines.map(row).join('')}</body></html>`;
}

module.exports = { ticketBytes, pictureBytes, ticketHtml, needsPicture, encode, codePage, paperOf, PAGES, COLUMNS, DOTS };
