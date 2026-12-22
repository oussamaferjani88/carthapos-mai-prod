import { describe, expect, it } from 'vitest';

import {
  ALL_PERMISSIONS,
  allowedPages,
  can,
  canAccessPage,
  canAssignRole,
  canManageUser,
  canManageUsers,
  canWritePage,
  DEMO_USERS,
  initialsOf,
  landingPageFor,
  modulesForLicence,
  normalisePermissions,
  permissionModuleOf,
  roleDefaultPermissions,
  validateUserFields,
  type DemoUser,
} from './rbac';

const [admin, manager, cashier] = DEMO_USERS as [DemoUser, DemoUser, DemoUser];
/** The sidebar destinations of a design's pages, in sidebar order. */
const NAV = ['dashboard', 'sales', 'products', 'reports', 'settings', 'users'];
const user = (patch: Partial<DemoUser>): DemoUser => ({ ...cashier, id: 'x', permissions: [], ...patch });

describe('the seed (RBAC_SPEC §7)', () => {
  it('is the super admin, a manager with the manager defaults, and the example cashier', () => {
    expect(DEMO_USERS.map((entry) => [entry.name, entry.role])).toEqual([
      ['Admin Principal', 'superadmin'],
      ['Sophie Martin', 'manager'],
      ['Karim Ben Ali', 'cashier'],
    ]);
    expect(admin.permissions).toEqual(ALL_PERMISSIONS);
    expect(manager.permissions).toEqual(roleDefaultPermissions('manager'));
    expect(cashier.permissions).toEqual(['dashboard.read', 'sales.read', 'sales.write', 'inventory.read']);
  });

  it.each([
    ['Admin Principal', admin, 'dashboard', NAV],
    ['Sophie Martin', manager, 'dashboard', ['dashboard', 'sales', 'products', 'reports', 'settings']],
    ['Karim Ben Ali', cashier, 'sales', ['dashboard', 'sales', 'products']],
  ])('%s lands on the right page and sees only allowed pages', (_name, seeded, landing, allowed) => {
    expect(landingPageFor(seeded, NAV)).toBe(landing);
    expect(allowedPages(seeded, NAV)).toEqual(allowed);
  });
});

describe('role defaults (roleModuleDefaults)', () => {
  it('admins: everything; manager: everything but user management; cashier: till + reports read', () => {
    expect(roleDefaultPermissions('superadmin')).toEqual(ALL_PERMISSIONS);
    expect(roleDefaultPermissions('admin')).toEqual(ALL_PERMISSIONS);
    expect(roleDefaultPermissions('manager').some((id) => id.startsWith('user-management.'))).toBe(false);
    expect(roleDefaultPermissions('manager')).toHaveLength(ALL_PERMISSIONS.length - 2);
    expect(roleDefaultPermissions('cashier')).toEqual(['sales.read', 'sales.write', 'reports.read']);
  });
});

describe('permissions', () => {
  it('normalises: known ids only, write implies read, catalogue order, no duplicates', () => {
    expect(normalisePermissions(['sales.write', 'nope.read', 'sales.write', 'dashboard.read'])).toEqual([
      'dashboard.read',
      'sales.read',
      'sales.write',
    ]);
  });

  it('admins can do anything, others what they hold, an inactive user nothing', () => {
    expect(can(admin, 'user-management.write')).toBe(true);
    expect(can(user({ role: 'admin' }), 'kitchen.write')).toBe(true);
    expect(can(cashier, 'sales.write')).toBe(true);
    expect(can(cashier, 'inventory.write')).toBe(false);
    expect(can({ ...cashier, active: false }, 'sales.read')).toBe(false);
    expect(can({ ...admin, active: false }, 'sales.read')).toBe(false);
    expect(can(undefined, 'sales.read')).toBe(false);
  });

  it('maps destinations to modules like moduleRoutes.js perm (aliases included)', () => {
    expect(permissionModuleOf('products')).toBe('inventory');
    expect(permissionModuleOf('stock')).toBe('inventory');
    expect(permissionModuleOf('takeaway')).toBe('sales');
    expect(permissionModuleOf('users')).toBe('user-management');
    expect(permissionModuleOf('gift-cards')).toBe('gift_cards');
    expect(permissionModuleOf('my-custom-page')).toBeUndefined();
  });

  it('opens a page with Lecture, acts on it with Écriture; custom pages are open', () => {
    expect(canAccessPage(cashier, 'products')).toBe(true);
    expect(canWritePage(cashier, 'products')).toBe(false);
    expect(canWritePage(cashier, 'sales')).toBe(true);
    expect(canAccessPage(cashier, 'users')).toBe(false);
    expect(canAccessPage(cashier, 'my-custom-page')).toBe(true);
    expect(canAccessPage({ ...cashier, active: false }, 'my-custom-page')).toBe(false);
  });

  it('lists only licensed optional modules in the checklist', () => {
    const ids = modulesForLicence(['kitchen']).map((module) => module.id);
    expect(ids).toContain('kitchen');
    expect(ids).not.toContain('tables');
    expect(ids.slice(0, 7)).toEqual(['dashboard', 'sales', 'inventory', 'customers', 'reports', 'settings', 'user-management']);
  });
});

