/** Paramètres → Général → « Commandes en attente », on the real POS: typed, saved, kept, 100 at most. */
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
const sector = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'sector-restaurant.json'), 'utf8'));
let pos;
let root;

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: sector.sector, modules: sector.modules, layoutDocument: sector.layoutDocument });
  pos.installBridge();
  await window.electronAPI.createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await window.electronAPI.authenticateUser('gerant', PASSWORD);
  localStorage.setItem('pos_auth', 'true');
  localStorage.setItem('pos_user', JSON.stringify(user));
  window.location.hash = '#/settings?section=general';
  const App = (await import('../../pos-template/src/App.jsx')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 20 && !q('max-open-orders'); i += 1) await settle(10, 50);
});

afterAll(async () => {
  if (root) await act(async () => root.unmount());
  await pos?.close();
  delete window.electronAPI;
});

const type = (value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(q('max-open-orders'), value);
  q('max-open-orders').dispatchEvent(new Event('input', { bubbles: true }));
});

it('shows 20, takes a number up to 100, saves it and shows it again', async () => {
  expect(q('max-open-orders').value).toBe('20');
  await type('250');
  expect(q('max-open-orders').value).toBe('100');
  await type('45');
  expect(await clickText(/^Sauvegarder$/)).toBe(true);
  await settle(20);
  expect((await window.electronAPI.getAllSettings()).maxOpenOrders).toBe('45');
  await clickId('pos-sidebar-nav-sales', 20);
  await act(async () => { window.location.hash = '#/settings?section=general'; });
  await settle(30);
  expect(q('max-open-orders').value).toBe('45');
});
