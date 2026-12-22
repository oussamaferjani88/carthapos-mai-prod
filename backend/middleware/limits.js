/**
 * Rate limits (express-rate-limit, already a dependency). In-memory stores: one backend
 * instance (Render runs one); several instances would each count separately.
 *
 * The numbers:
 *   login            per IP: 20 failed attempts / 15 min (successes do not count) → 429
 *                    per account: 5 consecutive failures → locked 15 min (database, survives
 *                    restarts; routes/auth.js) → 429 ACCOUNT_LOCKED with the minutes left
 *                    per unknown identifier: 10 failures / 15 min → 429
 *   register         per IP: 5 / hour
 *   verification     resend: 5 / hour per IP; verify-email: 20 / 15 min per IP
 *   password reset   request: 5 / hour per IP; confirm: 10 / 15 min per IP
 *   invitations      accept / read: 10 / 15 min per IP
 *   whole API        per signed-in user (else per IP): 100 requests / 10 s, a burst no
 *                    screen reaches (a page load is 5–15 requests)
 */
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const minutes = (n) => n * 60 * 1000;

function limiter({ windowMs, max, message, code = 'RATE_LIMITED', skipSuccessfulRequests = false, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit: max,
    skipSuccessfulRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: keyGenerator || ((req) => ipKeyGenerator(req.ip || '')),
    handler: (req, res, next, options) => {
      const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({ error: message, code, retryAfterSeconds });
    },
  });
}

const loginPerIp = limiter({
  windowMs: minutes(15), max: 20, skipSuccessfulRequests: true,
  message: 'Too many failed sign-in attempts from this address. Try again in 15 minutes.',
});
const loginPerIdentifier = limiter({
  windowMs: minutes(15), max: 10, skipSuccessfulRequests: true,
  keyGenerator: (req) => `id:${String((req.body && (req.body.username || req.body.email)) || '').trim().toLowerCase()}`,
  message: 'Too many failed sign-in attempts for this account. Try again in 15 minutes.',
});
const registerPerIp = limiter({ windowMs: minutes(60), max: 5, message: 'Too many sign-ups from this address. Try again in an hour.' });
const resendPerIp = limiter({ windowMs: minutes(60), max: 5, message: 'Too many requests. Try again in an hour.' });
const verifyPerIp = limiter({ windowMs: minutes(15), max: 20, message: 'Too many attempts. Try again in 15 minutes.' });
const resetRequestPerIp = limiter({ windowMs: minutes(60), max: 5, message: 'Too many password reset requests. Try again in an hour.' });
const resetConfirmPerIp = limiter({ windowMs: minutes(15), max: 10, message: 'Too many attempts. Try again in 15 minutes.' });
const invitePerIp = limiter({ windowMs: minutes(15), max: 10, message: 'Too many attempts. Try again in 15 minutes.' });

/** The whole API: per signed-in user when a token is sent, else per IP. */
const { extractToken } = require('./auth');
const crypto = require('crypto');
const apiBurst = limiter({
  windowMs: 10 * 1000, max: Number(process.env.API_BURST_LIMIT || 100),
  keyGenerator: (req) => {
    const t = extractToken(req);
    return t ? `tok:${crypto.createHash('sha256').update(t).digest('hex').slice(0, 32)}` : `ip:${ipKeyGenerator(req.ip || '')}`;
  },
  message: 'Too many requests. Slow down and try again in a few seconds.',
});

const LOCKOUT = { maxFailures: 5, lockMs: minutes(15) };

module.exports = {
  loginPerIp, loginPerIdentifier, registerPerIp, resendPerIp, verifyPerIp,
  resetRequestPerIp, resetConfirmPerIp, invitePerIp, apiBurst, LOCKOUT,
};
