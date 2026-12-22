/**
 * Promotions on the real POS (posHarness.cjs, real SQLite): the owner makes offers, the
 * ticket takes them by itself, a code is typed at the till, the receipt says it all.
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
const tile = (name) => [...document.querySelectorAll('[data-testid^="product-card-"]')].find((card) => card.textContent.includes(name));
const add = async (name) => { await act(async () => { tile(name).click(); }); await settle(4); };
const payCash = async () => {
  if (!(await clickText(/^Espèces/))) await clickText(/Encaisser|Payer/);
  await clickId('cash-quick-0', 4);
  expect(await clickId('cash-confirm', 25)).toBe(true);
  const said = q('receipt-dialog')?.textContent ?? '';
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await settle(6);
  return said;
};

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: 'retail', modules: [...new Set([...model.modules, 'promotions'])], layoutDocument: model.layoutDocument });
  pos.installBridge();
  await api().createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await api().authenticateUser('gerant', PASSWORD);
  for (const [name, price, family] of [['Chemise', 40, 'Hauts'], ['Tasse', 10, 'Maison']]) {
    await api().addFamily(family, 'Test', 'coffee');
    await api().addProduct({ name, price, cost_price: 1, family, category: family, stock: 40, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true });
  }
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

it('the owner makes three offers without writing a name', async () => {
  await clickId('pos-sidebar-nav-promotions', 40);
  expect(text()).toContain("Aucune promotion pour l'instant");

  await clickId('promotion-add', 10);
  await clickId('promotion-save', 10);
  expect(q('promotion-dialog').textContent).toContain('Donnez un nom à la promotion');
  await type(field('promo-percent'), '20');
  await clickId('choice-family');
  await act(async () => { q('promotion-targets').querySelector('button[role="checkbox"]').click(); }); // Hauts
  expect(q('promotion-dialog').textContent).toContain('1 famille');
  await clickId('promotion-save', 25);

  await clickId('promotion-add', 10);
  await clickId('choice-free');
  await type(field('promo-buy'), '3');
  await clickId('choice-product');
  await type(q('promotion-dialog').querySelector('input[placeholder="Chercher un produit…"]'), 'Tas');
  await act(async () => { q('promotion-targets').querySelector('button[role="checkbox"]').click(); });
  await clickId('promotion-save', 25);

  await clickId('promotion-add', 10);
  await clickId('choice-ticket');
  await clickId('choice-money-off');
  await type(field('promo-amount'), '5');
  await clickId('promotion-with-code');
  await type(field('promo-code'), 'bienvenue');
  await type(field('promo-uses'), '1');
  await clickId('promotion-save', 25);

  const rows = [...document.querySelectorAll('[data-testid="promotion-row"]')].map((row) => row.textContent);
  expect(rows).toHaveLength(3);
  expect(rows[2]).toMatch(/20 % de remise.*En cours.*Hauts.*Tout le temps/);
  expect(rows[1]).toMatch(/3 articles pour le prix de 2.*Tasse/);
  expect(rows[0]).toMatch(/Code BIENVENUE.*Tout le ticket.*0 \/ 1 ticket/);
});

it('the ticket takes them by itself, and the code when it is typed', async () => {
  await clickId('pos-sidebar-nav-sales', 40);
  expect(tile('Chemise').textContent).toContain('−20 %');
  expect(tile('Tasse').textContent).toContain('3 = 2');
  await add('Chemise');
  expect(q('offer-bar').textContent).toMatch(/20 % de remise−8\.00/);
  await add('Tasse');
  await add('Tasse');
  expect(q('offer-amount').textContent).toContain('8.00');
  await add('Tasse');
  expect(q('offer-amount').textContent).toContain('18.00');

  await clickId('coupon-open', 10);
  await type(q('coupon-code'), 'noel');
  await clickId('coupon-use', 15);
  expect(q('coupon-dialog').textContent).toContain("Le code « NOEL » n'existe pas");
  await type(q('coupon-code'), 'Bienvenue');
  await clickId('coupon-use', 15);
  expect(q('coupon-dialog')).toBeNull();
  expect(q('offer-amount').textContent).toContain('23.00');

  const receipt = await payCash();
  expect(receipt).toMatch(/20 % de remise−8\.00/);
  expect(receipt).toMatch(/3 articles pour le prix de 2−10\.00/);
  expect(receipt).toMatch(/5\.00 DT sur le ticket−5\.00/);
  expect(receipt).not.toContain('Remise−');
  const [sale] = await api().getSales();
  expect([sale.total, sale.discount]).toEqual([47, 23]);
  expect(q('coupon-clear')).toBeNull(); // the next customer has no code

  await add('Chemise');
  await clickId('coupon-open', 10);
  await type(q('coupon-code'), 'BIENVENUE');
  await clickId('coupon-use', 15);
  expect(q('coupon-dialog').textContent).toContain('a déjà été utilisé');
  await clickText(/^Annuler$/);
  await payCash();
});

it('the page says what they cost, and stops one', async () => {
  await clickId('pos-sidebar-nav-promotions', 40);
  expect(text()).toMatch(/Remises données31\.00/);
  const first = document.querySelectorAll('[data-testid="promotion-row"]')[0];
  expect(first.textContent).toContain('Épuisée');
  await act(async () => { document.querySelectorAll('[data-testid="promotion-row"]')[2].querySelector('[role="switch"]').click(); });
  await settle(20);
  await clickId('pos-sidebar-nav-sales', 40);
  await add('Chemise');
  expect(q('offer-bar').textContent).toContain('Aucune promotion');
  window.location.hash = '#/';
});
