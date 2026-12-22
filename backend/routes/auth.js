const express = require('express');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const {
  generateToken,
  setAuthCookie,
  clearAuthCookie,
} = require('../middleware/auth');
const { getUserPermissionKeys } = require('../middleware/permissions');
const { PERMISSION_CATALOG } = require('../utils/permissionCatalog');
const authTokens = require('../services/authTokens');
const { AffiliateError, signupCode } = require('../services/affiliate');
const { sendMail, canDeliver } = require('../services/mailer');
const { enforcePassword } = require('../utils/passwordPolicy');
const limits = require('../middleware/limits');
const jwt = require('jsonwebtoken');

const router = express.Router();
const prisma = new PrismaClient();

// Access: security/routeRules.js. Sign-up policy (TASK: registration takeover):
//  - a sign-up ALWAYS creates a new client. It never attaches to an existing client: when
//    the e-mail already belongs to a user or a client, nothing is created (the answer is the
//    same as for a new address, so addresses cannot be probed);
//  - the account cannot act until its e-mail is verified (signed link, 24 h);
//  - a client created by an admin joins through an INVITATION (POST /api/clients/:id/invite,
//    7 days, single use), never through sign-up;
//  - public sign-up is on only when a mail transport can deliver the link (in production:
//    MAIL_TRANSPORT=smtp and PUBLIC_SIGNUP_ENABLED=true); else clients join by invitation.
//  - local testing only: DEV_SKIP_EMAIL_VERIFICATION=true opens sign-up with no e-mail at all;
//    the account is verified at once. Ignored when NODE_ENV is "production", and the server
//    refuses to start there with it set (security/startupChecks.js).

const skipEmailVerification = () =>
  process.env.DEV_SKIP_EMAIL_VERIFICATION === 'true' && process.env.NODE_ENV !== 'production';
const signupEnabled = () => {
  if (skipEmailVerification()) return true;
  const flag = process.env.PUBLIC_SIGNUP_ENABLED;
  if (flag === 'false') return false;
  if (process.env.NODE_ENV === 'production') return flag === 'true' && canDeliver();
  return canDeliver();
};
const publicUrl = (p) => `${String(process.env.APP_PUBLIC_URL || 'http://localhost:8080').replace(/\/+$/, '')}${p}`;
const apiUrl = (p) => `${String(process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/+$/, '')}${p}`;
// Login failures, lockouts and password changes go to the admin audit log (services/auditLog.js,
// item 5); until it exists, a log line.
async function audit(req, entry) {
  try {
    const log = require('../services/auditLog');
    await log.record(req, entry);
  } catch {
    if (entry.result !== 'SUCCESS') console.warn(`[AUTH] ${entry.action} ${entry.result} ${entry.targetId || ''}`);
  }
}
const PENDING = 'If this address can be used, a verification link has been sent to it. Open it to activate the account.';

async function sendVerification(user) {
  const { token } = await authTokens.issue('VERIFY_EMAIL', { email: user.email, userId: user.id });
  await sendMail({
    to: user.email,
    subject: 'CarthaPOS — confirmez votre adresse e-mail',
    text: `Bonjour ${user.username},\n\nConfirmez votre adresse pour activer votre compte :\n${apiUrl(`/api/auth/verify-email?token=${token}`)}\n\nCe lien expire dans 24 heures.`,
  });
}

// What the person says they are; it gives no right and no rate.
const accountTypeOf = (value) => ({ business: 'BUSINESS', reseller: 'RESELLER' }[value] || 'NORMAL');

// POST /api/auth/register — a NEW client user + a NEW Client row, unverified
router.post('/register', limits.registerPerIp, async (req, res) => {
  try {
    if (!signupEnabled()) {
      return res.status(403).json({ error: 'Public sign-up is closed. Ask CarthaPOS for an invitation.', code: 'SIGNUP_DISABLED' });
    }
    const { username, email, password, businessName, phone, address, accountType, referralCode } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'username, email, and password are required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    if (!enforcePassword(res, password, { username, email: cleanEmail })) return undefined;
    const referredBy = await signupCode(referralCode);

    const usernameTaken = await prisma.user.findFirst({ where: { username: String(username) }, select: { id: true } });
    if (usernameTaken) {
      return res.status(409).json({ error: 'This username is already taken', code: 'USERNAME_TAKEN' });
    }
    const emailUser = await prisma.user.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' } }, select: { id: true } });
    const emailClient = await prisma.client.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' } }, select: { id: true } });
    if (emailUser || emailClient) {
      // Never attach to an existing client or user, and answer exactly like a new address.
      return res.status(202).json({ success: true, data: { pending: true, message: PENDING } });
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);
    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { username: String(username), email: cleanEmail, password: hashedPassword, role: 'CLIENT', isActive: true, emailVerifiedAt: skipEmailVerification() ? new Date() : null, accountType: accountTypeOf(accountType), referredBy },
      });
      await tx.client.create({
        data: { name: businessName || String(username), email: cleanEmail, phone: phone ? String(phone).slice(0, 40) : null, address: address ? String(address).slice(0, 300) : null, userId: u.id },
      });
      return u;
    });
    if (skipEmailVerification()) {
      // Local testing: no e-mail; the account can sign in right away.
      return res.status(201).json({ success: true, data: { pending: false, message: 'Compte créé. Vous pouvez vous connecter.' } });
    }
    await sendVerification(user);
    return res.status(202).json({ success: true, data: { pending: true, message: PENDING } });
  } catch (error) {
    if (error instanceof AffiliateError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[AUTH] Register failed:', error);
    return res.status(500).json({ error: 'Failed to register user' });
  }
});

