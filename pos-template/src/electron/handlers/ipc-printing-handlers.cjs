/**
 * Printing asked from the screens (electron/printing/printJobs.cjs does the work).
 * The screen sends a ticket's lines, never a page: nothing it sends is run or shown as code.
 */

const { tr } = require('../i18n/index.cjs');
const { createPrintJobs } = require('../printing/printJobs.cjs');

const MAX_LINES = 1000;
const text = (value) => (value === undefined || value === null ? undefined : String(value).slice(0, 500));

function cleanLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > MAX_LINES) throw new Error(tr('Ticket illisible'));
  return lines.map((line) => (line?.sep === true ? { sep: true } : {
    ...(line?.label !== undefined || line?.value !== undefined ? { label: text(line.label) ?? '', value: text(line.value) ?? '' } : { text: text(line?.text) ?? '' }),
    align: ['left', 'right'].includes(line?.align) ? line.align : 'center', bold: line?.bold === true, big: line?.big === true,
  }));
}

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
  ipcMain.handle('print:receipt', (_event, lines) => jobs.receipt(cleanLines(lines)));
  ipcMain.handle('print:kitchen-order', (_event, id) => jobs.kitchenAgain(id));
  return jobs;
}

module.exports = { registerPrintingHandlers };
