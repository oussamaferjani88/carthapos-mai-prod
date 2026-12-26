/**
 * What a brand-new shop meets: its first family is created in the product form, and the
 * clients page speaks of points only when the loyalty module was chosen.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ProductFormDialog from '../../pos-template/src/components/ProductFormDialog.jsx';
import UserSelectScreen from '../../pos-template/src/components/UserSelectScreen.jsx';
import Customers from '../../pos-template/src/pages/Customers.jsx';

vi.mock('../../pos-template/src/hooks/useAppConfig.js', () => ({ useAppConfig: () => ({ config: { theme: {} } }) }));
vi.mock('../../pos-template/src/contexts/PermissionsContext.jsx', () => ({
  usePermissions: () => ({ canCreate: true, canUpdate: true, canDelete: true, canManage: true }),
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let root;
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
async function render(element) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(element));
  await flush();
}
const type = (selector, value) => act(() => {
  const input = document.querySelector(selector);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const button = (text) => [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === text);
const press = async (text) => { await act(async () => button(text).click()); await flush(); };

beforeEach(() => { window.electronAPI = { getCustomers: vi.fn(async () => [{ id: 1, name: 'Salma', loyalty_points: 120 }]) }; });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete window.electronAPI; });

describe('the product form and its family', () => {
  // Stable lists, as the Products page passes them (its state): the form resets when they change.
  const NONE = [];
  const form = (props) => <ProductFormDialog vatRates={NONE} open onOpenChange={() => {}} editingProduct={null} families={NONE} onAddFamily={vi.fn()} onSubmit={vi.fn()} {...props} />;

  it('a shop without any family types its first one, created before the product', async () => {
    const calls = [];
    const onAddFamily = vi.fn(async (name) => { calls.push(`family ${name}`); });
    const onSubmit = vi.fn(async (product) => { calls.push(`product in ${product.family}`); });
    await render(form({ onAddFamily, onSubmit }));
    type('#name', 'T-shirt');
    type('#price', '45');
    await press('Créer');
    expect(onSubmit).not.toHaveBeenCalled();

    type('#family', ' Hauts ');
    await press('Créer');
    expect(calls).toEqual(['family Hauts', 'product in Hauts']);
  });

  it('with families: the list, or a new one on request; a name that exists is not created twice', async () => {
    const onAddFamily = vi.fn();
    const onSubmit = vi.fn();
    await render(form({ families: ['Hauts'], onAddFamily, onSubmit }));
    expect(document.querySelector('input#family')).toBeNull();
    await press('Nouvelle famille');
    type('#name', 'Pull');
    type('#price', '60');
    type('#family', 'Hauts');
    await press('Créer');
    expect(onAddFamily).not.toHaveBeenCalled();
    expect(onSubmit.mock.calls[0][0].family).toBe('Hauts');
  });
});

describe('the clients page', () => {
  const LOYALTY = /points|pts|Niveaux|Fidélité|VIP|Bronze/i;

  it('without the loyalty module: nothing about points or levels', async () => {
    await render(<Customers enabledModules={['customer-management']} />);
    expect(document.body.textContent).toContain('Salma');
    expect(document.body.textContent).not.toMatch(LOYALTY);
  });

  it('with it: the points and levels are there', async () => {
    await render(<Customers enabledModules={['customer-management', 'loyalty']} />);
    expect(document.body.textContent).toContain('120 pts');
    expect(document.body.textContent).toContain('Bronze');
  });
});

describe('the sign-in page', () => {
  const people = (count) => Array.from({ length: count }, (_, i) => ({ id: i + 1, username: `u${i}`, full_name: `Vendeur ${i + 1}`, role: 'cashier', use_pin: 0 }));
  const open = (count) => {
    Object.assign(window.electronAPI, {
      getActiveUsersForLogin: async () => people(count),
      getRecentLogins: async () => [{ id: 2, username: 'u1', last_login_at: new Date().toISOString() }],
    });
    return render(<UserSelectScreen config={{ theme: { businessName: 'Boutique Essai' } }} onUserSelect={() => {}} />);
  };
  const cards = () => [...document.querySelectorAll('button')].map((item) => item.textContent).filter((text) => !['Français', 'English', 'العربية'].includes(text)); // less the choice of language

  it('one owner: the shop\'s name and one card, without a stray zero', async () => {
    await open(1);
    expect(document.querySelector('h1').textContent).toBe('Boutique Essai');
    expect(cards()).toEqual(['V1Vendeur 1Caissier']);
  });

  it('a larger team: the last ones to sign in come first, by name', async () => {
    await open(6);
    expect(cards()).toHaveLength(7);
    expect(cards()[0]).toMatch(/^V2Vendeur 2Caissier/);
  });
});
