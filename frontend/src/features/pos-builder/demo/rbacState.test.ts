import { describe, expect, it } from 'vitest';

import {
  createInitialDemoState,
  demoReducer,
  selectCart,
  selectCurrentUser,
  selectNotice,
  selectProducts,
  selectSales,
  selectUsers,
  type DemoAction,
  type DemoState,
} from './demoState';
import { roleDefaultPermissions } from './rbac';

function run(...actions: DemoAction[]): DemoState {
  return actions.reduce<DemoState>((state, action) => demoReducer(state, action), createInitialDemoState('dashboard'));
}
const as = (userId: string, landingPageId: string | null = null): DemoAction => ({ type: 'rbac/switchUser', userId, landingPageId });
const create = (name: string, email: string, role: 'admin' | 'manager' | 'cashier' = 'cashier'): DemoAction => ({
  type: 'user/create',
  name,
  email,
  role,
});
const code = (state: DemoState) => selectNotice(state)?.code;
const userById = (state: DemoState, id: string) => selectUsers(state).find((entry) => entry.id === id);

describe('"Voir en tant que"', () => {
  it('starts as the super admin and switches to the landing page given, with an empty ticket', () => {
    expect(selectCurrentUser(createInitialDemoState())?.name).toBe('Admin Principal');
    const state = run({ type: 'cart/add', productId: 'p1' }, as('u3', 'sales'));
    expect(selectCurrentUser(state)?.id).toBe('u3');
    expect(state.currentPageId).toBe('sales');
    expect(selectCart(state)).toEqual([]);
  });

  it('refuses an inactive user, ignores an unknown one, and keeps the page with no landing', () => {
    const off = run({ type: 'user/update', userId: 'u3', active: false }, as('u3', 'sales'));
    expect(selectCurrentUser(off)?.id).toBe('u1');
    expect(code(off)).toBe('user-inactive');
    const unknown = run(as('u99', 'sales'));
    expect(selectCurrentUser(unknown)?.id).toBe('u1');
    expect(run(as('u2', null)).currentPageId).toBe('dashboard');
  });
});

describe('Écriture enforcement in the reducer', () => {
  it('a user without sales.write cannot touch the ticket or take money', () => {
    const readOnly = run(
      { type: 'user/setPermissions', userId: 'u3', permissions: ['sales.read'] },
      as('u3', 'sales'),
      { type: 'cart/add', productId: 'p1' },
    );
    expect(selectCart(readOnly)).toEqual([]);
    expect(code(readOnly)).toBe('not-authorised');
    for (const action of [
      { type: 'pay/checkout', time: '12:00' },
      { type: 'pay/split', time: '12:00', parts: 2 },
      { type: 'order/sendToKitchen' },
      { type: 'cart/clear' },
    ] as DemoAction[]) {
      const next = demoReducer(readOnly, action);
      expect(code(next)).toBe('not-authorised');
      expect(selectSales(next)).toHaveLength(5);
    }
  });

  it('the seeded cashier sells, but cannot adjust stock (Lecture only on Gestion de stock)', () => {
    const sold = run(as('u3', 'sales'), { type: 'cart/add', productId: 'p1' }, { type: 'pay/checkout', time: '12:00' });
    expect(selectSales(sold)).toHaveLength(6);
    const stock = selectProducts(sold).find((product) => product.id === 'p1')!.stock;
    const adjusted = demoReducer(sold, { type: 'stock/adjust', productId: 'p1', delta: 5 });
    expect(code(adjusted)).toBe('not-authorised');
    expect(selectProducts(adjusted).find((product) => product.id === 'p1')!.stock).toBe(stock);
    expect(code(demoReducer(sold, { type: 'stock/restock', productId: 'p1' }))).toBe('not-authorised');
  });

  it('browsing never needs Écriture (category, search, navigation)', () => {
    const state = run(
      { type: 'user/setPermissions', userId: 'u3', permissions: ['sales.read'] },
      as('u3', 'sales'),
      { type: 'catalog/setCategory', category: 'Boissons' },
      { type: 'nav/goto', pageId: 'dashboard' },
    );
    expect(state.selectedCategory).toBe('Boissons');
    expect(state.currentPageId).toBe('dashboard');
  });
});

