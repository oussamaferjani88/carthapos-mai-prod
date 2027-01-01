/**
 * A ticket's lines drawn as a page: what a Windows printer gets, what is turned into dots for a
 * network printer, and what « Conception du ticket » shows. One drawing for the three, so the
 * paper is what the owner saw.
 *
 * `src/electron/printing/ticketPage.cjs` is this file for the main process, to the last line of code
 * (tests/unit/ticketDesign.test.js compares them): change both.
 *
 * A line is one of:
 *   { text, align, bold, size, band, frame }   size: 's' | 'l' | 'xl' (`big` is 'xl')
 *   { label, value, ... }                      the two ends of a row
 *   { cells: [{ text, width, align }] }        a table row; width in characters, 0 takes the rest
 *   { sep: true, rule }                        rule: dashed | dotted | line | double | stars
 *   { picture: { width, height, bits }, align }  dots of the head, 8 per byte, 1 = black, base64
 */

const PRINTABLE_MM = { 58: 48, 80: 72 };
const DOTS = { 58: 384, 80: 576 };
/** Fonts that come with Windows: the page that prints has no other. */
const FONTS = {
  printer: "Consolas, 'Courier New', Tahoma, monospace",
  modern: "'Segoe UI', Tahoma, sans-serif",
  elegant: "Georgia, 'Times New Roman', serif",
  typewriter: "'Courier New', Tahoma, monospace",
  condensed: "Bahnschrift, 'Arial Narrow', Tahoma, sans-serif",
  strong: 'Verdana, Tahoma, sans-serif',
};
const SIZES = { small: 0.88, normal: 1, large: 1.2 };
const SPACINGS = { compact: 1.18, normal: 1.35, relaxed: 1.62 };
const RULES = ['dashed', 'dotted', 'line', 'double', 'stars'];

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const sizeOf = (line) => (line.big ? 'xl' : ['s', 'l', 'xl'].includes(line.size) ? line.size : '');

