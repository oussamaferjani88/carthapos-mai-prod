/**
 * Printing on the real POS (posHarness.cjs), with a TCP server as the shop's printer: the owner
 * finds the page in Paramètres, tests the printer, asks for a receipt after each sale, and a
 * sale then prints the receipt and the kitchen's ticket.
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { PASSWORD, clickId, clickText, q, settle } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const sector = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'sector-restaurant.json'), 'utf8'));

let pos;
let printer;
const papers = [];
const paper = async (count) => { for (let i = 0; i < 60 && papers.length < count; i += 1) await settle(1, 50); return papers.map((bytes) => bytes.toString('latin1')); };
let root;

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: sector.sector, modules: sector.modules, layoutDocument: sector.layoutDocument });
  pos.installBridge();
  const api = window.electronAPI;
  await api.createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  await api.authenticateUser('gerant', PASSWORD);
  await api.addFamily('Boissons', 'Test', 'coffee');
  await api.addProduct({ name: 'Café crème', price: 3.5, cost_price: 1, family: 'Boissons', category: 'Boissons', stock: 40, min_stock: 5, unit: 'pièce', manage_stock: true, requires_kitchen: true, preparation_department: 'Cuisine' }, { canCreate: true });
  await api.openShift({ opening_float: 80 });
  printer = net.createServer((socket) => {
    const parts = [];
    socket.on('data', (part) => parts.push(part));
    socket.on('error', () => {});
    socket.on('close', () => { if (parts.length) papers.push(Buffer.concat(parts)); });
  });
  await new Promise((resolve) => { printer.listen(0, '127.0.0.1', resolve); });
  for (const printer_type of ['receipt', 'kitchen']) {
    await api.addPrinter({ name: printer_type, printer_type, connection_type: 'network_ip', ip_address: '127.0.0.1', port: String(printer.address().port) });
  }
  const user = await api.authenticateUser('gerant', PASSWORD);
  localStorage.setItem('pos_auth', 'true');
  localStorage.setItem('pos_user', JSON.stringify(user));
  const App = (await import('../../pos-template/src/App.jsx')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 20 && !q('design-shell'); i += 1) await settle(10, 50);
});

afterAll(async () => {
  if (root) await act(async () => root.unmount());
  await pos?.close();
  printer?.close();
  delete window.electronAPI;
});

it('the settings: the test page comes out, and a switch does not close the page', async () => {
  await clickId('pos-sidebar-nav-settings', 30);
  expect(await clickText(/^Imprimantes et matériel/)).toBe(true);
  for (let i = 0; i < 20 && !q('printer-card'); i += 1) await settle(5, 50);
  await act(async () => { document.querySelector('[aria-label="Imprimer le ticket après chaque vente"]').click(); });
  await settle(20, 20);
  expect(q('printer-settings')).not.toBeNull();
  expect(await clickText(/^Imprimer une page de test/)).toBe(true);
  expect((await paper(1))[0]).toContain('Si vous lisez ceci');
});

it('a sale prints the receipt and the kitchen ticket, both cut', async () => {
  await clickId('pos-sidebar-nav-sales', 30);
  await act(async () => { document.querySelector('[data-testid^="product-card-"]').click(); });
  await settle(10);
  expect(await clickText(/^(Espèces|Encaisser|Payer|Charger)/)).toBe(true);
  expect(await clickId('cash-confirm', 30)).toBe(true);
  const [, ...tickets] = await paper(3);
  expect(tickets).toHaveLength(2);
  const kitchen = tickets.find((ticket) => ticket.includes('CUISINE'));
  const receipt = tickets.find((ticket) => ticket !== kitchen);
  expect(receipt).toContain('3.50 DT');
  expect(kitchen).toContain('1 x Caf');
  expect(kitchen).not.toContain('3.50');
  for (const ticket of tickets) expect(ticket).toContain('\x1dVB');
});
