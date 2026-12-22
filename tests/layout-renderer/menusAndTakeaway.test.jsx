/**
 * The setup page for set menus and choices, and the takeaway page: what each sends to the
 * main process, and what each shows to a user who may only look.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MenuManagement from '../../pos-template/src/pages/MenuManagement.jsx';
import Takeaway from '../../pos-template/src/pages/Takeaway.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };

let root;
afterEach(() => { if (root) act(() => root.unmount()); root = null; document.body.innerHTML = ''; delete window.electronAPI; });
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const all = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)];
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text || b.getAttribute('aria-label') === text);
const click = async (element) => { await act(async () => { element.click(); }); await settle(); };
const type = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const field = (label) => document.querySelector(`[aria-label="${label}"]`) ?? document.getElementById(label);
let place;
const Where = () => { place = useLocation(); return null; };
async function mount(page, api) {
  window.electronAPI = { getAppConfig: vi.fn(async () => ({ theme: { currency: 'TND' } })), ...api };
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<MemoryRouter><Where />{page}</MemoryRouter>); });
  await settle();
}

const SETUP = {
  groups: [{ id: 4, name: 'Sauce', min: 0, max: 1, options: [{ id: 40, name: 'Harissa', priceCents: 0 }], productIds: [] }],
  menus: [], families: ['Plats'],
  products: [{ id: 1, name: 'Poulet', family: 'Plats', priceCents: 900 }, { id: 2, name: 'Eau', family: 'Boissons', priceCents: 100 }],
};

describe('Menus et suppléments', () => {
  it('a new menu is sent in cents with its steps; an unreadable price is refused before sending', async () => {
    const posMenuSave = vi.fn(async () => ({ ok: true }));
    await mount(<MenuManagement />, { posOptionsSetup: vi.fn(async () => SETUP), posMenuSave });
    await click(button('Nouveau menu'));
    await type(field('menu-name'), 'Menu midi');
    await type(field('menu-price'), 'douze');
    await click(button('Poulet'));
    await type(field('Supplément pour Poulet'), '1,5');
    await click(button('Choisir les produits'));
    await click(button('Eau'));
    await click(button('Enregistrer'));
    expect(posMenuSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]').textContent).toContain("n'est pas valide");
    await type(field('menu-price'), '12,5');
    await click(button('Enregistrer'));
    expect(posMenuSave).toHaveBeenCalledWith({ productId: undefined, name: 'Menu midi', family: 'Menus', priceCents: 1250, steps: [
      { id: undefined, name: 'Plat', options: [{ id: undefined, productId: 1, priceCents: 150 }] },
      { id: undefined, name: 'Boisson', options: [{ id: undefined, productId: 2, priceCents: 0 }] },
    ] });
    expect(all('menu-dialog')).toHaveLength(0);
  });

  it('a group says when no product asks it; its rule, choices and products are saved', async () => {
    const posOptionsSave = vi.fn(async () => ({ ok: true }));
    await mount(<MenuManagement />, { posOptionsSetup: vi.fn(async () => SETUP), posOptionsSave });
    await click([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Suppléments et choix')));
    expect(all('group-row')[0].textContent).toContain('Aucun produit concerné');
    await click(button('Modifier'));
    await type(field('Choix 2'), 'Mayonnaise');
    await type(field('Prix du choix 2'), '0.5');
    await click(button('Un seul, obligatoireEx. cuisson, taille'));
    await click(button('Poulet'));
    await click(button('Enregistrer'));
    expect(posOptionsSave).toHaveBeenCalledWith({ id: 4, name: 'Sauce', min: 1, max: 1, productIds: [1], options: [{ id: 40, name: 'Harissa', priceCents: 0 }, { id: undefined, name: 'Mayonnaise', priceCents: 50 }] });
  });
});

describe('À emporter et livraison', () => {
  const order = (values) => ({ type: 'takeaway', name: '', phone: '', address: '', time: '12:10', totalCents: 1000, number: 'R000003', lines: [{ quantity: 1, name: 'Poulet', detail: 'Harissa' }], ...values });
  it('puts each order in its column, opens the unpaid one on the sale screen, hands the ready one over', async () => {
    const posTakeawayHandover = vi.fn(async () => ({ ok: true }));
    await mount(<Takeaway />, { posTakeawayHandover, posTakeawayOrders: vi.fn(async () => [
      order({ id: 5, paid: false, number: '', state: 'unpaid', name: 'Ines' }), order({ id: 6, paid: true, state: 'ready', type: 'delivery', address: '3 rue de Marseille' }),
    ]) });
    expect(document.querySelector('[data-testid="takeaway-unpaid"]').textContent).toContain('Ines');
    expect(document.querySelector('[data-testid="takeaway-ready"]').textContent).toContain('3 rue de Marseille');
    expect(document.body.textContent).toContain('Harissa');
    await click(button('Partie en livraison'));
    expect(posTakeawayHandover).toHaveBeenCalledWith(6, true);
    await click(button('Ouvrir et encaisser'));
    expect([place.pathname, place.state]).toEqual(['/sales', { table: { ticketId: 5 } }]);
  });
});