async function verifyEmailToken(raw) {
  const row = await authTokens.consume('VERIFY_EMAIL', raw);
  if (!row || !row.userId) return false;
  const updated = await prisma.user.updateMany({ where: { id: row.userId, email: row.email }, data: { emailVerifiedAt: new Date() } });
  return updated.count === 1;
}

// GET /api/auth/verify-email?token= — the link in the e-mail; redirects to the portal login
router.get('/verify-email', limits.verifyPerIp, async (req, res) => {
  try {
    const ok = await verifyEmailToken(req.query.token);
    return res.redirect(302, publicUrl(`/login?verified=${ok ? '1' : '0'}`));
  } catch (error) {
    console.error('[AUTH] Verify failed:', error);
    return res.redirect(302, publicUrl('/login?verified=0'));
  }
});

// POST /api/auth/verify-email {token}
router.post('/verify-email', limits.verifyPerIp, async (req, res) => {
  try {
    const ok = await verifyEmailToken(req.body && req.body.token);
    if (!ok) return res.status(400).json({ error: 'Invalid or expired link', code: 'INVALID_TOKEN' });
    return res.json({ success: true });
  } catch (error) {
    console.error('[AUTH] Verify failed:', error);
    return res.status(500).json({ error: 'Failed to verify' });
  }
});

// POST /api/auth/resend-verification {email} — always the same answer
router.post('/resend-verification', limits.resendPerIp, async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    if (email && signupEnabled()) {
      const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, emailVerifiedAt: null, isActive: true } });
      if (user) await sendVerification(user);
    }
    return res.status(202).json({ success: true, data: { pending: true, message: PENDING } });
  } catch (error) {
    console.error('[AUTH] Resend failed:', error);
    return res.status(500).json({ error: 'Failed to resend' });
  }
});

// GET /api/auth/invite?token= — what the invitation is for (to prefill the form)
router.get('/invite', limits.invitePerIp, async (req, res) => {
  try {
    const row = await authTokens.peek('INVITE', req.query.token);
    if (!row) return res.status(404).json({ error: 'Invalid or expired invitation', code: 'INVALID_TOKEN' });
    const client = row.clientId ? await prisma.client.findUnique({ where: { id: row.clientId }, select: { name: true, email: true, userId: true } }) : null;
    if (!client || client.userId) return res.status(404).json({ error: 'Invalid or expired invitation', code: 'INVALID_TOKEN' });
    return res.json({ success: true, data: { email: client.email, clientName: client.name } });
  } catch (error) {
    console.error('[AUTH] Invite lookup failed:', error);
    return res.status(500).json({ error: 'Failed to read invitation' });
  }
});

// POST /api/auth/accept-invite {token, username, password} — the account of an
// admin-created client. The link went to that client's address: the e-mail is verified.
router.post('/accept-invite', limits.invitePerIp, async (req, res) => {
  try {
    const { token, username, password, referralCode } = req.body || {};
    if (!token || !username || !password) {
      return res.status(400).json({ error: 'token, username and password are required' });
    }
    const pending = await authTokens.peek('INVITE', token);
    if (!enforcePassword(res, password, { username, email: pending && pending.email })) return undefined;
    const usernameTaken = await prisma.user.findFirst({ where: { username: String(username) }, select: { id: true } });
    if (usernameTaken) return res.status(409).json({ error: 'This username is already taken', code: 'USERNAME_TAKEN' });
    const referredBy = await signupCode(referralCode); // before the link is used up
    const row = await authTokens.consume('INVITE', token);
    if (!row || !row.clientId) return res.status(400).json({ error: 'Invalid or expired invitation', code: 'INVALID_TOKEN' });
    const hashedPassword = await bcrypt.hash(String(password), 10);
    const user = await prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: row.clientId } });
      if (!client || client.userId || String(client.email).toLowerCase() !== String(row.email).toLowerCase()) return null;
      const emailUser = await tx.user.findFirst({ where: { email: { equals: client.email, mode: 'insensitive' } }, select: { id: true } });
      if (emailUser) return null;
      const u = await tx.user.create({
        data: { username: String(username), email: client.email, password: hashedPassword, role: 'CLIENT', isActive: true, emailVerifiedAt: new Date(), referredBy },
      });
      await tx.client.update({ where: { id: client.id }, data: { userId: u.id } });
      return u;
    });
    if (!user) return res.status(400).json({ error: 'Invalid or expired invitation', code: 'INVALID_TOKEN' });
    return res.status(201).json({ success: true, data: { user: { id: user.id, username: user.username, email: user.email, role: user.role } } });
  } catch (error) {
    if (error instanceof AffiliateError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[AUTH] Accept invite failed:', error);
    return res.status(500).json({ error: 'Failed to accept invitation' });
  }
});

