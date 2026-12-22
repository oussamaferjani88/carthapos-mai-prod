/**
 * Role-based access control for the Preview demo — a mirror of the generated
 * POS (`pos-template/src/lib/permissions.js`, `PermissionsContext.jsx`,
 * `UserManagementAdvanced.jsx`, `config/moduleRoutes.js`). See `RBAC_SPEC.md`.
 *
 * PURE. No React, no clock, no store: plain data and functions over it, used by
 * the demo reducer (`demoState.ts`) and by the preview UI.
 *
 * Permissions are per MODULE at two levels, exactly like the template's dialog:
 * `<module>.read` ("Lecture") and `<module>.write` ("Écriture", which implies
 * Lecture). Admin roles bypass them entirely.
 */

export const ROLES = ['superadmin', 'admin', 'manager', 'cashier'] as const;
export type Role = (typeof ROLES)[number];

/** The roles the user dialog offers: `superadmin` is never assignable. */
export const ASSIGNABLE_ROLES: readonly Role[] = ['admin', 'manager', 'cashier'];

export interface PermissionModule {
  readonly id: string;
  /** i18n key under the builder namespace. */
  readonly labelKey: string;
  /** Optional modules appear only when the licence enables this module. */
  readonly licenceModule?: string;
}

/** `BASE_MODULES` then `OPTIONAL_MODULES` of the template, in its order. */
export const PERMISSION_MODULES: readonly PermissionModule[] = [
  { id: 'dashboard', labelKey: 'rbac.modules.dashboard' },
  { id: 'sales', labelKey: 'rbac.modules.sales' },
  { id: 'inventory', labelKey: 'rbac.modules.inventory' },
  { id: 'customers', labelKey: 'rbac.modules.customers' },
  { id: 'reports', labelKey: 'rbac.modules.reports' },
  { id: 'settings', labelKey: 'rbac.modules.settings' },
  { id: 'user-management', labelKey: 'rbac.modules.userManagement' },
  { id: 'kitchen', labelKey: 'rbac.modules.kitchen', licenceModule: 'kitchen' },
  { id: 'tables', labelKey: 'rbac.modules.tables', licenceModule: 'tables' },
  { id: 'loyalty', labelKey: 'rbac.modules.loyalty', licenceModule: 'loyalty' },
  { id: 'gift_cards', labelKey: 'rbac.modules.giftCards', licenceModule: 'gift-cards' },
  { id: 'suppliers', labelKey: 'rbac.modules.suppliers', licenceModule: 'suppliers' },
  { id: 'services', labelKey: 'rbac.modules.services', licenceModule: 'services' },
  { id: 'appointments', labelKey: 'rbac.modules.appointments', licenceModule: 'appointments' },
  { id: 'production', labelKey: 'rbac.modules.production', licenceModule: 'production' },
  { id: 'prescription', labelKey: 'rbac.modules.prescription', licenceModule: 'prescription' },
];

export type Level = 'read' | 'write';
export const LEVELS: readonly Level[] = ['read', 'write'];

export const permissionId = (module: string, level: Level): string => `${module}.${level}`;

/** Every permission id of every module, read before write. */
export const ALL_PERMISSIONS: readonly string[] = PERMISSION_MODULES.flatMap((module) =>
  LEVELS.map((level) => permissionId(module.id, level)),
);

/** The modules the checklist offers for a licence: base modules plus enabled optional ones. */
export function modulesForLicence(enabledModules: readonly string[]): readonly PermissionModule[] {
  return PERMISSION_MODULES.filter(
    (module) =>
      !module.licenceModule ||
      enabledModules.some((enabled) => enabled === module.licenceModule || enabled.includes(module.licenceModule!)),
  );
}

/** `MODULE_ALIASES` of the template: legacy / duplicate names folded onto one module. */
const MODULE_ALIASES: Readonly<Record<string, string>> = {
  pos: 'sales',
  caisse: 'sales',
  vente: 'sales',
  ventes: 'sales',
  'customer-management': 'customers',
  'gift-cards': 'gift_cards',
  'menu-management': 'inventory',
  menu: 'inventory',
  products: 'inventory',
};

export function canonicalModule(name: string): string {
  return MODULE_ALIASES[name] ?? name;
}

/**
 * The permission module gating each POS destination (`moduleRoutes.js` `perm`),
 * plus the builder's own page ids (`stock` is the Produits page, `users` the
 * Users page). `undefined`: not gated (a custom page, hardware settings).
 */
const NAV_PERMISSION: Readonly<Record<string, string>> = {
  dashboard: 'dashboard',
  sales: 'sales',
  products: 'inventory',
  stock: 'inventory',
  inventory: 'inventory',
  caisse: 'sales',
  takeaway: 'sales',
  customers: 'customers',
  'customer-management': 'customers',
  loyalty: 'loyalty',
  promotions: 'inventory',
  tables: 'tables',
  kitchen: 'kitchen',
  menu: 'inventory',
  'menu-management': 'inventory',
  appointments: 'appointments',
  services: 'services',
  'payment-advanced': 'sales',
  'gift-cards': 'gift_cards',
  prescription: 'prescription',
  production: 'production',
  suppliers: 'suppliers',
  'user-management': 'user-management',
  users: 'user-management',
  reports: 'reports',
  settings: 'settings',
};

/** The module a destination (nav id or page id) is gated by, if any. */
export function permissionModuleOf(destination: string): string | undefined {
  return NAV_PERMISSION[destination];
}

export interface DemoUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly active: boolean;
  /** Permission ids (`<module>.read` / `<module>.write`), sorted, write ⇒ read. */
  readonly permissions: readonly string[];
}

