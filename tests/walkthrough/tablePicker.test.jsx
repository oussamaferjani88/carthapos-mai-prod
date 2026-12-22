/**
 * Choosing a table on the sale screen, on the real POS (posHarness.cjs, real SQLite):
 * one touch gives a free table the order, a busy one opens its order, a free one moves it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { PASSWORD, clickId, clickText, q, settle } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const model = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'model-comptoir.json'), 'utf8'));

let pos;
let root;
const api = () => window.electronAPI;
const orders = async () => Object.fromEntries((await api().posHeldTickets()).map((ticket) => [ticket.tableNumber, ticket.lines.reduce((sum, line) => sum + line.quantity, 0)]));
const statuses = async () => (await api().getTables()).map((table) => table.status);
const addProduct = async () => { await act(async () => { document.querySelector('[data-testid^="product-card-"]').click(); }); await settle(4); };
const pick = async (name) => { await clickId('comptoir-table', 12); expect(await clickId(`floor-table-${name}`, 12)).toBe(true); };
const save = () => clickText(/En attente|Mettre en attente|^Attente/);

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: 'restaurant', modules: [...new Set([...model.modules, 'tables', 'kitchen'])], layoutDocument: model.layoutDocument });
  pos.installBridge();
  await api().createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await api().authenticateUser('gerant', PASSWORD);
  await api().addFamily('Boissons', 'Test', 'coffee');
  await api().addProduct({ name: 'Café crème', price: 3.5, cost_price: 1, family: 'Boissons', category: 'Boissons', stock: 40, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true });
  for (const table_number of ['T1', 'T2', 'T3']) await api().addTable({ table_number, capacity: 4, zone: 'Salle', shape: 'square' });
  await api().openShift({ opening_float: 50 });
  localStorage.setItem('pos_auth', 'true');
  localStorage.setItem('pos_user', JSON.stringify(user));
  const App = (await import('../../pos-template/src/App.jsx')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 20 && !q('design-shell'); i += 1) await settle(10, 50);
  await clickId('pos-sidebar-nav-sales', 30);
});

afterAll(async () => {
  if (root) await act(async () => root.unmount());
  await pos?.close();
  delete window.electronAPI;
});

it('a free table takes the order; a busy one gets the new articles; its order moves to a free one', async () => {
  await addProduct();
  await pick('T1');
  expect(q('comptoir-table').textContent).toContain('T1');
  expect(await save()).toBe(true);
  expect([await orders(), await statuses()]).toEqual([{ T1: 1 }, ['occupied', 'available', 'available']]);

  await addProduct();
  await pick('T1'); // busy: opened, with the new article on it
  expect(await save()).toBe(true);
  expect(await orders()).toEqual({ T1: 2 });

  await pick('T1');
  await pick('T3'); // its order is on screen: moved
  expect(await save()).toBe(true);
  expect([await orders(), await statuses()]).toEqual([{ T3: 2 }, ['available', 'available', 'occupied']]);
});
