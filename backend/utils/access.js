/**
 * Who may act on what. Shared by the route guard and the handlers that check ownership.
 *
 *  - SUPER_ADMIN: everything.
 *  - ADMIN / MANAGER / BI_SPECIALIST (staff): what their app_permissions rows grant.
 *  - CLIENT: only records of the client it owns (and only where a route allows owners).
 */
const { resolveSession, STAFF_ROLES } = require('../middleware/session');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const PERMISSION_HOLDER_ROLES = ['ADMIN', 'MANAGER', 'BI_SPECIALIST'];

async function permissionKeysOf(user) {
  if (!user) return [];
  if (user._permissionKeys) return user._permissionKeys;
  const rows = await prisma.userPermission.findMany({
    where: { userId: user.id },
    select: { permission: { select: { key: true } } },
  });
  user._permissionKeys = rows.map((r) => r.permission.key);
  return user._permissionKeys;
}

/**
 * Explicit allow list per role: the permission families a role may ever use, whatever rows
 * it holds. ADMIN: all. MANAGER: the business back-office (no BI work, no account admin).
 * BI_SPECIALIST: the BI flow only (no licence, client, POS or USB work).
 */
const ROLE_PERMISSION_SCOPE = {
  ADMIN: null,
  MANAGER: ['dashboard', 'clients', 'licenses', 'modules', 'pos', 'usb', 'reports', 'products', 'inventory'],
  BI_SPECIALIST: ['dashboard', 'bi', 'reports'],
};
function roleMayHold(role, key) {
  const scope = ROLE_PERMISSION_SCOPE[role];
  if (scope === undefined) return false;
  if (scope === null || !key) return true;
  return scope.includes(String(key).split('.')[0]);
}

/** True when `user` may use `key` as staff. A CLIENT never may. */
async function hasPermission(user, key) {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (!PERMISSION_HOLDER_ROLES.includes(user.role)) return false;
  if (!roleMayHold(user.role, key)) return false;
  if (!key) return true;
  return (await permissionKeysOf(user)).includes(key);
}

/**
 * Decide access to one licence row.
 * @returns {Promise<'ok'|'forbidden'|'not-found'>}  'not-found' for a client looking at
 *   another client's licence, so an id that exists is indistinguishable from one that doesn't.
 */
async function licenceDecision(user, licence, { permission, allowOwner }) {
  if (!user || !licence) return 'not-found';
  if (STAFF_ROLES.includes(user.role)) return (await hasPermission(user, permission)) ? 'ok' : 'forbidden';
  if (allowOwner && user.clientId && licence.clientId === user.clientId) return 'ok';
  return allowOwner ? 'not-found' : 'forbidden';
}

const LICENCE_SELECT = {
  id: true, clientId: true, licenseKey: true, isActive: true,
  buildProjectPath: true, buildProjectName: true, buildRunId: true, buildStatus: true,
};

/**
 * Find the licence a POS request is about, from the caller's own data only.
 * `legacyPath` (the portal's old ?path=) is only a LOOKUP KEY compared with the stored
 * buildProjectPath; it is never used as a filesystem path.
 * @returns {Promise<{ licence?: object, status?: number, error?: string }>}
 */
async function licenceForRequest(req, { licenceId, legacyPath, permission, allowOwner }) {
  const s = await resolveSession(req);
  if (!s.user) return { status: 401, error: 'Authentication required.' };
  req.user = s.user;
  // Staff-only actions: a client is refused before anything is looked up.
  if (!allowOwner && !STAFF_ROLES.includes(s.user.role)) return { status: 403, error: 'Access denied. Insufficient permissions.' };
  let licence = null;
  if (licenceId) {
    licence = await prisma.license.findUnique({ where: { id: String(licenceId) }, select: LICENCE_SELECT });
  } else if (legacyPath) {
    licence = await prisma.license.findFirst({ where: { buildProjectPath: String(legacyPath) }, select: LICENCE_SELECT });
  } else {
    // Without a licence there is nothing a client may touch.
    return s.user.role === 'CLIENT' ? { status: 403, error: 'A licence of your own is required.' } : { status: 400, error: 'licenseId is required' };
  }
  const d = await licenceDecision(s.user, licence, { permission, allowOwner });
  if (d === 'ok') return { licence };
  if (d === 'forbidden') return { status: 403, error: 'Access denied. Insufficient permissions.' };
  return { status: 404, error: 'License not found' };
}

module.exports = { LICENCE_SELECT, ROLE_PERMISSION_SCOPE, roleMayHold, hasPermission, permissionKeysOf, licenceDecision, licenceForRequest, PERMISSION_HOLDER_ROLES, prisma };
