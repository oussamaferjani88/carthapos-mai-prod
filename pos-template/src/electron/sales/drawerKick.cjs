'use strict';

/**
 * Opening the cash drawer.
 *
 * A till drawer is wired to the receipt printer and opens when the printer receives the
 * ESC/POS "drawer kick" pulse (ESC p m t1 t2). For a network printer (Settings →
 * Matériel, connection Ethernet / IP, port 9100 by default) the POS sends that pulse
 * itself. A USB or Windows printer is driven by its Windows driver: the drawer opens
 * when the driver is set to open it on print ("open cash drawer"), which the receipt
 * print triggers; there is no pulse the POS can send to it without a raw-print module.
 */

const { tr } = require('../i18n/index.cjs');
const net = require('net');

/** ESC p 0 25 250: pin 2, 50 ms on, 500 ms off (the common default). */
const KICK = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);
const TIMEOUT_MS = 3000;

/** Sends the pulse to host:port; resolves when sent, rejects on error or timeout. */
function kickNetworkDrawer({ host, port = 9100, timeoutMs = TIMEOUT_MS, connect = net.createConnection }) {
  return new Promise((resolve, reject) => {
    const portNumber = Number(port) || 9100;
    let settled = false;
    const done = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    const socket = connect({ host, port: portNumber });
    const timer = setTimeout(() => done(new Error(tr('Imprimante {host}:{portNumber} injoignable', { host, portNumber }))), timeoutMs);
    socket.on('error', (error) => done(error));
    socket.on('connect', () => {
      socket.write(KICK, (error) => {
        if (error) done(error);
        else socket.end(() => done());
      });
    });
  });
}

/** The printer the drawer hangs on: the default enabled receipt printer, else the first enabled one. */
const DRAWER_PRINTER_SQL = `SELECT * FROM printer_configs
  WHERE is_enabled = 1 AND printer_type = 'receipt'
  ORDER BY is_default DESC, id ASC LIMIT 1`;

/**
 * Opens the drawer through that printer. Returns { success, method, message }:
 * method 'network' (pulse sent), 'driver' (USB/Windows: opened by the driver on print),
 * or 'none' (no receipt printer configured).
 */
async function openDrawer(getPrinter, kick = kickNetworkDrawer) {
  const printer = await getPrinter(DRAWER_PRINTER_SQL);
  if (!printer) return { success: true, method: 'none', message: tr('Aucune imprimante de reçus configurée') };
  const network = printer.connection_type === 'ethernet' || printer.connection_type === 'network_ip';
  if (!network) return { success: true, method: 'driver', message: tr('Tiroir ouvert par le pilote de l\'imprimante à l\'impression') };
  if (!printer.ip_address) return { success: false, method: 'network', message: tr('Adresse IP de l\'imprimante non configurée') };
  try {
    await kick({ host: printer.ip_address, port: printer.port });
    return { success: true, method: 'network', message: tr('Tiroir ouvert') };
  } catch (error) {
    return { success: false, method: 'network', message: error.message };
  }
}

module.exports = { KICK, kickNetworkDrawer, openDrawer, DRAWER_PRINTER_SQL };
