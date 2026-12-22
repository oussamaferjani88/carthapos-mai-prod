/**
 * Authentication and authorisation for every BI route (/api/bi*, /api/bi-uploads,
 * /api/bi-requests).
 *
 * Unlike the global AUTH_REQUIRED gate, these routes ALWAYS require a signed-in user:
 *   - the identity comes ONLY from the verified sign-in JWT (Authorization: Bearer, or the
 *     admin's HttpOnly session cookie) — never from an X-User-Id header, a query parameter
 *     or a body field;
 *   - the user is re-read from the database (it must still exist and be active), and the
 *     role used is the database role, not the one inside the token;
 *   - a BI admin (SUPER_ADMIN / ADMIN / BI_SPECIALIST) has `req.bi.isAdmin = true` and
 *     `req.bi.clientId = null`; anyone else must own a Client row, whose id becomes
 *     `req.bi.clientId` (the caller's tenant). A signed-in user without a client is refused.
 *   - no token → 401. A missing identity is never treated as admin.
 *
 * Dev-only escape hatch: BI_DEV_AUTH_BYPASS=true (default off) lets token-less requests in
 * as a dev admin, ONLY when NODE_ENV is not "production" (server.js refuses to start in
 * production with it set). It never grants a client identity.
 */

const { resolveSession } = require('./session');

const BI_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BI_SPECIALIST'];

function devBypassEnabled() {
  return process.env.BI_DEV_AUTH_BYPASS === 'true' && process.env.NODE_ENV !== 'production';
}

function unauthorized(res, code = 'NOT_AUTHENTICATED') {
  return res.status(401).json({ error: 'Authentication required.', code });
}

async function biAuthenticate(req, res, next) {
  try {
    // Same identity as every other route (middleware/session.js): verified token, user
    // re-read from the database, DB role, revoked tokens refused.
    const session = await resolveSession(req);
    if (!session.hadToken) {
      if (devBypassEnabled()) {
        req.bi = { isAdmin: true, clientId: null, userId: null, role: 'DEV_BYPASS' };
        return next();
      }
      return unauthorized(res, 'NO_TOKEN');
    }
    if (!session.user) return unauthorized(res, session.error || 'INVALID_TOKEN');
    const user = session.user;

    req.user = user;
    if (BI_ADMIN_ROLES.includes(user.role)) {
      req.bi = { isAdmin: true, clientId: null, userId: user.id, role: user.role };
      return next();
    }
    if (!user.clientId) {
      return res.status(403).json({ error: 'This account has no client; BI data is not available.', code: 'NO_CLIENT' });
    }
    req.bi = { isAdmin: false, clientId: user.clientId, userId: user.id, role: user.role };
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Admin-only routes: a client token gets 403. Must follow biAuthenticate. */
function requireBiAdmin(req, res, next) {
  if (req.bi && req.bi.isAdmin) return next();
  return res.status(403).json({ error: 'Access denied. BI administrator role required.', code: 'INSUFFICIENT_PERMISSIONS' });
}

/**
 * Ownership: true when the caller may see a record belonging to `recordClientId`.
 * Admins see everything; a client only its own records. Callers answer 404 on false, so
 * another client's id is indistinguishable from an id that does not exist.
 */
function ownsClient(req, recordClientId) {
  if (!req.bi) return false;
  if (req.bi.isAdmin) return true;
  return recordClientId != null && String(recordClientId) === String(req.bi.clientId);
}

/**
 * The client scope for list/aggregate queries: a client is always scoped to itself
 * (any clientId it sends is ignored); an admin may pass one to filter, or none for all.
 */
function scopedClientId(req, requestedClientId) {
  if (!req.bi) return '__none__';
  if (!req.bi.isAdmin) return req.bi.clientId;
  return requestedClientId ? String(requestedClientId) : null;
}

function notFound(res, what = 'Not found') {
  return res.status(404).json({ error: what });
}

module.exports = {
  biAuthenticate,
  requireBiAdmin,
  ownsClient,
  scopedClientId,
  notFound,
  devBypassEnabled,
  BI_ADMIN_ROLES,
};
