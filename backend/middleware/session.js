/**
 * One way to know who is calling, for every route (BI and non-BI).
 *
 * The identity comes only from the verified sign-in JWT (Authorization: Bearer, or the
 * HttpOnly session cookie). The user is re-read from the database on every request: it must
 * still exist and be active, the database role wins over the token's, and the client the
 * user owns (if any) is attached. Never from an X-User-Id header, a query parameter or a body.
 */
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { extractToken, JWT_SECRET } = require('./auth');

const prisma = new PrismaClient();

const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BI_SPECIALIST'];

/**
 * @returns {Promise<{ user?: object, error?: string, hadToken: boolean }>}
 *   user: { id, username, email, role, clientId, isStaff, emailVerified, tokenId }
 */
async function resolveSession(req) {
  if (req._session) return req._session;
  const token = extractToken(req);
  if (!token) {
    req._session = { hadToken: false, error: 'NO_TOKEN' };
    return req._session;
  }
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    req._session = { hadToken: true, error: err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN' };
    return req._session;
  }
  if (!decoded || !decoded.id) {
    req._session = { hadToken: true, error: 'INVALID_TOKEN' };
    return req._session;
  }
  const user = await prisma.user.findUnique({
    where: { id: String(decoded.id) },
    select: { id: true, username: true, email: true, role: true, isActive: true, emailVerifiedAt: true, tokenVersion: true, client: { select: { id: true } } },
  });
  if (!user || user.isActive === false) {
    req._session = { hadToken: true, error: 'INVALID_TOKEN' };
    return req._session;
  }
  // An account whose e-mail is not verified cannot act (sign-up flow, routes/auth.js).
  if (!user.emailVerifiedAt) {
    req._session = { hadToken: true, error: 'EMAIL_NOT_VERIFIED' };
    return req._session;
  }
  // Revocation: every token has an id (jti) and the user's token version (tv). A token
  // without them predates revocation and is refused (sign in again). A logout revokes its
  // jti; a password change, deactivation or role change bumps the version (all sessions).
  if (!decoded.jti || decoded.tv === undefined || Number(decoded.tv) !== user.tokenVersion) {
    req._session = { hadToken: true, error: 'TOKEN_REVOKED' };
    return req._session;
  }
  const revoked = await prisma.revokedToken.findUnique({ where: { jti: String(decoded.jti) }, select: { jti: true } });
  if (revoked) {
    req._session = { hadToken: true, error: 'TOKEN_REVOKED' };
    return req._session;
  }
  req._session = {
    hadToken: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      clientId: user.client ? user.client.id : null,
      isStaff: STAFF_ROLES.includes(user.role),
      tokenId: decoded.jti || null,
      tokenVersion: user.tokenVersion,
      tokenExp: decoded.exp || null,
    },
  };
  return req._session;
}

/** Express middleware: 401 unless a valid session; sets req.user (DB role). */
async function requireUser(req, res, next) {
  try {
    const s = await resolveSession(req);
    if (!s.user) return res.status(401).json({ error: 'Authentication required.', code: s.error || 'NOT_AUTHENTICATED' });
    req.user = s.user;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { resolveSession, requireUser, STAFF_ROLES, prisma };