describe('landing page rule (RBAC_SPEC §6)', () => {
  it('cashier with Sales → Sales; Dashboard → Dashboard; else the first allowed page; none → null', () => {
    expect(landingPageFor(user({ role: 'cashier', permissions: ['dashboard.read', 'sales.read'] }), NAV)).toBe('sales');
    expect(landingPageFor(user({ role: 'manager', permissions: ['dashboard.read', 'sales.read'] }), NAV)).toBe('dashboard');
    expect(landingPageFor(user({ role: 'cashier', permissions: ['reports.read'] }), NAV)).toBe('reports');
    expect(landingPageFor(user({ role: 'manager', permissions: ['settings.read', 'reports.read'] }), NAV)).toBe('reports');
    expect(landingPageFor(user({ role: 'cashier', permissions: [] }), NAV)).toBeNull();
    expect(landingPageFor(undefined, NAV)).toBeNull();
  });
});

describe('who manages whom (canManagePermsOf)', () => {
  const otherAdmin = user({ id: 'a2', role: 'admin', permissions: ALL_PERMISSIONS });
  const granted = user({ id: 'm9', role: 'manager', permissions: ['user-management.read', 'user-management.write'] });

  it('the super admin manages everyone but himself; nobody manages the super admin', () => {
    expect(canManageUser(admin, manager)).toBe(true);
    expect(canManageUser(admin, otherAdmin)).toBe(true);
    expect(canManageUser(admin, admin)).toBe(false);
    expect(canManageUser(otherAdmin, admin)).toBe(false);
  });

  it('an admin manages managers and cashiers; a granted manager cashiers only; a cashier nobody', () => {
    expect(canManageUser(otherAdmin, manager)).toBe(true);
    expect(canManageUser(otherAdmin, cashier)).toBe(true);
    expect(canManageUser(otherAdmin, user({ id: 'a3', role: 'admin' }))).toBe(false);
    expect(canManageUser(granted, cashier)).toBe(true);
    expect(canManageUser(granted, manager)).toBe(false);
    expect(canManageUsers(cashier)).toBe(false);
    expect(canManageUser(cashier, user({ id: 'c9' }))).toBe(false);
  });

  it('assigns roles: never superadmin, admin only by the super admin, manager by admins', () => {
    expect(canAssignRole(admin, 'admin')).toBe(true);
    expect(canAssignRole(admin, 'superadmin')).toBe(false);
    expect(canAssignRole(otherAdmin, 'admin')).toBe(false);
    expect(canAssignRole(otherAdmin, 'manager')).toBe(true);
    expect(canAssignRole(granted, 'manager')).toBe(false);
    expect(canAssignRole(granted, 'cashier')).toBe(true);
    expect(canAssignRole(cashier, 'cashier')).toBe(false);
  });
});

describe('validation', () => {
  it('requires a name, a valid and unique email (case-insensitive), ignoring the user being edited', () => {
    expect(validateUserFields(DEMO_USERS, { name: 'A', email: 'a@b.co' })).toBe('invalid-name');
    expect(validateUserFields(DEMO_USERS, { name: 'Ana', email: 'not-an-email' })).toBe('invalid-email');
    expect(validateUserFields(DEMO_USERS, { name: 'Ana', email: 'ADMIN@pos.local' })).toBe('email-taken');
    expect(validateUserFields(DEMO_USERS, { name: 'Ana', email: 'admin@pos.local' }, 'u1')).toBeNull();
    expect(validateUserFields(DEMO_USERS, { name: 'Ana', email: 'ana@pos.local' })).toBeNull();
  });

  it('draws initials from the first two words', () => {
    expect(initialsOf('Karim Ben Ali')).toBe('KB');
    expect(initialsOf('  sophie ')).toBe('S');
  });
});
