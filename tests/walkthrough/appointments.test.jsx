/**
 * A salon's day on the real POS (posHarness.cjs, real SQLite): a service is made, changed and
 * sold, an appointment is given, moved forward and paid at the sale screen.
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
const sector = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'sector-beauty.json'), 'utf8'));
let pos;
let root;
const api = () => window.electronAPI;
const type = (id, value) => act(async () => {
  const field = document.getElementById(id);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
const go = async (hash) => { await act(async () => { window.location.hash = hash; }); await settle(20); };
/** A Radix menu opens on the pointer, not on click(). */
const menu = async (label, item) => {
  const trigger = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label);
  await act(async () => { trigger.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
  await settle(5);
  const entry = [...document.querySelectorAll('[role="menuitem"]')].find((node) => item.test(node.textContent));
  await act(async () => { entry.click(); });
  await settle(10);
};

beforeAll(async () => {
  localStorage.clear();
  window.location.hash = '#/';
  pos = await bootPos({ sector: sector.sector, modules: [...new Set([...sector.modules, 'services', 'appointments', 'customer-management'])], layoutDocument: sector.layoutDocument });
  pos.installBridge();
  await api().createAdminUser({ username: 'gerant', password: PASSWORD, fullName: 'Gérant Test', email: 'gerant@example.test' });
  const user = await api().authenticateUser('gerant', PASSWORD);
  await api().addCustomer({ name: 'Salma Béji', phone: '22123456' });
  await api().openShift({ opening_float: 50 });
  localStorage.setItem('pos_auth', 'true');
  localStorage.setItem('pos_user', JSON.stringify(user));
  window.location.hash = '#/services';
  const App = (await import('../../pos-template/src/App.jsx')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<App />); });
  for (let i = 0; i < 20 && !/Nouveau service/i.test(text()); i += 1) await settle(10, 50);
});

afterAll(async () => {
  if (root) await act(async () => root.unmount());
  await pos?.close();
  delete window.electronAPI;
});

it('Services: made, then changed, with everything typed kept', async () => {
  expect(await clickText(/Nouveau service/i)).toBe(true);
  await type('name', 'Coupe femme');
  await type('category', 'Coiffure');
  await type('duration', '45');
  await type('price', '35,5');
  expect(await clickText(/^Créer$/)).toBe(true);
  expect(await api().getServices()).toMatchObject([{ name: 'Coupe femme', category: 'Coiffure', duration: 45, price: 35.5, is_active: 1 }]);
  await menu('Actions pour Coupe femme', /Modifier/);
  await type('price', '40');
  expect(await clickText(/^Enregistrer$/)).toBe(true);
  expect(await api().getServices()).toMatchObject([{ name: 'Coupe femme', category: 'Coiffure', price: 40 }]);
});

it('Rendez-vous: shown with its service, moved forward, paid once in Ventes', async () => {
  const [service] = await api().getServices();
  const [customer] = await api().getCustomers();
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await go('#/appointments');
  // The form: the client through the picker, the service refused while there is none.
  await clickText(/Nouveau rendez-vous/);
  await clickId('appointment-customer');
  expect(text()).toContain('Son nom et son téléphone seront sur le rendez-vous.');
  expect(await clickText(/Salma Béji/)).toBe(true);
  expect(q('appointment-customer').textContent).toContain('Salma Béji');
  await clickText(/^Fermer$/);
  const { id } = await api().addAppointment({ customerId: customer.id, serviceId: service.id, appointmentDate: `${day}T10:00` });
  await go('#/services');
  await go('#/appointments');
  // The day opens on its hours; a touch on the block shows what can be done. The list is one touch away.
  expect(q(`agenda-${id}`).textContent).toMatch(/Salma Béji.*10:00.*Coupe femme/);
  await clickId(`agenda-${id}`);
  expect(q('appointment-opened').textContent).toMatch(/Salma Béji.*10:00, Coupe femme, 45 min.*Confirmer.*Encaisser/);
  expect(await clickText(/^(Fermer|Close)$/)).toBe(true);
  await clickId('appointments-list');
  const line = () => q(`appointment-${id}`).textContent;
  expect(line()).toMatch(/10:00.*Salma Béji.*Coupe femme.*45 min.*40.*Programmé/);
  for (const step of [/^Confirmer$/, /^Commencer$/, /^Terminer$/]) expect(await clickText(step)).toBe(true);
  expect(line()).toContain('Terminé');
  expect(await clickText(/^Encaisser$/)).toBe(true);
  await settle(30);
  expect(window.location.hash).toContain('/sales');
  expect(text()).toContain('Coupe femme');
  expect(text()).toContain('Salma Béji');
  // Paid with the screen's own buttons: the ticket carries the appointment to the checkout.
  if (!(await clickText(/^Espèces/))) await clickText(/Encaisser|Payer/);
  for (let i = 0; i < 6 && !(await api().getAppointments(day))[0].paid; i += 1) {
    await clickText(/^(Valider|Confirmer|Encaisser|Terminer)/);
  }
  expect((await api().getAppointments(day))[0]).toMatchObject({ paid: true, status: 'completed', price: 40 });
  await clickText(/^(Fermer|Nouvelle vente|Terminer)$/);
  await go('#/appointments');
  expect(line()).toContain('Payé');
  expect([...q(`appointment-${id}`).querySelectorAll('button')]).toHaveLength(0);
});