// POST /api/auth/login — username or email + password
// Limits: 20 failures / 15 min per IP, 10 per identifier, and the account itself is locked
// for 15 min after 5 consecutive failures (middleware/limits.js). The JWT goes in the
// HttpOnly cookie; it is also returned in the body only when the caller asks for bearer
// mode (the client portal keeps it in localStorage: tokenTransport: 'bearer').
router.post('/login', limits.loginPerIp, limits.loginPerIdentifier, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const identifier = username || (req.body && req.body.email);

    if (!identifier || !password) {
      return res.status(400).json({ error: 'username and password are required' });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
    });
    if (!user || !user.isActive) {
      await audit(req, { action: 'auth.login', result: 'FAILURE', targetType: 'user', targetId: user ? user.id : null, details: { identifier: String(identifier).slice(0, 120), reason: user ? 'inactive' : 'unknown' } });
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.max(1, Math.ceil((user.lockedUntil - Date.now()) / 60000));
      await audit(req, { action: 'auth.login', result: 'DENIED', targetType: 'user', targetId: user.id, details: { reason: 'locked' } });
      res.setHeader('Retry-After', String(minutesLeft * 60));
      return res.status(429).json({ error: `Too many failed attempts. This account is locked for ${minutesLeft} more minute(s).`, code: 'ACCOUNT_LOCKED', retryAfterSeconds: minutesLeft * 60 });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      const failures = (user.lockedUntil && user.lockedUntil <= new Date() ? 0 : user.failedLoginCount) + 1;
      const lock = failures >= limits.LOCKOUT.maxFailures;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: lock ? 0 : failures, lockedUntil: lock ? new Date(Date.now() + limits.LOCKOUT.lockMs) : null },
      });
      await audit(req, { action: lock ? 'auth.lockout' : 'auth.login', result: 'FAILURE', targetType: 'user', targetId: user.id, details: { failures } });
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (!user.emailVerifiedAt) {
      return res.status(403).json({ error: 'Confirm your e-mail address first (see the link we sent).', code: 'EMAIL_NOT_VERIFIED' });
    }

    const token = generateToken(user);
    // Bearer mode (the portal) keeps the token in the page and gets no cookie: the cookie is
    // the admin's session only. Without bearer mode the token never appears in the body.
    const bearer = req.body && req.body.tokenTransport === 'bearer';
    if (!bearer) setAuthCookie(res, token);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date(), failedLoginCount: 0, lockedUntil: null },
    });

    const client = await prisma.client.findUnique({
      where: { userId: user.id },
      select: { id: true, name: true, email: true },
    });

    let permissions = [];
    if (user.role === 'SUPER_ADMIN') {
      permissions = PERMISSION_CATALOG.map((p) => p.key);
    } else {
      permissions = await getUserPermissionKeys(user.id);
    }

    res.json({
      success: true,
      data: {
        ...(bearer ? { token } : {}),
        user: { id: user.id, username: user.username, email: user.email, role: user.role, permissions },
        client,
      },
    });
  } catch (error) {
    console.error('[AUTH] Login failed:', error);
    res.status(500).json({ error: 'Failed to login' });
  }
});

/** Revoke exactly this token (its jti) until it would have expired anyway. */
async function revokeCurrentToken(req) {
  const { extractToken, JWT_SECRET } = require('../middleware/auth');
  const raw = extractToken(req);
  if (!raw) return false;
  let decoded;
  try { decoded = jwt.verify(raw, JWT_SECRET); } catch { return false; }
  if (!decoded || !decoded.jti || !decoded.id) return false;
  const expiresAt = new Date((decoded.exp || Math.floor(Date.now() / 1000) + 12 * 3600) * 1000);
  await prisma.revokedToken.upsert({ where: { jti: String(decoded.jti) }, update: {}, create: { jti: String(decoded.jti), userId: String(decoded.id), expiresAt } });
  await prisma.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return true;
}

