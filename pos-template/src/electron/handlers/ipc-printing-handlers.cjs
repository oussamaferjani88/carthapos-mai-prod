/**
 * Printing asked from the screens (electron/printing/printJobs.cjs does the work).
 * The screen sends a ticket's lines, never a page: nothing it sends is run or shown as code.
 */

const { tr } = require('../i18n/index.cjs');
const { createPrintJobs } = require('../printing/printJobs.cjs');
const { FONTS, RULES, SIZES, SPACINGS } = require('../printing/ticketPage.cjs');

const MAX_LINES = 1000;
const text = (value) => (value === undefined || value === null ? undefined : String(value).slice(0, 500));

const oneOf = (list, value) => (list.includes(value) ? value : undefined);
const alignOf = (value) => oneOf(['left', 'right'], value) || 'center';

/** Dots drawn by the screen (logo, codes): their size must be the one they say. */
function cleanPicture(picture) {
  const { width, height } = picture;
  const bits = String(picture.bits ?? '');
  const bytes = Math.ceil(width / 8) * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || width > 384 || height < 1 || height > 1200
    || bits.length !== Math.ceil(bytes / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(bits)) throw new Error(tr('Ticket illisible'));
  return { width, height, bits };
}

function cleanLine(line) {
  if (line?.sep === true) return { sep: true, ...(oneOf(RULES, line.rule) ? { rule: line.rule } : {}) };
  if (line?.space === true) return { space: true };
  if (line?.picture) return { picture: cleanPicture(line.picture), align: alignOf(line.align) };
  const size = oneOf(['s', 'l', 'xl'], line?.size);
  const look = { align: alignOf(line?.align), bold: line?.bold === true, big: line?.big === true, ...(size ? { size } : {}), ...(line?.band === true ? { band: true } : {}), ...(line?.frame === true ? { frame: true } : {}) };
  if (Array.isArray(line?.cells)) return { ...look, cells: line.cells.slice(0, 6).map((cell) => ({ text: text(cell?.text) ?? '', width: Math.min(20, Math.max(0, Math.round(Number(cell?.width)) || 0)), align: cell?.align === 'right' ? 'right' : 'left' })) };
  if (line?.label !== undefined || line?.value !== undefined) return { ...look, label: text(line.label) ?? '', value: text(line.value) ?? '' };
  return { ...look, text: text(line?.text) ?? '' };
}

function cleanLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > MAX_LINES) throw new Error(tr('Ticket illisible'));
  return lines.map(cleanLine);
}

/** How the owner wants tickets to look, and how many come out. */
const cleanOptions = (options) => ({
  copies: Math.min(3, Math.max(1, Math.round(Number(options?.copies)) || 1)),
  style: Object.fromEntries(Object.entries({ font: FONTS, size: SIZES, spacing: SPACINGS }).filter(([key, known]) => Object.hasOwn(known, options?.style?.[key])).map(([key]) => [key, options.style[key]])),
});

function registerPrintingHandlers(ipcMain, databaseManager, { hasModule, getMainWindow = () => null }) {
  const jobs = createPrintJobs({
    db: databaseManager,
    hasModule,
    notify: (failure) => {
      const window = getMainWindow();
      if (window && !window.isDestroyed()) window.webContents.send('print:failed', failure);
    },
  });
  // The kitchen's tickets are written in several places, all with the database at hand.
  databaseManager.printJobs = jobs;
  ipcMain.handle('print:receipt', (_event, lines, options) => jobs.receipt(cleanLines(lines), cleanOptions(options)));
  ipcMain.handle('print:kitchen-order', (_event, id) => jobs.kitchenAgain(id));
  return jobs;
}

module.exports = { registerPrintingHandlers };
