/**
 * Paying with the till closed, on the real POS (posHarness.cjs): the sale screen offers to
 * open the till, then the payment goes on. A colleague's open till does not count as one's
 * own: the Caisse page says whose it is and still offers to open one's own.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { PASSWORD, buttons, clickId, clickText, q, settle, text } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const sector = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'sector-restaurant.json'), 'utf8'));

let pos;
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
  await api.addProduct({ name: 'Café crème', price: 3.5, cost_price: 1, family: 'Boissons', category: 'Boissons', stock: 40, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true });
  await api.addUser({ username: 'sami', password: PASSWORD, full_name: 'Sami Caissier', role: 'cashier' });
  await api.authenticateUser('sami', PASSWORD);
  await api.openShift({ opening_float: 80 });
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
  delete window.electronAPI;
});

it("the Caisse page: a colleague's till is named, and one's own can be opened", async () => {
  await clickId('pos-sidebar-nav-caisse', 30);
  expect(q('other-user-till')?.textContent).toContain('Sami Caissier');
  expect(buttons()).toContain('Ouvrir ma caisse');
});

it('the sale screen: paying offers to open the till, and the sale is recorded on it', async () => {
  await clickId('pos-sidebar-nav-sales', 30);
  await act(async () => { document.querySelector('[data-testid^="product-card-"]').click(); });
  await settle(10);
  expect(await clickText(/^(Espèces|Encaisser|Payer|Charger)/)).toBe(true);
  expect(q('open-register-dialog'), text().slice(0, 300)).not.toBeNull();
  expect(await clickId('open-register-confirm', 30)).toBe(true);
  expect(q('open-register-dialog')).toBeNull();
  expect(q('cash-dialog')).not.toBeNull();
  expect(await clickId('cash-confirm', 30)).toBe(true);
  expect((await window.electronAPI.getSales()).length).toBe(1);
  expect(await window.electronAPI.getActiveShift()).toEqual(expect.objectContaining({ mine: true, user_name: 'Gérant Test', cash_sales: 3.5 }));
});
