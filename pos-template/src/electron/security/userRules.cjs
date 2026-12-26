/**
 * Who may create, edit, deactivate or delete whom (SHIP_PLAN.md §7, M7), enforced in
 * the main process from the template's model (RBAC_SPEC.md §1, §4, §5;
 * UserManagementAdvanced.jsx):
 *
 *  - The super admin (role `superadmin`, the first user) cannot be edited by anyone
 *    else, and can never be demoted, deactivated or deleted — so the last super admin
 *    is always protected. `superadmin` can never be assigned.
 *  - Nobody deactivates or deletes their own account, or changes their own role,
 *    active status or permissions. Own profile, password, PIN and avatar stay allowed.
 *  - The super admin manages everyone else; only he creates or manages admins.
 *  - An admin manages managers and cashiers only.
 *  - Managers and cashiers manage nobody — unless the super admin granted them the
 *    `user-management` permission (the template's "Gestion des utilisateurs"), and then
 *    managers and cashiers only, never permissions (canManagePermsOf → false).
 *
 * `checkUserAction` is pure (returns null when allowed, else the reason); the caller
 * reads the actor from the main-process session and the target from the database.
 */

const { tr } = require('../i18n/index.cjs');
const { can, isAdminRole } = require('./permissions.cjs');

/** action → the user-management right a granted non-admin needs. */
const GRANT_FOR = { create: 'create', update: 'update', delete: 'delete', password: 'update', pin: 'update', avatar: 'update' };

const changesRole = (target, changes) => changes?.role !== undefined && changes.role !== target?.role;
const changesActive = (target, changes) => changes?.is_active !== undefined && Boolean(changes.is_active) !== Boolean(Number(target?.is_active));

/**
 * @param {{ actor: { userId, role, permissions, hasRows }, target: { id, role, is_active } | null,
 *           action: 'create'|'update'|'delete'|'password'|'pin'|'avatar'|'permissions', changes?: object }} input
 * @returns {string|null} the refusal reason, or null when allowed
 */
function checkUserAction({ actor, target, action, changes = {} }) {
  if (!actor) return tr('non authentifié');
  const self = target && Number(target.id) === Number(actor.userId);

  if (self) {
    if (action === 'delete') return tr('vous ne pouvez pas désactiver ni supprimer votre propre compte');
    if (action === 'permissions') return tr('vous ne pouvez pas modifier vos propres permissions');
    if (action === 'update' && (changesRole(target, changes) || changesActive(target, changes))) {
      return tr('vous ne pouvez pas modifier votre propre rôle ni votre propre statut');
    }
    return null; // own profile, password, PIN, avatar
  }

  if (target?.role === 'superadmin') {
    return tr('le super administrateur ne peut être ni modifié, ni rétrogradé, ni désactivé, ni supprimé');
  }
  if ((action === 'create' || action === 'update') && changes?.role === 'superadmin') {
    return tr('le rôle super administrateur ne peut pas être attribué');
  }

  if (actor.role === 'superadmin') return null;

  const touchesAdmin = isAdminRole(target?.role) || isAdminRole(changes?.role);
  if (actor.role === 'admin') {
    return touchesAdmin ? tr('seul le super administrateur gère les comptes administrateur') : null;
  }

  // Managers and cashiers: nobody, unless granted "gestion des utilisateurs".
  if (action === 'permissions') return tr('seuls les administrateurs modifient les permissions');
  if (!can(actor, 'user-management', GRANT_FOR[action] || 'update')) {
    return tr('permission « gestion des utilisateurs » requise');
  }
  return touchesAdmin ? tr('seul le super administrateur gère les comptes administrateur') : null;
}

module.exports = { checkUserAction };
