/**
 * One-time links (e-mail verification, client invitation, password reset).
 * The token is 32 random bytes (base64url) that only travels in the link; the database keeps
 * its SHA-256. A token is single-use, typed and expires.
 */
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const TTL_MS = {
  VERIFY_EMAIL: 24 * 3600 * 1000,
  INVITE: 7 * 24 * 3600 * 1000,
  PASSWORD_RESET: 3600 * 1000,
};

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

/** @returns {Promise<{ token: string, expiresAt: Date }>} */
async function issue(type, { email, userId = null, clientId = null, createdById = null }) {
  if (!TTL_MS[type]) throw new Error(`unknown token type ${type}`);
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + TTL_MS[type]);
  // One live link per (type, address): older unused ones stop working.
  await prisma.authToken.updateMany({ where: { type, email, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.authToken.create({ data: { type, tokenHash: hashToken(token), email, userId, clientId, createdById, expiresAt } });
  return { token, expiresAt };
}

/**
 * Use a token once. Returns its row, or null when unknown, of another type, used or expired.
 * The update is conditional, so two concurrent uses cannot both succeed.
 */
async function consume(type, raw) {
  if (!raw || typeof raw !== 'string' || raw.length > 200) return null;
  const tokenHash = hashToken(raw);
  const row = await prisma.authToken.findUnique({ where: { tokenHash } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) return null;
  const done = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  return done.count === 1 ? row : null;
}

/** Look without using (to show an invitation's e-mail before the form is submitted). */
async function peek(type, raw) {
  if (!raw || typeof raw !== 'string' || raw.length > 200) return null;
  const row = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

module.exports = { issue, consume, peek, hashToken, TTL_MS };