// POST /api/auth/logout — revoke the token (cookie or bearer) and clear the cookie
router.post('/logout', async (req, res) => {
  try {
    await revokeCurrentToken(req);
  } catch (error) {
    console.error('[AUTH] Logout revoke failed:', error);
  }
  clearAuthCookie(res);
  res.json({ success: true, message: 'Logged out' });
});

// PUT /api/auth/password {currentPassword, newPassword} — ends every session (version
// bump) and signs this one in again.
router.put('/password', async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !currentPassword || !(await bcrypt.compare(String(currentPassword), user.password))) {
      return res.status(400).json({ error: 'The current password is wrong', code: 'WRONG_PASSWORD' });
    }
    if (!enforcePassword(res, newPassword, { username: user.username, email: user.email })) return undefined;
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(String(newPassword), 10), passwordChangedAt: new Date(), tokenVersion: { increment: 1 } },
    });
    await audit(req, { action: 'auth.password.change', result: 'SUCCESS', targetType: 'user', targetId: user.id });
    const token = generateToken(updated);
    const bearer = req.body && req.body.tokenTransport === 'bearer';
    if (!bearer) setAuthCookie(res, token);
    return res.json({ success: true, data: bearer ? { token } : {} });
  } catch (error) {
    console.error('[AUTH] Password change failed:', error);
    return res.status(500).json({ error: 'Failed to change password' });
  }
});

// POST /api/auth/password-reset/request {email} — same answer for every address
router.post('/password-reset/request', limits.resetRequestPerIp, async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    // Said before looking at the address, so it tells nothing about it.
    if (!canDeliver()) return res.status(503).json({ error: 'No e-mail can be sent from this server.', code: 'MAIL_NOT_CONFIGURED' });
    if (email) {
      const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, isActive: true } });
      if (user) {
        const { token } = await authTokens.issue('PASSWORD_RESET', { email: user.email, userId: user.id });
        await sendMail({
          to: user.email,
          subject: 'CarthaPOS — réinitialisation du mot de passe',
          text: `Bonjour ${user.username},\n\nPour choisir un nouveau mot de passe :\n${publicUrl(`/reset-password?token=${token}`)}\n\nCe lien expire dans 1 heure. Si vous n'avez rien demandé, ignorez ce message.`,
        });
      }
    }
    return res.status(202).json({ success: true, data: { message: 'If this address has an account, a reset link has been sent to it.' } });
  } catch (error) {
    console.error('[AUTH] Reset request failed:', error);
    return res.status(500).json({ error: 'Failed to request a reset' });
  }
});

// POST /api/auth/password-reset/confirm {token, password} — ends every session
router.post('/password-reset/confirm', limits.resetConfirmPerIp, async (req, res) => {
  try {
    const { token, password } = req.body || {};
    const pending = await authTokens.peek('PASSWORD_RESET', token);
    if (!pending || !pending.userId) return res.status(400).json({ error: 'Invalid or expired link', code: 'INVALID_TOKEN' });
    const user = await prisma.user.findUnique({ where: { id: pending.userId } });
    if (!user) return res.status(400).json({ error: 'Invalid or expired link', code: 'INVALID_TOKEN' });
    if (!enforcePassword(res, password, { username: user.username, email: user.email })) return undefined;
    const row = await authTokens.consume('PASSWORD_RESET', token);
    if (!row) return res.status(400).json({ error: 'Invalid or expired link', code: 'INVALID_TOKEN' });
    await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(String(password), 10), passwordChangedAt: new Date(), tokenVersion: { increment: 1 }, failedLoginCount: 0, lockedUntil: null,
        // The link was opened from that mailbox: the address is confirmed too.
        emailVerifiedAt: user.emailVerifiedAt || new Date() },
    });
    await audit(req, { action: 'auth.password.reset', result: 'SUCCESS', targetType: 'user', targetId: user.id });
    return res.json({ success: true });
  } catch (error) {
    console.error('[AUTH] Reset confirm failed:', error);
    return res.status(500).json({ error: 'Failed to reset the password' });
  }
});

// GET /api/auth/me — current user + client (strict authentication)
router.get('/me', async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, username: true, email: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const client = await prisma.client.findUnique({
      where: { userId: user.id },
      select: { id: true, name: true, email: true, phone: true },
    });

    let permissions = [];
    if (user.role === 'SUPER_ADMIN') {
      permissions = PERMISSION_CATALOG.map((p) => p.key);
    } else {
      permissions = await getUserPermissionKeys(user.id);
    }

    res.json({ success: true, data: { user: { ...user, permissions }, client } });
  } catch (error) {
    console.error('[AUTH] Me failed:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

module.exports = router;
