/**
 * Talking to printers. Network ticket printers listen on a port (9100) and read ESC/POS;
 * USB and other printers are the ones installed in Windows, reached by their Windows name,
 * without any print window.
 */

const { tr } = require('../i18n/index.cjs');
const net = require('net');
const os = require('os');
const { DOTS, isDrawn, needsPicture, paperOf, pictureBytes, ticketBytes, ticketHtml } = require('./ticketText.cjs');

const isNetwork = (printer) => printer.connection_type === 'ethernet' || printer.connection_type === 'network_ip';
const portOf = (value) => { const port = Number.parseInt(value, 10); return port >= 1 && port <= 65535 ? port : 9100; };

/** How long a printer may keep the line open after the last byte. */
const CLOSING_MS = 2000;

/**
 * Opens the printer's port, sends `bytes` (or nothing: a mere test) and waits for the line to
 * close: ticket printers take one connection at a time, the next ticket must find it free.
 */
function sendToNetwork({ host, port, bytes = null, timeoutMs = 4000, connect = net.connect }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let reached = false;
    const socket = connect({ host, port });
    const done = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) { socket.destroy(); reject(Object.assign(error, { reached })); } else resolve();
    };
    const silent = () => done(new Error(reached ? tr('L\'imprimante {host} ne répond plus', { host }) : tr('Imprimante {host}:{port} injoignable : vérifiez qu\'elle est allumée et branchée', { host, port })));
    const timer = setTimeout(silent, timeoutMs);
    let sent = false;
    socket.on('error', () => (sent ? done() : silent()));
    socket.on('close', () => { if (sent) done(); });
    socket.on('connect', () => {
      reached = true;
      if (bytes) {
        socket.end(bytes, () => {
          sent = true;
          setTimeout(() => { socket.destroy(); done(); }, CLOSING_MS).unref?.();
        });
      }
      else { socket.end(); done(); }
    });
  });
}

/** Runs `work` on a hidden page showing the ticket. */
async function withPage(html, size, offscreen, work) {
  const { BrowserWindow } = require('electron');
  const page = new BrowserWindow({ show: false, ...size, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen } });
  try {
    await page.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
    const height = await page.webContents.executeJavaScript('Math.ceil(document.body.getBoundingClientRect().height)');
    return await work(page, height);
  } finally {
    if (!page.isDestroyed()) page.destroy();
  }
}

const MICRONS_PER_PX = 25400 / 96;
/** The options of a print without a window: the paper is as long as the ticket. */
const printOptions = (deviceName, paperWidth, heightPx, copies = 1) => ({
  silent: true, deviceName, copies, printBackground: true, color: false, margins: { marginType: 'none' },
  pageSize: { width: paperOf(paperWidth) * 1000, height: Math.ceil((heightPx + 24) * MICRONS_PER_PX) },
});

function sendToWindows({ deviceName, lines, paperWidth, copies, style, timeoutMs = 30000 }) {
  return withPage(ticketHtml(lines, { paperWidth, style }), { width: 400, height: 600 }, false, (page, height) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(tr('Windows n\'a pas répondu pour « {deviceName} »', { deviceName }))), timeoutMs);
    page.webContents.print(printOptions(deviceName, paperWidth, height, copies), (ok, reason) => {
      clearTimeout(timer);
      if (ok) resolve();
      else reject(new Error(tr('Windows n\'a pas pu imprimer sur « {deviceName} »{v}', { deviceName, v: reason ? ` (${reason})` : '' })));
    });
  }));
}

/**
 * Puts the logo and the codes back dot for dot where the page shows them: smoothed by the screen,
 * the thin bars of a barcode would run into each other.
 */
function pastePictures(lines, places, { width, height, dots }) {
  lines.filter((line) => line.picture).forEach(({ picture }, index) => {
    if (!places[index]) return;
    const [left, top] = places[index].map(Math.round);
    const bytes = Buffer.from(picture.bits, 'base64');
    const perRow = Math.ceil(picture.width / 8);
    for (let y = 0; y < picture.height; y++) for (let x = -1; x <= picture.width; x++) {
      if (left + x < 0 || left + x >= width || top + y >= height) continue;
      dots[(top + y) * width + left + x] = x < 0 || x === picture.width ? 0 : (bytes[y * perRow + (x >> 3)] >> (7 - (x & 7))) & 1;
    }
  });
}

