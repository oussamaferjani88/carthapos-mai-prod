/**
 * The POS walkthrough (one per sector of the module catalogue): the real generated POS,
 * with the design a client of that sector gets from the editor and the licence modules
 * of that sector, on a real SQLite database (tests/walkthrough/posHarness.cjs).
 *
 *   1. First launch with a valid licence: the account creation screen, once.
 *   2. Signed in as the manager: every menu entry is opened; each page must render
 *      without crash, without a module notice, without an IPC channel the main process
 *      does not have, and with its main action (tests below).
 *
 * Each sector also writes tests/walkthrough/reports/<sector>.json (what each page showed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PASSWORD, buttons, clickText, errors, q, settle, text } from './posScreen.jsx';

const require = createRequire(import.meta.url);
const { bootPos } = require('./posHarness.cjs');

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const FIXTURES = path.join(HERE, 'fixtures');
const REPORTS = path.join(HERE, 'reports');
const SECTORS = fs.readdirSync(FIXTURES).filter((f) => /^sector-.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8')));
const ONLY = process.env.WALK_SECTOR;

let App;

for (const sector of SECTORS) {
  const run = !ONLY || ONLY === sector.sector ? describe : describe.skip;
  run(`${sector.name} (${sector.sector})`, () => {
    let pos;
    let host;
    let root;
    const report = { sector: sector.sector, modules: sector.modules, pages: {} };

    const mount = async () => {
      if (root) await act(async () => root.unmount());
      host?.remove();
      host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => { root.render(<App />); });
      await settle(30);
    };

    beforeAll(async () => {
      localStorage.clear();
      window.location.hash = '#/';
      pos = await bootPos({ sector: sector.sector, modules: sector.modules, layoutDocument: sector.layoutDocument, businessName: `Test ${sector.name}` });
      pos.installBridge();
      if (!App) App = (await import('../../pos-template/src/App.jsx')).default;
    });

    afterAll(async () => {
      if (root) await act(async () => root.unmount());
      host?.remove();
      fs.mkdirSync(REPORTS, { recursive: true });
      report.missingChannels = [...pos.missing];
      fs.writeFileSync(path.join(REPORTS, `${sector.sector}.json`), `${JSON.stringify(report, null, 2)}\n`);
      await pos.close();
      delete window.electronAPI;
    });

    it('first launch with a valid licence: the account creation screen', async () => {
      await mount();
      report.firstLaunch = text().slice(0, 300);
      expect(await window.electronAPI.needsFirstTimeSetup()).toBe(true);
      expect(text()).toMatch(/administrateur|Créer|Configuration initiale|Bienvenue/i);
    });

    it('signed in: every menu entry opens its page', async () => {
      const created = await window.electronAPI.createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
      expect(created?.id).toBeTruthy();
      const user = await window.electronAPI.authenticateUser('gerant', PASSWORD);
      localStorage.setItem('pos_auth', 'true');
      localStorage.setItem('pos_user', JSON.stringify(user));
      window.location.hash = '#/';
      await mount();
      for (let i = 0; i < 20 && !q('design-shell'); i += 1) await settle(10, 50);
      report.landing = { hash: window.location.hash, text: text().slice(0, 200), html: host.innerHTML.slice(0, 300), errors: [...new Set(errors)].slice(0, 10) };
      expect(q('design-shell')).not.toBeNull();

      const items = [...document.querySelectorAll('[data-testid^="pos-sidebar-item-"]')].map((el) => el.dataset.testid.replace('pos-sidebar-item-', ''));
      report.menu = items;
      expect(items.length).toBeGreaterThan(3);
      for (const id of items) {
        errors.length = 0;
        const button = q(`pos-sidebar-nav-${id}`);
        if (!button) {
          report.pages[id] = { notNavigable: true };
          continue;
        }
        await act(async () => { button.click(); });
        await settle(30);
        const body = text();
        report.pages[id] = {
          hash: window.location.hash,
          designed: Boolean(q('layout-page')),
          fallback: q('layout-fallback')?.dataset.reason ?? null,
          templatePage: Boolean(q('template-page')),
          crashed: /Une erreur (s'est produite|est survenue)|Something went wrong|Oups/i.test(body),
          notices: (body.match(/n['’]est pas activé[^.]*|Accès non autorisé|Module non (licencié|disponible)[^.]*/g) || []).slice(0, 3),
          buttons: buttons().slice(0, 40),
          textSample: (q('design-shell')?.querySelector('main, [data-testid="layout-page"], [data-testid="template-page"]')?.textContent || body).replace(/\s+/g, ' ').trim().slice(0, 300),
          errors: [...new Set(errors)].slice(0, 8),
        };
      }
      // Every entry of the menu opens a working page.
      const problems = Object.entries(report.pages).flatMap(([id, page]) => [
        page.notNavigable ? `${id}: menu entry goes nowhere` : null,
        page.crashed ? `${id}: crashed` : null,
        page.notices?.length ? `${id}: ${page.notices.join(' / ')}` : null,
        ...(page.errors || []).filter((e) => /IPC Error|ERROR BOUNDARY|is not a function|Cannot read prop/.test(e)).map((e) => `${id}: ${e.split('\n')[0].slice(0, 160)}`),
      ]).filter(Boolean);
      expect(problems).toEqual([]);
      expect([...pos.missing]).toEqual([]);
    });

    const goTo = async (id) => {
      const button = q(`pos-sidebar-nav-${id}`);
      expect(button, `menu entry ${id}`).not.toBeNull();
      await act(async () => { button.click(); });
      await settle(30);
    };
    const hasButton = (pattern) => buttons().some((label) => pattern.test(label));

    it('the addresses of the removed pages open the page that does the job', async () => {
      expect(q('design-shell')).not.toBeNull();
      for (const [old, now] of [['#/quick-service', '#/sales'], ['#/barcode', '#/products']]) {
        await act(async () => { window.location.hash = old; window.dispatchEvent(new HashChangeEvent('hashchange')); });
        await settle(30);
        expect(window.location.hash).toBe(now);
      }
      await act(async () => { window.location.hash = '#/'; });
      await settle(30);
    });

    it('main actions: catalogue, a real sale, and each module page offers its creation button', async () => {
      const api = window.electronAPI;
      const actions = {};
      report.actions = actions;
      await api.addFamily('Boissons', 'Test', 'coffee');
      const created = [];
      for (const [name, price, stock] of [['Café crème', 3.5, 40], ['Jus d\'orange', 5, 25]]) {
        created.push(await api.addProduct({ name, price, cost_price: 1, family: 'Boissons', category: 'Boissons', stock, min_stock: 5, unit: 'pièce', manage_stock: true }, { canCreate: true }));
      }
      actions.productsSeeded = (await api.getProducts()).length;
      expect(actions.productsSeeded).toBe(2);

      // Produits: the full management page, with the seeded products and its creation buttons.
      await goTo('products');
      actions.products = { listsSeeded: text().includes('Café crème'), newProduct: hasButton(/Nouveau produit/), families: hasButton(/Familles/) };
      expect(actions.products).toEqual({ listsSeeded: true, newProduct: true, families: true });

      // Caisse: open the till (a sale on a closed till is refused, as at a real counter).
      await goTo('caisse');
      actions.till = { openButton: await clickText(/^Ouvrir la caisse$/) };
      actions.till.confirmed = await clickText(/^Ouvrir$/);
      await settle(15);
      actions.till.open = /Shift en cours|Caisse ouverte|Fermer la caisse/i.test(text()) && !/Aucune caisse ouverte/.test(text());
      expect(actions.till).toEqual({ openButton: true, confirmed: true, open: true });

      // Ventes: the product is on the till; one tap, pay cash, and the sale is in the database.
      await goTo('sales');
      const before = (await api.getSales()).length;
      const card = document.querySelector('[data-testid^="product-card-"]');
      actions.sale = { productOnTill: Boolean(card) && text().includes('Café crème') };
      if (card) {
        await act(async () => { card.click(); });
        await settle(10);
        actions.sale.inCart = /Café crème/.test(document.querySelector('[data-testid^="ticket-line-"], [data-testid*="cart"]')?.textContent || text());
        actions.sale.payClicked = (await clickText(/^(Espèces|Encaisser|Payer|Charger)/)) || (await clickText(/Payer/));
        await settle(20);
        // Cash: the "amount received" dialog, exact amount, confirm.
        actions.sale.cashDialog = Boolean(q('cash-dialog'));
        if (q('cash-quick-0')) { await act(async () => { q('cash-quick-0').click(); }); await settle(5); }
        if (q('cash-confirm')) { await act(async () => { q('cash-confirm').click(); }); }
        await settle(25);
        actions.sale.recorded = (await api.getSales()).length === before + 1;
        actions.sale.after = text().slice(0, 240);
        actions.sale.errors = [...new Set(errors)].filter((e) => /pos:checkout|vente|sale/i.test(e)).slice(0, 4);
      }
      expect(actions.sale.productOnTill).toBe(true);
      expect(actions.sale.recorded).toBe(true);

      // Stocks: the live list shows the products, minus what was sold.
      await goTo('inventory');
      actions.stock = { listsProducts: text().includes('Café crème') };
      expect(actions.stock.listsProducts).toBe(true);

      if (q('pos-sidebar-nav-customers')) {
        await goTo('customers');
        actions.customers = { newCustomer: hasButton(/Nouveau client/) };
        expect(actions.customers.newCustomer).toBe(true);
      }
      if (q('pos-sidebar-nav-tables')) {
        await api.addTable({ table_number: 'T1', capacity: 4, zone: 'Salle', x: 10, y: 10, shape: 'square' });
        await goTo('tables');
        actions.tables = { listsTable: /T1/.test(text()), addButton: hasButton(/Table/) };
        expect(actions.tables.listsTable).toBe(true);
      }
      if (q('pos-sidebar-nav-services')) {
        await api.addService({ name: 'Coupe femme', description: 'Test', price: 30, duration: 45 });
        await goTo('services');
        actions.services = { listsService: text().includes('Coupe femme'), inDatabase: (await api.getServices()).length, page: text().slice(0, 200), errors: [...new Set(errors)].slice(0, 5) };
        expect(actions.services.listsService).toBe(true);
      }
      for (const id of ['appointments', 'kitchen', 'suppliers', 'loyalty', 'caisse']) {
        if (!q(`pos-sidebar-nav-${id}`)) continue;
        await goTo(id);
        actions[id] = { buttons: buttons().slice(11, 25) };
      }
    });
  });
}