describe('user/create', () => {
  it('creates a user with the role defaults (or given permissions), lower-cased email', () => {
    const state = run(create('  Lina Haddad ', 'Lina@POS.local'));
    const lina = userById(state, 'u4')!;
    expect(lina).toMatchObject({ name: 'Lina Haddad', email: 'lina@pos.local', role: 'cashier', active: true });
    expect(lina.permissions).toEqual(roleDefaultPermissions('cashier'));
    expect(code(state)).toBe('user-created');
    const custom = run({ type: 'user/create', name: 'Omar', email: 'omar@pos.local', role: 'cashier', permissions: ['inventory.write'] });
    expect(userById(custom, 'u4')!.permissions).toEqual(['inventory.read', 'inventory.write']);
  });

  it.each([
    ['a short name', create('L', 'l@pos.local'), 'invalid-name'],
    ['a bad email', create('Lina', 'lina@'), 'invalid-email'],
    ['a taken email', create('Lina', 'SOPHIE.MARTIN@pos.local'), 'email-taken'],
    ['the super admin role', { type: 'user/create', name: 'Root', email: 'r@pos.local', role: 'superadmin' } as DemoAction, 'role-not-allowed'],
  ])('refuses %s', (_label, action, expected) => {
    const state = run(action);
    expect(selectUsers(state)).toHaveLength(3);
    expect(code(state)).toBe(expected);
  });

  it('a cashier cannot manage users; a manager cannot create an admin', () => {
    expect(code(run(as('u3', 'sales'), create('Lina', 'lina@pos.local')))).toBe('cannot-manage-users');
    const granted = run({ type: 'user/setPermissions', userId: 'u2', permissions: ['user-management.write'] }, as('u2', 'dashboard'));
    expect(code(demoReducer(granted, create('Boss', 'boss@pos.local', 'admin')))).toBe('role-not-allowed');
    expect(selectUsers(demoReducer(granted, create('Lina', 'lina@pos.local'))).length).toBe(4);
  });
});

describe('user/update and user/setPermissions', () => {
  it('renames, deactivates, and re-applies the defaults when the role changes', () => {
    const state = run(
      { type: 'user/update', userId: 'u3', name: 'Karim B.' },
      { type: 'user/update', userId: 'u3', role: 'manager' },
      { type: 'user/update', userId: 'u2', active: false },
    );
    expect(userById(state, 'u3')).toMatchObject({ name: 'Karim B.', role: 'manager' });
    expect(userById(state, 'u3')!.permissions).toEqual(roleDefaultPermissions('manager'));
    expect(userById(state, 'u2')!.active).toBe(false);
    expect(code(state)).toBe('user-updated');
  });

  it('ticks and unticks permissions (write implies read); an identical set changes nothing', () => {
    const state = run({ type: 'user/setPermissions', userId: 'u3', permissions: ['reports.write'] });
    expect(userById(state, 'u3')!.permissions).toEqual(['reports.read', 'reports.write']);
    expect(code(state)).toBe('permissions-saved');
    expect(demoReducer(state, { type: 'user/setPermissions', userId: 'u3', permissions: ['reports.read', 'reports.write'] })).toBe(state);
  });

  it('protects the super admin and yourself; refuses a duplicate email', () => {
    expect(code(run({ type: 'user/update', userId: 'u1', role: 'cashier' }))).toBe('cannot-change-self');
    const asAdmin = run(create('Alex', 'alex@pos.local', 'admin'), as('u4', 'dashboard'));
    expect(code(demoReducer(asAdmin, { type: 'user/update', userId: 'u1', active: false }))).toBe('protected-user');
    expect(code(demoReducer(asAdmin, { type: 'user/setPermissions', userId: 'u1', permissions: [] }))).toBe('protected-user');
    expect(code(run({ type: 'user/update', userId: 'u3', email: 'sophie.martin@pos.local' }))).toBe('email-taken');
  });
});

describe('user/delete and the last super admin', () => {
  it('deletes a user, never yourself, never the super admin', () => {
    const deleted = run({ type: 'user/delete', userId: 'u3' });
    expect(selectUsers(deleted).map((entry) => entry.id)).toEqual(['u1', 'u2']);
    expect(code(deleted)).toBe('user-deleted');
    expect(code(run({ type: 'user/delete', userId: 'u1' }))).toBe('cannot-change-self');
    const asAdmin = run(create('Alex', 'alex@pos.local', 'admin'), as('u4', 'dashboard'));
    const refused = demoReducer(asAdmin, { type: 'user/delete', userId: 'u1' });
    expect(code(refused)).toBe('protected-user');
    expect(selectUsers(refused).some((entry) => entry.role === 'superadmin')).toBe(true);
  });

  it('a new user takes the next free id after a deletion', () => {
    const state = run({ type: 'user/delete', userId: 'u3' }, create('Lina', 'lina@pos.local'));
    expect(selectUsers(state).map((entry) => entry.id)).toEqual(['u1', 'u2', 'u3']);
  });
});