/** The ticket drawn as dots: a designed font, or letters the printer does not have. */
function drawTicket(lines, paperWidth, style) {
  const width = DOTS[paperOf(paperWidth)];
  return withPage(ticketHtml(lines, { paperWidth, dots: true, style }), { width, height: 400 }, true, async (page, asked) => {
    const height = Math.min(asked + 8, 8000);
    page.setContentSize(width, height);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const places = await page.webContents.executeJavaScript('[...document.images].map((image) => { const box = image.getBoundingClientRect(); return [box.left, box.top]; })');
    let image = await page.webContents.capturePage();
    if (image.getSize().width !== width) image = image.resize({ width, quality: 'best' });
    const size = image.getSize();
    const pixels = image.toBitmap(); // blue, green, red, alpha
    const dots = new Uint8Array(size.width * size.height);
    for (let index = 0; index < dots.length; index++) {
      dots[index] = pixels[index * 4] * 0.11 + pixels[index * 4 + 1] * 0.59 + pixels[index * 4 + 2] * 0.3 < 150 ? 1 : 0;
    }
    pastePictures(lines, places, { width: size.width, height: size.height, dots });
    return { width: size.width, height: size.height, dots };
  });
}

/** Printers installed in Windows; the ones that make files or faxes come last. */
async function windowsPrinters() {
  const { BrowserWindow } = require('electron');
  const [open] = BrowserWindow.getAllWindows().filter((window) => !window.isDestroyed());
  if (!open) return [];
  const list = await open.webContents.getPrintersAsync();
  return list.map((printer) => ({
    deviceName: printer.name, name: printer.displayName || printer.name,
    virtual: /pdf|xps|onenote|\bfax\b|anydesk|rustdesk|teamviewer/i.test(printer.name),
  })).sort((a, b) => a.virtual - b.virtual || a.name.localeCompare(b.name, 'fr'));
}

/** Looks for ticket printers (port 9100) on the shop's own network. */
async function scanNetwork({ interfaces = os.networkInterfaces(), port = 9100, timeoutMs = 500, connect } = {}) {
  const own = Object.values(interfaces).flat().filter((one) => one && one.family === 'IPv4' && !one.internal && /^(10|172\.(1[6-9]|2\d|3[01])|192\.168)\./.test(one.address));
  const taken = new Set(own.map((one) => one.address));
  const hosts = [...new Set(own.map((one) => one.address.split('.').slice(0, 3).join('.')))].slice(0, 3)
    .flatMap((net24) => Array.from({ length: 254 }, (_, index) => `${net24}.${index + 1}`)).filter((host) => !taken.has(host));
  const found = [];
  const next = async () => {
    for (let host = hosts.shift(); host; host = hosts.shift()) {
      await sendToNetwork({ host, port, timeoutMs, ...(connect ? { connect } : {}) }).then(() => found.push({ ip_address: host, port: String(port) }), () => {});
    }
  };
  await Promise.all(Array.from({ length: 64 }, next));
  return found.sort((a, b) => a.ip_address.localeCompare(b.ip_address, undefined, { numeric: true }));
}

/** The Windows printer a configured one stands for. */
async function deviceOf(printer, list = windowsPrinters) {
  const wanted = printer.device_name || printer.name;
  const found = (await list()).find((one) => one.deviceName === wanted);
  if (found) return found.deviceName;
  throw new Error(printer.device_name ? tr('Windows ne trouve plus l\'imprimante « {wanted} »', { wanted }) : tr('Choisissez l\'imprimante Windows de « {name} » dans Paramètres, Imprimantes et matériel', { name: printer.name }));
}

/** Throws unless the printer can be reached. */
async function checkPrinter(printer) {
  if (!isNetwork(printer)) return deviceOf(printer);
  if (!printer.ip_address) throw new Error(tr('L\'adresse IP de l\'imprimante manque'));
  return sendToNetwork({ host: printer.ip_address, port: portOf(printer.port) });
}

/** Prints a ticket on a configured printer. */
async function printTicket(printer, lines, { copies = 1, style } = {}) {
  const paperWidth = printer.paper_width;
  if (!isNetwork(printer)) return sendToWindows({ deviceName: await deviceOf(printer), lines, paperWidth, copies, style });
  if (!printer.ip_address) throw new Error(tr('L\'adresse IP de l\'imprimante manque'));
  const cut = Number(printer.auto_cut) !== 0;
  const encoding = printer.character_encoding;
  const drawn = isDrawn(style) || needsPicture(lines, encoding) ? await drawTicket(lines, paperWidth, style) : null;
  const one = drawn ? pictureBytes(drawn, { cut }) : ticketBytes(lines, { cut, paperWidth, encoding, style });
  const bytes = Buffer.concat(Array(copies).fill(one));
  return sendToNetwork({ host: printer.ip_address, port: portOf(printer.port), bytes, timeoutMs: 10000 });
}

module.exports = { isNetwork, pastePictures, sendToNetwork, sendToWindows, printOptions, drawTicket, windowsPrinters, scanNetwork, checkPrinter, printTicket };
