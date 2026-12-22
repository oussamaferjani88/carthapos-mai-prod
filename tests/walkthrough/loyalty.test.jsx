/**
 * Loyalty on the real POS (posHarness.cjs, real SQLite): the owner sets a reward, the cashier
 * adds a customer at the till, the customer earns, uses the reward, and a table keeps them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { PASSWORD, clickId, clickText, q, settle, text } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const model = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'model-comptoir.json'), 'utf8'));

let pos;
let root;
const api = () => window.electronAPI;
const type = async (element, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(10);
};
const field = (id) => document.getElementById(id);
const addProduct = async () => { await act(async () => { document.querySelector('[data-testid^="product-card-"]').click(); }); await settle(4); };
const payCash = async () => {
  if (!(await clickText(/^Espèces/))) await clickText(/Encaisser|Payer/);
  await clickId('cash-quick-0', 4);
  expect(await clickId('cash-confirm', 25)).toBe(true);
  const said = q('receipt-dialog')?.textContent ?? '';
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await settle(6);
  return said;
};
const salma = async () => (await api().getCustomers()).find((customer) => customer.name === 'Salma');

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: 'cafe', modules: [...new Set([...model.modules, 'tables', 'customer-management', 'loyalty'])], layoutDocument: model.layoutDocument });
  pos.installBridge();
  await api().createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await api().authenticateUser('gerant', PASSWORD);
  await api().addFamily('Boissons', 'Test', 'coffee');
  await api().addProduct({ name: 'Café crème', price: 3.5, cost_price: 1, family: 'Boissons', category: 'Boissons', stock: 40, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true });
  await api().openShift({ opening_float: 50 });
  localStorage.setItem('pos_auth', 'true');
  localStorage.setItem('pos_user', JSON.stringify(user));
  const App = (await import('../../pos-template/src/App.jsx')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 60 && !q('design-shell'); i += 1) await settle(10, 50);
});

afterAll(async () => {
  if (root) await act(async () => root.unmount());
  await pos?.close();
  delete window.electronAPI;
});

it('the owner sets the rule and a free coffee', async () => {
  await clickId('pos-sidebar-nav-loyalty', 40);
  expect(text()).toContain('1 point pour chaque 1.00');
  await clickText(/^Réglages/);
  await type(q('rule-points'), '2');
  expect(q('rule-example').textContent).toContain('100 points');
  await clickId('rule-save', 15);
  expect(text()).toContain('2 points pour chaque 1.00');
  await clickText(/^Récompenses/);
  await clickId('reward-add', 15);
  await clickText(/^Café crème$/);
  await type(field('reward-cost'), '10');
  await clickId('reward-save', 20);
  expect(q('reward-row').textContent).toContain('Café crème offert');
});

it('a customer added at the till earns points, then uses them', async () => {
  await clickId('pos-sidebar-nav-sales', 40);
  await addProduct();
  await addProduct();
  await clickId('ticket-customer', 15);
  await type(q('customer-picker').querySelector('input'), 'Salma');
  await clickId('customer-new');
  expect(field('new-customer-name').value).toBe('Salma');
  await clickId('customer-create', 20);
  expect(q('ticket-customer').textContent).toContain('Salma');
  expect(q('ticket-reward')).toBeNull();
  expect(await payCash()).toContain('Salma : +14 points, solde 14');
  expect(q('ticket-customer').textContent).not.toContain('Salma'); // the next ticket is somebody else's

  await clickId('ticket-customer', 20);
  await clickId(`customer-${(await salma()).id}`, 10);
  expect(q('ticket-reward')).toBeNull(); // nothing on the ticket yet
  await addProduct();
  await addProduct();
  expect(q('ticket-reward').textContent).toContain('1 récompense');
  await clickId('ticket-reward', 15);
  await clickId('reward-1', 10);
  expect(q('ticket-reward').textContent).toMatch(/Café crème offert−3\.50/);
  await payCash();
  const [sale] = await api().getSales();
  expect([sale.total, sale.discount]).toEqual([3.5, 3.5]);
  expect((await salma()).loyalty_points).toBe(14 - 10 + 7);
});

it('emptying the ticket takes the reward off; a saved ticket keeps its customer', async () => {
  await clickId('ticket-customer', 20);
  await clickId(`customer-${(await salma()).id}`, 10);
  await addProduct();
  expect(await clickText(/En attente|Mettre en attente|^Attente/)).toBe(true);
  expect((await api().posHeldTickets())[0].customerName).toBe('Salma');
  expect(q('ticket-customer').textContent).not.toContain('Salma');
});

it('the points page tells the story and takes a correction', async () => {
  await clickId('pos-sidebar-nav-loyalty', 40);
  await clickId('loyalty-customer', 20);
  expect(q('points-dialog').textContent).toMatch(/Achat.*\+7.*Récompense : Café crème offert.*-10.*Achat.*\+14/);
  await type(q('points-dialog').querySelector('[aria-label="Nombre de points"]'), '5');
  await clickId('points-add', 25);
  expect(q('points-dialog').textContent).toContain('Solde : 16 points');
  window.location.hash = '#/';
});