export const isAdminRole = (role: Role): boolean => role === 'admin' || role === 'superadmin';

/**
 * A role's default permissions (`roleModuleDefaults`): admins everything; a
 * manager everything but user management; a cashier the till (read + write) and
 * the reports (read). User management is never granted by default.
 */
export function roleDefaultPermissions(role: Role): readonly string[] {
  if (role === 'cashier') return normalisePermissions(['sales.read', 'sales.write', 'reports.read']);
  if (role === 'manager') return ALL_PERMISSIONS.filter((id) => !id.startsWith('user-management.'));
  return ALL_PERMISSIONS;
}

/** Known ids only, write implies read, de-duplicated, in catalogue order. */
export function normalisePermissions(ids: readonly string[]): readonly string[] {
  const set = new Set(ids.filter((id) => ALL_PERMISSIONS.includes(id)));
  for (const id of [...set]) {
    if (id.endsWith('.write')) set.add(id.replace(/\.write$/, '.read'));
  }
  return ALL_PERMISSIONS.filter((id) => set.has(id));
}

/** Can `user` do `permission`? Admin roles always; an inactive user never. */
export function can(user: DemoUser | undefined, permission: string): boolean {
  if (!user || !user.active) return false;
  if (isAdminRole(user.role)) return true;
  return user.permissions.includes(permission);
}

/** Can `user` open this destination (nav id or page id)? Ungated pages: yes. */
export function canAccessPage(user: DemoUser | undefined, destination: string): boolean {
  const module = permissionModuleOf(destination);
  if (!module) return Boolean(user?.active);
  return can(user, `${module}.read`);
}

/** Can `user` act (Écriture) on this destination? Ungated pages: yes. */
export function canWritePage(user: DemoUser | undefined, destination: string): boolean {
  const module = permissionModuleOf(destination);
  if (!module) return Boolean(user?.active);
  return can(user, `${module}.write`);
}

/** The destinations of `ordered` (sidebar order) that `user` can open. */
export function allowedPages(user: DemoUser | undefined, ordered: readonly string[]): readonly string[] {
  return ordered.filter((destination) => canAccessPage(user, destination));
}

/**
 * Where `user` starts (PROPOSED rule, `RBAC_SPEC.md` §6), over `ordered` page ids
 * in sidebar order: a cashier who can open Sales starts on Sales; otherwise the
 * Dashboard when allowed; otherwise the first allowed page; `null` when none.
 */
export function landingPageFor(user: DemoUser | undefined, ordered: readonly string[]): string | null {
  const allowed = allowedPages(user, ordered);
  if (user?.role === 'cashier' && allowed.includes('sales')) return 'sales';
  if (allowed.includes('dashboard')) return 'dashboard';
  return allowed[0] ?? null;
}

/** Can `actor` open the user screens and create / edit / remove users at all? */
export function canManageUsers(actor: DemoUser | undefined): boolean {
  return can(actor, 'user-management.write');
}

/**
 * Can `actor` change `target` (`canManagePermsOf` + the super-admin protection):
 * never yourself, never the super admin; the super admin manages everyone else;
 * an admin manages managers and cashiers; others (with the user-management
 * permission) manage cashiers only.
 */
export function canManageUser(actor: DemoUser | undefined, target: DemoUser | undefined): boolean {
  if (!actor || !target || !canManageUsers(actor)) return false;
  if (actor.id === target.id || target.role === 'superadmin') return false;
  if (actor.role === 'superadmin') return true;
  if (actor.role === 'admin') return target.role === 'manager' || target.role === 'cashier';
  return target.role === 'cashier';
}

/** Can `actor` give `role` to someone? `superadmin` never; `admin` only by the super admin. */
export function canAssignRole(actor: DemoUser | undefined, role: Role): boolean {
  if (!canManageUsers(actor) || !ASSIGNABLE_ROLES.includes(role)) return false;
  if (role === 'admin') return actor!.role === 'superadmin';
  if (role === 'manager') return isAdminRole(actor!.role);
  return true;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type UserFieldError = 'invalid-name' | 'invalid-email' | 'email-taken';

/** Validates a name and an email against the other users (`exceptId`: the user being edited). */
export function validateUserFields(
  users: readonly DemoUser[],
  fields: { readonly name: string; readonly email: string },
  exceptId?: string,
): UserFieldError | null {
  if (fields.name.trim().length < 2) return 'invalid-name';
  const email = fields.email.trim().toLowerCase();
  if (!EMAIL.test(email)) return 'invalid-email';
  if (users.some((user) => user.id !== exceptId && user.email.toLowerCase() === email)) return 'email-taken';
  return null;
}

export const SUPER_ADMIN_ID = 'u1';

/** The seed: the root super admin, a manager and a cashier (`RBAC_SPEC.md` §7). */
export const DEMO_USERS: readonly DemoUser[] = [
  {
    id: SUPER_ADMIN_ID,
    name: 'Admin Principal',
    email: 'admin@pos.local',
    role: 'superadmin',
    active: true,
    permissions: ALL_PERMISSIONS,
  },
  {
    id: 'u2',
    name: 'Sophie Martin',
    email: 'sophie.martin@pos.local',
    role: 'manager',
    active: true,
    permissions: roleDefaultPermissions('manager'),
  },
  {
    id: 'u3',
    name: 'Karim Ben Ali',
    email: 'karim.benali@pos.local',
    role: 'cashier',
    active: true,
    permissions: normalisePermissions(['dashboard.read', 'inventory.read', 'sales.read', 'sales.write']),
  },
];

/** Initials for an avatar: first letters of the first two words. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}
