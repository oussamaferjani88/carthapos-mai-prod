/**
 * Every model of the editor SELLS: the café's design drawn in each model (fixtures
 * model-<id>.json, written from the editor's own code), on the real POS. For each one the
 * till is opened, a product is tapped and paid in cash, another is paid by card, and the
 * database must hold both sales with their payment method.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PASSWORD, clickId, clickText, errors, q, settle } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');

const FIXTURES = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'fixtures');
const MODELS = fs.readdirSync(FIXTURES).filter((f) => /^model-.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8')));
const ONLY = process.env.WALK_MODEL;
// A real shop has a logo, and a heavy one once cost it the whole design at delivery.
const LOGO = `data:image/png;base64,${Buffer.alloc(580000, 7).toString('base64')}`;
for (const { layoutDocument } of MODELS) layoutDocument.tokens.business.logo = LOGO;

/** The button that pays the ticket, per ticket style. */
const PAY = ['cash-pad-pay', 'cart-pay', 'ticket-charge', 'order-pay', 'minimal-pay'];

/** Pay the ticket on screen with `method`; false when the model offers no way to. */
async function pay(method) {
  for (const id of [`comptoir-pay-${method}`, ...(method === 'card' ? ['cart-pay-card', 'order-pay-card'] : [])]) if (q(id)) return clickId(id);
  const choice = document.querySelector(`[data-testid$="-method-${method}"]`);
  if (choice) await clickId(choice.dataset.testid, 5);
  else if (method !== 'cash') return false;
  for (const id of PAY) if (q(id)) return clickId(id);
  return false;
}

let App;

for (const fixture of MODELS) {
  (!ONLY || ONLY === fixture.model ? describe : describe.skip)(`model ${fixture.model}`, () => {
    let pos;
    let host;
    let root;

    beforeAll(async () => {
      localStorage.clear();
      window.location.hash = '#/';
      pos = await bootPos({ sector: 'cafe', modules: fixture.modules, layoutDocument: fixture.layoutDocument, businessName: `Modele ${fixture.model}` });
      const api = pos.installBridge();
      if (!App) App = (await import('../../pos-template/src/App.jsx')).default;
      await api.createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gerant Test', email: 'gerant@example.test' });
      const user = await api.authenticateUser('gerant', PASSWORD);
      localStorage.setItem('pos_auth', 'true');
      localStorage.setItem('pos_user', JSON.stringify(user));
      host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => { root.render(<App />); });
      for (let i = 0; i < 20 && !q('design-shell'); i += 1) await settle(10, 50);
      await api.addFamily('Boissons', 'Test', 'coffee');
      for (const [name, price] of [['Espresso', 2], ['Citronnade', 3.8]]) {
        await api.addProduct({ name, price, cost_price: 1, family: 'Boissons', category: 'Boissons', stock: 30, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true });
      }
      await clickId('pos-sidebar-nav-caisse', 30);
      await clickText(/^Ouvrir la caisse$/);
      await clickText(/^Ouvrir$/);
    });

    afterAll(async () => {
      if (root) await act(async () => root.unmount());
      host?.remove();
      await pos?.close();
      delete window.electronAPI;
    });

    it('a new ticket belongs to no table until one is chosen', async () => {
      await clickId('pos-sidebar-nav-sales', 30);
      expect(document.body.textContent).not.toMatch(/Table 12/);
    });

    it.each(['cash', 'card'])('sells and is paid by %s', async (method) => {
      const api = window.electronAPI;
      const before = (await api.getSales()).length;
      errors.length = 0;
      await clickId('pos-sidebar-nav-sales', 30);
      expect(q('layout-page')?.dataset.pageId).toBe('sales'); // the model's own screen, not the fallback
      // The list style adds with its own "+" button; every other style is the tile itself.
      const card = document.querySelector('[data-testid^="product-add-"]') ?? document.querySelector('[data-testid^="product-card-"]');
      expect(card).not.toBeNull();
      await act(async () => { card.click(); });
      await settle(8);
      expect(await pay(method), `the ${fixture.model} model offers ${method}`).toBe(true);
      if (method === 'cash') {
        expect(q('cash-dialog')).not.toBeNull();
        await clickId('cash-quick-0', 4);
        await clickId('cash-confirm', 20);
      }
      await settle(15);
      const sales = await api.getSales();
      expect(sales).toHaveLength(before + 1);
      const newest = [...sales].sort((x, y) => y.id - x.id)[0];
      expect(newest.payment_method).toBe(method);
      expect(errors.filter((e) => /ERROR BOUNDARY|is not a function|IPC Error/.test(e))).toEqual([]);
      if (q('receipt-dialog')) await clickText(/^(Fermer|Close|Nouvelle vente)/);
    });
  });
}
