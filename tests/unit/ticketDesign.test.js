/** « Conception du ticket »: what the main process accepts, and that screen and paper are one drawing. */
const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

const { ELECTRON } = require('./helpers/templateMain');
const { ticketBytes, ticketHtml, isDrawn, COLUMNS } = require(path.join(ELECTRON, 'printing', 'ticketText.cjs'));
const { FONTS, ticketPage, pictureUrl } = require(path.join(ELECTRON, 'printing', 'ticketPage.cjs'));
const { pastePictures } = require(path.join(ELECTRON, 'printing', 'printers.cjs'));
const { registerPrintingHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-printing-handlers.cjs'));

const picture = { width: 16, height: 2, bits: Buffer.from([0x80, 0x01, 0xff, 0x00]).toString('base64') };

/** The rows of a text ticket: printed characters, with the double-width ones counted twice. */
function widths(bytes) {
  const rows = [];
  let wide = 1;
  let row = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x1b) { i += bytes[i + 1] === 0x40 ? 1 : 2; continue; }
    if (bytes[i] === 0x1d) {
      if (bytes[i + 1] === 0x76) { i += 7 + (bytes[i + 4] + 256 * bytes[i + 5]) * (bytes[i + 6] + 256 * bytes[i + 7]); continue; }
      if (bytes[i + 1] === 0x56) { i += 3; continue; }
      if (bytes[i + 1] === 0x21) wide = bytes[i + 2] & 0x10 ? 2 : 1;
      i += 2; continue;
    }
    if (bytes[i] === 10) { rows.push(row); row = 0; } else row += wide;
  }
  return rows;
}

describe('the ticket the owner designed', () => {
  it('is drawn by the same code on the screen and on paper', () => {
    const code = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^\/\*\*[\s\S]*?\*\/\n/, '').replace(/^(module\.exports = |export )\{/m, 'OUT {').trim();
    expect(code(path.join(ELECTRON, '..', 'lib', 'ticketPage.js'))).toBe(code(path.join(ELECTRON, 'printing', 'ticketPage.cjs')));
  });

  it('never prints wider than the paper, whatever the look', () => {
    const lines = [{ text: 'Restaurant de la Grande Terrasse', size: 'xl', band: true }, { text: 'Un nom encadré', frame: true, size: 'l' }, { picture, align: 'center' }, { space: true },
      ...['dashed', 'dotted', 'line', 'double', 'stars'].map((rule) => ({ sep: true, rule })),
      { cells: [{ text: '0.350 kg', width: 8 }, { text: 'Tomates cerises de la ferme', width: 0 }, { text: '12.50', width: 6, align: 'right' }, { text: '104.38', width: 6, align: 'right' }] },
      { label: 'TOTAL REMBOURSÉ', value: '1234.50 DT', size: 'xl', band: true }, { text: 'petit', size: 's', align: 'right' }];
    for (const paperWidth of [58, 80]) for (const spacing of ['compact', 'normal', 'relaxed']) {
      expect(Math.max(...widths(ticketBytes(lines, { paperWidth, style: { spacing } })))).toBe(COLUMNS[paperWidth]);
    }
  });

  it('is drawn as soon as its font or size is not the printer\'s', () => {
    expect([isDrawn(), isDrawn({ font: 'printer', size: 'normal', spacing: 'relaxed' }), isDrawn({ font: 'elegant' }), isDrawn({ size: 'large' })]).toEqual([false, false, true, true]);
    expect(ticketHtml([{ text: 'x' }], { style: { font: 'elegant' } })).toContain(FONTS.elegant);
    expect(ticketPage([{ text: 'x' }], { style: { font: 'constructor' } })).toContain(FONTS.printer);
  });

  it('keeps its codes dot for dot, and shows them with their colours', () => {
    const paper = { width: 24, height: 4, dots: new Uint8Array(96).fill(1) };
    pastePictures([{ text: 'x' }, { picture }], [[4, 1]], paper);
    expect([...paper.dots.slice(24, 48)].join('')).toBe('111010000000000000010111');
    expect([...paper.dots.slice(48, 72)].join('')).toBe('111011111111000000000111');
    const file = Buffer.from(pictureUrl(picture).split(',')[1], 'base64');
    expect([file.toString('latin1', 0, 2), file.readInt32LE(18), file.readInt32LE(22), file[62], file[63], file[66]]).toEqual(['BM', 16, -2, 0x80, 0x01, 0xff]);
  });

  it('the main process takes only what it knows', async () => {
    const calls = {};
    const sent = [];
    const db = { getRow: async () => ({ id: 1, name: 'Essai', connection_type: 'network_ip' }), getData: async () => [] };
    registerPrintingHandlers({ handle: (name, work) => { calls[name] = work; } }, db, { hasModule: async () => true });
    const printers = require(path.join(ELECTRON, 'printing', 'printers.cjs'));
    const real = printers.printTicket;
    printers.printTicket = async (_printer, lines, options) => { sent.push({ lines, options }); };
    try {
      await calls['print:receipt'](null, [{ text: 'a', size: 'huge', band: 'yes', part: 'header' }, { sep: true, rule: '<b>' }, { picture, align: 'left' }, { cells: [{ text: 'b', width: 900 }] }],
        { copies: 99, style: { font: 'elegant', size: 'constructor', evil: '}' } });
      expect(sent[0]).toEqual({
        lines: [{ text: 'a', align: 'center', bold: false, big: false }, { sep: true }, { picture, align: 'left' }, { cells: [{ text: 'b', width: 20, align: 'left' }], align: 'center', bold: false, big: false }],
        options: { copies: 3, style: { font: 'elegant' } },
      });
      for (const wrong of [{ ...picture, height: 900 }, { ...picture, width: 4000 }, { ...picture, bits: '"><script>' }, { width: 16, height: 2 }]) {
        await expect((async () => calls['print:receipt'](null, [{ picture: wrong }]))()).rejects.toThrow();
      }
    } finally { printers.printTicket = real; }
  });
});
