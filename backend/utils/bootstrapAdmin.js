/**
 * Production bootstrap of the first SUPER_ADMIN, and removal of the old default account.
 *
 *  - When no active SUPER_ADMIN exists, one is created from ADMIN_INITIAL_USERNAME,
 *    ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD. The password must pass the policy
 *    (utils/passwordPolicy.js). Missing or weak → the server refuses to start.
 *  - A legacy account "admin" whose password is still "admin123" is deactivated (its
 *    sessions end with it).
 * Runs in production only: a developer's local database is never changed by a boot.
 */
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const { checkPassword } = require('./passwordPolicy');

const prisma = new PrismaClient();

/** @returns {Promise<{ errors: string[], notes: string[] }>} */
async function bootstrapAdmin(env = process.env) {
  const errors = [];
  const notes = [];
  if (env.NODE_ENV !== 'production') return { errors, notes };

  const legacy = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (legacy && legacy.isActive && (await bcrypt.compare('admin123', legacy.password))) {
    await prisma.user.update({ where: { id: legacy.id }, data: { isActive: false, tokenVersion: { increment: 1 } } });
    notes.push('legacy account "admin" with the default password admin123 deactivated');
  }

  const existing = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } });
  if (existing) return { errors, notes };

  const username = env.ADMIN_INITIAL_USERNAME;
  const email = env.ADMIN_INITIAL_EMAIL;
  const password = env.ADMIN_INITIAL_PASSWORD;
  if (!username || !email || !password) {
    errors.push('No active SUPER_ADMIN exists: set ADMIN_INITIAL_USERNAME, ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD to create the first one.');
    return { errors, notes };
  }
  const policy = checkPassword(password, { username, email });
  if (!policy.ok) {
    errors.push(`ADMIN_INITIAL_PASSWORD is refused: ${policy.reason}`);
    return { errors, notes };
  }
  const hashed = await bcrypt.hash(password, 12);
  const taken = await prisma.user.findFirst({ where: { OR: [{ username }, { email }] } });
  if (taken) {
    await prisma.user.update({ where: { id: taken.id }, data: { role: 'SUPER_ADMIN', isActive: true, password: hashed, emailVerifiedAt: taken.emailVerifiedAt || new Date(), tokenVersion: { increment: 1 } } });
    notes.push(`existing account ${taken.username} made the SUPER_ADMIN (ADMIN_INITIAL_*)`);
  } else {
    await prisma.user.create({ data: { username, email, password: hashed, role: 'SUPER_ADMIN', isActive: true, emailVerifiedAt: new Date() } });
    notes.push(`SUPER_ADMIN ${username} created from ADMIN_INITIAL_*`);
  }
  return { errors, notes };
}

module.exports = { bootstrapAdmin };
