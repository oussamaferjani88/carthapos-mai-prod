/**
 * Short-lived, single-resource download links that a browser can follow without a header.
 *
 * The portal signs in with a bearer token kept by the page; a browser navigation (a link, a
 * new tab, <a download>) cannot carry it, so such requests used to get 401 once the API
 * required sign-in. Instead, an AUTHENTICATED route that checks ownership issues a link:
 *   - it names one resource of one kind (e.g. the POS installer of licence X) and nothing else;
 *   - it expires after LINK_TTL_SECONDS (5 minutes);
 *   - it is signed with a key derived from JWT_SECRET but distinct from it, with its own
 *     audience: a link is never a sign-in token, and a sign-in token is never a link;
 *   - the file is streamed from disk by the server (never loaded into browser memory).
 * Same design as services/bi-download.js (BI uploads, TENANT_ISOLATION_REPORT.md).
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');

const LINK_KEY = crypto.createHmac('sha256', JWT_SECRET).update('cpos-signed-link-v1').digest('hex');
const LINK_TTL_SECONDS = 5 * 60;
const AUDIENCE = 'cpos-signed-link';
const KINDS = new Set(['pos-installer']);

/** @returns {{ token: string, expiresAt: string }} */
function signLink(kind, resourceId, { ttlSeconds = LINK_TTL_SECONDS } = {}) {
  if (!KINDS.has(kind)) throw new Error(`unknown signed-link kind ${kind}`);
  const token = jwt.sign({ sub: String(resourceId), kind }, LINK_KEY, { expiresIn: ttlSeconds, audience: AUDIENCE, jwtid: crypto.randomBytes(8).toString('hex') });
  return { token, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
}

/** The resource id the link was issued for, or null (bad signature, expired, other kind). */
function verifyLink(kind, token) {
  try {
    const p = jwt.verify(String(token || ''), LINK_KEY, { audience: AUDIENCE });
    return p && p.kind === kind && p.sub ? String(p.sub) : null;
  } catch {
    return null;
  }
}

module.exports = { signLink, verifyLink, LINK_TTL_SECONDS, LINK_KEY_FOR_TESTS: process.env.NODE_ENV === 'test' ? LINK_KEY : undefined };
