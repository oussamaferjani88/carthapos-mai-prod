/**
 * Production configuration checks. server.js refuses to start when any fails (exit 1),
 * printing every reason. Development is not checked (local defaults stay convenient).
 */
const { checkPassword } = require('../utils/passwordPolicy');

const PUBLIC_FALLBACK_SECRET = 'carthapos-secret-key-change-in-production-2025';

/** "8h" / "30m" / "3600" (seconds) → seconds; null when unreadable. */
function durationSeconds(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^(\d+)\s*([smhd])$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
}

function corsOriginErrors(raw) {
  const errors = [];
  const list = String(raw || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!list.length) errors.push('CORS_ORIGINS must list the exact https origins of the admin and the portal (comma-separated).');
  for (const o of list) {
    if (o.includes('*')) errors.push(`CORS_ORIGINS must not contain a wildcard (${o}).`);
    else if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) errors.push(`CORS_ORIGINS entries must be exact https origins (${o}).`);
    else if (/^https:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(o)) errors.push(`CORS_ORIGINS must not allow localhost in production (${o}).`);
  }
  return errors;
}

/** @returns {string[]} every reason the configuration is unsafe for production */
function productionConfigErrors(env = process.env) {
  if (env.NODE_ENV !== 'production') return [];
  const errors = [];
  if (env.AUTH_REQUIRED !== 'true') errors.push(`AUTH_REQUIRED must be "true" in production (it is "${env.AUTH_REQUIRED || ''}").`);
  if (!env.JWT_SECRET) errors.push('JWT_SECRET must be set in production (the built-in fallback secret is public).');
  else if (env.JWT_SECRET === PUBLIC_FALLBACK_SECRET || env.JWT_SECRET.length < 32) errors.push('JWT_SECRET must be a random value of at least 32 characters.');
  if (env.BI_DEV_AUTH_BYPASS === 'true') errors.push('BI_DEV_AUTH_BYPASS is a dev-only escape hatch and must not be set in production.');
  if (env.DEV_SKIP_EMAIL_VERIFICATION === 'true') errors.push('DEV_SKIP_EMAIL_VERIFICATION is for local testing (sign-up without e-mail verification) and must not be set in production.');
  const life = durationSeconds(env.JWT_EXPIRES_IN || '8h');
  if (life === null) errors.push(`JWT_EXPIRES_IN is not a duration ("${env.JWT_EXPIRES_IN}"; e.g. 8h).`);
  else if (life > 12 * 3600) errors.push(`JWT_EXPIRES_IN must be at most 12h in production (there is no refresh token; it is "${env.JWT_EXPIRES_IN}").`);
  errors.push(...corsOriginErrors(env.CORS_ORIGINS));
  const ss = String(env.AUTH_COOKIE_SAMESITE || 'strict').toLowerCase();
  if (!['strict', 'lax'].includes(ss)) errors.push(`AUTH_COOKIE_SAMESITE must be strict or lax ("${env.AUTH_COOKIE_SAMESITE}").`);
  const mail = String(env.MAIL_TRANSPORT || 'none').toLowerCase();
  if (['outbox', 'log'].includes(mail)) errors.push(`MAIL_TRANSPORT=${mail} is for development (it would keep one-time links on disk or in logs).`);
  if (mail === 'smtp') {
    const missing = require('../services/mailer').missingSmtp(env);
    if (missing.length) errors.push(`MAIL_TRANSPORT=smtp needs ${missing.join(' and ')}.`);
  }
  if (env.PUBLIC_SIGNUP_ENABLED === 'true') {
    const { canDeliver } = require('../services/mailer');
    if (!canDeliver()) errors.push('PUBLIC_SIGNUP_ENABLED=true needs a mail transport that delivers the verification link (none is configured): leave sign-up closed and invite clients.');
  }
  if (env.ADMIN_INITIAL_PASSWORD) {
    const r = checkPassword(env.ADMIN_INITIAL_PASSWORD, { username: env.ADMIN_INITIAL_USERNAME, email: env.ADMIN_INITIAL_EMAIL });
    if (!r.ok) errors.push(`ADMIN_INITIAL_PASSWORD is refused: ${r.reason}`);
  }
  if (env.API_BURST_LIMIT && !(Number(env.API_BURST_LIMIT) > 0 && Number(env.API_BURST_LIMIT) <= 1000)) errors.push(`API_BURST_LIMIT must be between 1 and 1000 requests per 10 s ("${env.API_BURST_LIMIT}").`);
  if (!env.LICENSE_PRIVATE_KEY && !env.LICENSE_PRIVATE_KEY_FILE) errors.push('LICENSE_PRIVATE_KEY (or LICENSE_PRIVATE_KEY_FILE) must be set.');
  if (!env.LICENSE_PUBLIC_KEY && !env.LICENSE_PUBLIC_KEY_FILE) errors.push('LICENSE_PUBLIC_KEY (or LICENSE_PUBLIC_KEY_FILE) must be set.');
  return errors;
}

/**
 * The licence keys must be ONE pair: the private key signs every licence and client
 * config, and the public key is built into every POS to check them. A public key from
 * another pair makes every activation fail in the POS ("La réponse du serveur est
 * invalide") while the backend sees nothing wrong. Checked in every environment.
 * @returns {string|null} the error, or null when the pair matches (or a key is not set:
 *   productionConfigErrors reports a missing key).
 */
function licenceKeyPairError(env = process.env) {
  const crypto = require('crypto');
  const fs = require('fs');
  const path = require('path');
  const read = (inline, file) => {
    if (inline) return inline.trim();
    if (file && fs.existsSync(path.resolve(file))) return fs.readFileSync(path.resolve(file), 'utf8').trim();
    return null;
  };
  const privatePem = read(env.LICENSE_PRIVATE_KEY, env.LICENSE_PRIVATE_KEY_FILE);
  const publicPem = read(env.LICENSE_PUBLIC_KEY, env.LICENSE_PUBLIC_KEY_FILE);
  if (!privatePem || !publicPem) return null;
  try {
    const fromPrivate = crypto.createPublicKey(crypto.createPrivateKey(privatePem)).export({ type: 'spki', format: 'der' });
    const configured = crypto.createPublicKey(publicPem).export({ type: 'spki', format: 'der' });
    if (fromPrivate.equals(configured)) return null;
    return 'LICENSE_PUBLIC_KEY is not the public half of LICENSE_PRIVATE_KEY: every licence it signs would be refused by the POS. Set LICENSE_PUBLIC_KEY to the public key of that private key.';
  } catch (error) {
    return `The licence keys cannot be read: ${error.message}`;
  }
}

module.exports = { productionConfigErrors, licenceKeyPairError, corsOriginErrors, durationSeconds, PUBLIC_FALLBACK_SECRET };
