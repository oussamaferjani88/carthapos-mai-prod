/**
 * RBAC helpers.
 *
 * Access to every route is declared in security/routeRules.js and enforced by
 * security/routeGuard.js (deny by default). This file keeps the helpers the routes use:
 *
 *  - SUPER_ADMIN always passes (role-based full access).
 *  - ADMIN / MANAGER / BI_SPECIALIST users are checked against their stored
 *    `app_permissions` rows (granted explicitly).
 *  - A CLIENT never holds a staff permission: it reaches only public, signed-in and
 *    "own client" routes. (The old `requirePermissionForAdmin` let any non-staff session
 *    through; it is gone.)
 */
const { PrismaClient } = require('@prisma/client');
const { requireUser } = require('./session');
const { hasPermission, PERMISSION_HOLDER_ROLES } = require('../utils/access');

const prisma = new PrismaClient();

/**
 * Fetch the permission keys granted to a user (from app_permissions).
 * @param {string} userId
 * @returns {Promise<string[]>}
 */
async function getUserPermissionKeys(userId) {
  const rows = await prisma.userPermission.findMany({
    where: { userId },
    select: { permission: { select: { key: true } } },
  });
  return rows.map((r) => r.permission.key);
}

/** True when username matches the canonical SUPER_ADMIN (from env). */
function isCanonicalUsername(username) {
  return !!process.env.ADMIN_INITIAL_USERNAME && username === process.env.ADMIN_INITIAL_USERNAME;
}

function forbidden(res, requiredKey, userRole) {
  return res.status(403).json({
    error: 'Access denied. Insufficient permissions.',
    code: 'INSUFFICIENT_PERMISSIONS',
    requiredPermission: requiredKey,
    userRole: userRole || null,
  });
}

/** A valid session (DB-checked) AND the given staff permission. Deny by default. */
function requirePermission(permissionKey) {
  return (req, res, next) => requireUser(req, res, async () => {
    try {
      if (await hasPermission(req.user, permissionKey)) return next();
      return forbidden(res, permissionKey, req.user.role);
    } catch (error) {
      return next(error);
    }
  });
}

/** SUPER_ADMIN only. */
function requireSuperAdmin(req, res, next) {
  return requireUser(req, res, () => {
    if (req.user.role === 'SUPER_ADMIN') return next();
    return res.status(403).json({ error: 'Access denied. SUPER_ADMIN required.', code: 'SUPER_ADMIN_REQUIRED', userRole: req.user.role });
  });
}

module.exports = {
  getUserPermissionKeys,
  isCanonicalUsername,
  requirePermission,
  requireSuperAdmin,
  PERMISSION_HOLDER_ROLES,
};
