/**
 * Recipes, batches and the scale's number on the real POS (posHarness.cjs, real SQLite): what the
 * owner types on the pages is what the next sale takes off the shelf.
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
const field = (id) => document.getElementById(id);
const type = async (element, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(6);
};
const pick = async (label) => {
  const option = [...document.querySelectorAll('[role="dialog"] li button')].find((button) => button.textContent.startsWith(label));
  await act(async () => { option.click(); });
  await settle(6);
};
const tile = (name) => [...document.querySelectorAll('[data-testid^="product-card-"]')].find((card) => card.textContent.includes(name));
const sell = async (name) => {
  await clickId('pos-sidebar-nav-sales', 40);
  await act(async () => { tile(name).click(); });
  await settle(4);
  if (!(await clickText(/^Espèces/))) await clickText(/Encaisser|Payer/);
  await clickId('cash-quick-0', 4);
  await clickId('cash-confirm', 25);
  const paid = Boolean(q('receipt-dialog'));
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await settle(6);
  return paid;
};
const stock = async (name) => (await api().posStockList()).find((product) => product.name === name).stock;
const day = (offset) => { const date = new Date(Date.now() + offset * 86400000); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: 'restaurant', modules: [...new Set([...model.modules, 'production', 'serial-batch', 'suppliers'])], layoutDocument: model.layoutDocument });
  pos.installBridge();
  await api().createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await api().authenticateUser('gerant', PASSWORD);
  for (const [name, price, units] of [['Pizza', 12, 0], ['Pain', 1, 0], ['Yaourt', 2, 5]]) {
    await api().addFamily(`${name}s`, 'Test', 'coffee');
    await api().addProduct({ name, price, cost_price: 1, family: `${name}s`, category: `${name}s`, stock: units, min_stock: 0, unit: 'pièce', manage_stock: true }, { canCreate: true });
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

it('a recipe is written with its ingredient created on the way, in grams', async () => {
  await clickId('pos-sidebar-nav-production', 40);
  expect(text()).toContain("Aucune recette pour l'instant");
  await clickId('recipe-add', 10);
  await type(q('recipe-product'), 'piz');
  await pick('Pizza');
  await type(q('recipe-ingredient'), 'Farine');
  await clickId('recipe-ingredient-create', 10);
  expect(field('ingredient-name').value).toBe('Farine');
  await type(field('ingredient-cost'), '2,00');
  await type(field('ingredient-stock'), '3');
  await clickId('ingredient-dialog-save', 30);
  await clickId('recipe-dialog-save', 10);
  expect(q('recipe-dialog').textContent).toContain('Indiquez la quantité de « Farine »');
  await type(document.querySelector('[aria-label="Quantité de Farine"]'), '250');
  expect(q('recipe-cost').textContent).toContain('marge 96 %');
  await clickId('recipe-dialog-save', 40);
  expect(q('recipe-row').textContent).toMatch(/Farine 250 g.*De quoi en faire 12/);
});

it('selling the dish takes the flour; the flour is not at the till', async () => {
  expect(await sell('Pizza')).toBe(true);
  expect(await stock('Farine')).toBe(2.75);
  expect(tile('Farine')).toBeUndefined();
});

it('bread is baked, short of flour is said, a loss is noted', async () => {
  const flour = (await api().productionList()).products.find((product) => product.name === 'Farine');
  const bread = (await api().productionList()).products.find((product) => product.name === 'Pain');
  await api().productionRecipeSave({ productId: bread.id, mode: 'batch', made: 10, items: [{ productId: flour.id, quantity: 2 }] });
  await clickId('pos-sidebar-nav-production', 40);
  await clickText(/^Produire$/, 10);
  await type(field('make-quantity'), '20');
  await clickId('make-dialog-save', 20);
  expect(q('make-short').textContent).toContain('Farine : il faut 4.000 kg, il reste 2.750 kg');
  await type(field('make-quantity'), '10');
  await type(field('make-date'), day(1));
  await clickId('make-dialog-save', 40);
  expect([await stock('Pain'), await stock('Farine')]).toEqual([10, 0.75]);
  await clickId('loss-add', 10);
  await type(q('loss-product'), 'pain');
  await pick('Pain');
  await type(field('loss-quantity'), '3');
  await clickId('loss-dialog-save', 40);
  expect(await stock('Pain')).toBe(7);
  await clickText(/^Fournées et pertes/, 10);
  expect(text()).toMatch(/Perte−3.*Fournée\+10/s);
});

it('the batch of bread is on « Lots et dates »; an expired one cannot be sold, then leaves', async () => {
  await clickId('pos-sidebar-nav-inventory', 40);
  expect(await clickId('stock-action-batches', 40) || await clickText(/Lots et dates/, 40)).toBe(true);
  expect(q('batch-row').textContent).toMatch(/Pain.*Périme demain.*7/);
  await clickId('batch-add', 20);
  await type(document.querySelector('[aria-label="Produit"]'), 'yao');
  await pick('Yaourt');
  await type(field('batch-number'), 'Y1');
  await type(field('batch-date'), day(-2));
  await type(field('batch-quantity'), '5');
  await clickId('batch-save', 40);
  expect(q('batch-row').textContent).toMatch(/Yaourt.*Périmé depuis 2 jours.*5/);

  await clickId('pos-sidebar-nav-sales', 40);
  expect((await api().posCatalog()).products.find((product) => product.name === 'Yaourt').stock).toBe(0);

  await clickId('pos-sidebar-nav-inventory', 40);
  if (!q('batches')) await clickText(/Lots et dates/, 40);
  await clickText(/^Retirer$/, 10);
  await clickId('batch-remove', 40);
  expect(await stock('Yaourt')).toBe(0);
  await clickId('batch-trace', 10);
  await type(document.querySelector('[aria-label="Numéro de lot"]'), 'y1');
  await clickText(/^Chercher$/, 20);
  expect(q('trace-batch').textContent).toContain('Aucune vente de ce lot');
});
