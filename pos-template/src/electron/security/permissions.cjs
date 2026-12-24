/**
 * The template's permission model, for the MAIN process.
 *
 * Mirrors src/lib/permissions.js and src/contexts/PermissionsContext.jsx (the
 * renderer's model, documented in frontend/src/features/pos-builder/RBAC_SPEC.md):
 *   - admin and superadmin may do everything;
 *   - a user with NO user_modules rows gets the role defaults (manager: everything but
 *     user-management; cashier and server: sales (all), tables (read) and kitchen (read, update));
 *   - a user WITH rows is strict: the canonical module's row, a missing module = nothing.
 * Module names go through the same aliases (pos → sales, products → inventory...).
 * Keep the two files in step; tests/unit/mainPermissions.test.js pins the table.
 */

const MODULE_ALIASES = {
  pos: 'sales',
  caisse: 'sales',
  vente: 'sales',
  ventes: 'sales',
  'customer-management': 'customers',
  'gift-cards': 'gift_cards',
  'menu-management': 'products',
  menu: 'products',
  products: 'inventory',
};

const ACTIONS = ['read', 'create', 'update', 'delete'];
const ALL = Object.freeze({ read: true, create: true, update: true, delete: true });
const NONE = Object.freeze({ read: false, create: false, update: false, delete: false });
const READ_ONLY = Object.freeze({ read: true, create: false, update: false, delete: false });
const CASHIER_DEFAULTS = { sales: ALL, tables: READ_ONLY, kitchen: Object.freeze({ read: true, create: false, update: true, delete: false }) };

function canonicalModule(name) {
  const seen = new Set();
  let key = String(name || '');
  while (MODULE_ALIASES[key] && !seen.has(key)) {
    seen.add(key);
    key = MODULE_ALIASES[key];
  }
  return key;
}

const isAdminRole = (role) => role === 'admin' || role === 'superadmin';

function roleDefaults(role, moduleKey) {
  const key = canonicalModule(moduleKey);
  if (isAdminRole(role)) return ALL;
  if (role === 'manager') return key === 'user-management' ? NONE : ALL;
  return CASHIER_DEFAULTS[key] || NONE;
}

/** user_modules rows → { canonicalModule: {read, create, update, delete} } (OR-merged, as the renderer does). */
function permissionMap(rows) {
  const map = {};
  for (const row of rows || []) {
    const key = canonicalModule(row.module_name);
    const previous = map[key] || NONE;
    map[key] = {
      read: previous.read || Number(row.can_read) === 1,
      create: previous.create || Number(row.can_create) === 1,
      update: previous.update || Number(row.can_update) === 1,
      delete: previous.delete || Number(row.can_delete) === 1,
    };
  }
  return map;
}

/**
 * Whether an identity { role, permissions, hasRows } may do `action` on `moduleKey`.
 * "Écriture" in the admin dialog grants create + update (+ delete); handlers that
 * change data ask for the specific action.
 */
function can(identity, moduleKey, action) {
  if (!identity || !ACTIONS.includes(action)) return false;
  if (isAdminRole(identity.role)) return true;
  const key = canonicalModule(moduleKey);
  const rights = identity.hasRows ? identity.permissions?.[key] || NONE : roleDefaults(identity.role, key);
  return rights[action] === true;
}

module.exports = { MODULE_ALIASES, ACTIONS, canonicalModule, isAdminRole, roleDefaults, permissionMap, can };