/** Dots as an image a page can show: a two-colour BMP, whose rows are 4 bytes wide at least. */
function pictureUrl({ width, height, bits }) {
  const packed = Uint8Array.from(atob(bits), (char) => char.charCodeAt(0));
  const perRow = Math.ceil(width / 8);
  const stride = Math.ceil(perRow / 4) * 4;
  const file = new Uint8Array(62 + stride * height);
  const view = new DataView(file.buffer);
  file.set([0x42, 0x4d]);
  view.setUint32(2, file.length, true);
  view.setUint32(10, 62, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // first row at the top
  view.setUint16(26, 1, true);
  view.setUint16(28, 1, true);
  view.setUint32(46, 2, true);
  file.set([255, 255, 255, 0, 0, 0, 0, 0], 54);
  for (let y = 0; y < height; y++) file.set(packed.subarray(y * perRow, (y + 1) * perRow), 62 + y * stride);
  let text = '';
  for (let at = 0; at < file.length; at += 8192) text += String.fromCharCode(...file.subarray(at, at + 8192));
  return `data:image/bmp;base64,${btoa(text)}`;
}

/** The look of a ticket. `dots`: one pixel per dot of the head; `root`: what holds the lines. */
function ticketCss({ paperWidth = 80, dots = false, rtl = false, style = {}, root = '.ticket' } = {}) {
  const paper = Number(paperWidth) === 58 ? 58 : 80;
  const width = dots ? `${DOTS[paper]}px` : `${paper}mm`;
  const base = (dots ? (paper === 58 ? 23 : 25) : paper === 58 ? 11 : 12) * (SIZES[style.size] || 1);
  const thin = dots ? 2 : 1;
  const [start, end] = rtl ? ['right', 'left'] : ['left', 'right'];
  const at = (rules) => rules.replace(/&/g, root);
  return at(`
&, & * { box-sizing: border-box; }
& { width: ${width}; padding: 0 ${dots ? 0 : (paper - PRINTABLE_MM[paper]) / 2}mm; background: #fff; color: #000; direction: ${rtl ? 'rtl' : 'ltr'}; font-family: ${Object.hasOwn(FONTS, style.font ?? '') ? FONTS[style.font] : FONTS.printer}; font-size: ${base}px; line-height: ${SPACINGS[style.spacing] || SPACINGS.normal}; font-weight: ${style.font === 'strong' ? 600 : 400}; font-stretch: ${style.font === 'condensed' ? '75%' : '100%'}; font-variant-numeric: tabular-nums; }
& > div { white-space: pre-wrap; overflow-wrap: anywhere; }
& .l { text-align: ${start}; } & .c { text-align: center; } & .r { text-align: ${end}; }
& .b { font-weight: 700; }
& .s-s { font-size: 0.85em; } & .s-l { font-size: 1.3em; line-height: 1.25; font-weight: 700; } & .s-xl { font-size: 1.7em; line-height: 1.25; font-weight: 700; }
& .band { background: #000; color: #fff; padding: 0.2em 0.45em; margin: 0.2em 0; font-weight: 700; }
& .frame { border: ${thin * 2}px solid #000; padding: 0.25em 0.45em; margin: 0.25em 0; font-weight: 700; }
& > .row { display: flex; justify-content: space-between; align-items: baseline; gap: 1ch; }
& .row > span { flex: 0 1000 auto; max-width: 78%; overflow-wrap: break-word; }
& .row > .v { flex: 0 1 auto; text-align: ${end}; }
& > .cells { display: flex; gap: 1ch; }
& .cells > .wide { flex: 1 1 0; min-width: 0; }
& > .rule { height: 0; margin: 0.45em 0; border-top: ${thin}px dashed #000; }
& > .rule.dotted { border-top: ${thin * 2}px dotted #000; }
& > .rule.line { border-top: ${thin}px solid #000; }
& > .rule.double { height: ${thin * 4}px; border-top: ${thin}px solid #000; border-bottom: ${thin}px solid #000; }
& > .rule.stars { height: auto; margin: 0; border: 0; overflow: hidden; white-space: nowrap; letter-spacing: 0.35em; text-align: center; }
& > .space { height: 0.7em; }
& > .picture { line-height: 0; padding: 0.35em 0; }
& > .picture img { max-width: 100%; }`).trim();
}

/** The lines themselves. */
function ticketBody(lines, { dots = false } = {}) {
  const row = (line) => {
    const part = line.part ? ` data-part="${escapeHtml(line.part)}"` : '';
    if (line.sep) return `<div class="rule ${RULES.includes(line.rule) ? line.rule : 'dashed'}"${part}>${line.rule === 'stars' ? '*'.repeat(24) : ''}</div>`;
    if (line.space) return `<div class="space"${part}></div>`;
    const side = line.align === 'left' ? 'l' : line.align === 'right' ? 'r' : 'c';
    if (line.picture) return `<div class="picture ${side}"${part}><img alt="" src="${pictureUrl(line.picture)}" style="width:${dots ? `${line.picture.width}px` : `${line.picture.width / 8}mm`}"></div>`;
    const size = sizeOf(line);
    const look = [line.bold && 'b', size && `s-${size}`, line.band && 'band', line.frame && 'frame'].filter(Boolean).join(' ');
    if (line.cells) {
      return `<div class="cells ${look}"${part}>${line.cells.map((cell) => `<span dir="auto" class="${cell.width ? '' : 'wide '}${cell.align === 'right' ? 'r' : 'l'}"${cell.width ? ` style="flex:0 0 ${Number(cell.width)}ch"` : ''}>${escapeHtml(cell.text)}</span>`).join('')}</div>`;
    }
    if (line.label !== undefined || line.value !== undefined) return `<div class="row ${look}"${part}><span dir="auto">${escapeHtml(line.label)}</span><span class="v" dir="ltr">${escapeHtml(line.value)}</span></div>`;
    return `<div class="${side} ${look}" dir="auto"${part}>${escapeHtml(line.text) || '&nbsp;'}</div>`;
  };
  return lines.map(row).join('');
}

/** The whole page. */
function ticketPage(lines, { paperWidth = 80, dots = false, rtl = false, style = {} } = {}) {
  return `<!DOCTYPE html><html${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>
@page { margin: 0; } html, body { margin: 0; padding: 0; background: #fff; }
${ticketCss({ paperWidth, dots, rtl, style, root: 'body' })}
</style></head><body>${ticketBody(lines, { dots })}</body></html>`;
}

export { DOTS, FONTS, RULES, SIZES, SPACINGS, escapeHtml, pictureUrl, sizeOf, ticketBody, ticketCss, ticketPage };
