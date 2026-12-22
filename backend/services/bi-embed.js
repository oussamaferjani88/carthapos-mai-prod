/**
 * Metabase signed ("static", now "guest") embedding for a client's dashboard.
 *
 * Replaces public links (TENANT_ISOLATION_REPORT.md §5): a public link needs no sign-in,
 * never expires and is not bound to anyone. A signed embed URL carries a JWT that the
 * backend signs only after checking sign-in and ownership, that expires after
 * EMBED_TTL_SECONDS, and whose `tenant` parameter is LOCKED to the client's own id.
 *
 * Token format (Metabase docs, read 2026-10-29:
 *   https://www.metabase.com/docs/latest/embedding/guest-embedding
 *   https://www.metabase.com/docs/v0.52/embedding/static-embedding
 *   https://www.metabase.com/docs/v0.52/embedding/static-embedding-parameters):
 *   payload = { resource: { dashboard: <id> }, params: { <locked slug>: <value> }, exp }
 *   signed with the embedding secret key (HS256, as jsonwebtoken's default);
 *   URL = <site>/embed/dashboard/<token>#bordered=true&titled=false (the portal shows its own
 *   title; the copy's Metabase name is internal)
 *   "you must include the name of the locked parameter" — Metabase refuses a token that
 *   omits it, and a locked parameter is not taken from the URL.
 *
 * The secret comes only from the environment (METABASE_EMBEDDING_SECRET_KEY, the same value
 * as Metabase's MB_EMBEDDING_SECRET_KEY); never from the repo.
 */

const jwt = require('jsonwebtoken');

const EMBED_TTL_SECONDS = 10 * 60;
const TENANT_PARAM_SLUG = 'tenant';

function embeddingSecret() {
  const secret = process.env.METABASE_EMBEDDING_SECRET_KEY || '';
  return secret.length >= 32 ? secret : null;
}

function metabaseSiteUrl() {
  return (process.env.METABASE_PUBLIC_URL || process.env.METABASE_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * Sign the embed URL of one client's provisioned dashboard.
 * @param {object} opts
 * @param {number} opts.metabaseDashboardId  from the client's BiDashboard row (never the request)
 * @param {string} opts.tenantId             the dashboard's own clientId (never the request)
 * @param {number} [opts.ttlSeconds]
 * @param {number} [opts.now]                seconds, for tests
 */
function signDashboardEmbed({ metabaseDashboardId, tenantId, ttlSeconds = EMBED_TTL_SECONDS, now }) {
  const secret = embeddingSecret();
  if (!secret) {
    const err = new Error('Signed embedding is not configured (METABASE_EMBEDDING_SECRET_KEY, at least 32 characters).');
    err.status = 503;
    throw err;
  }
  const id = Number(metabaseDashboardId);
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('No provisioned Metabase dashboard.'), { status: 409 });
  if (!tenantId || typeof tenantId !== 'string') throw Object.assign(new Error('No tenant for this dashboard.'), { status: 409 });
  const issuedAt = now != null ? now : Math.floor(Date.now() / 1000);
  const exp = issuedAt + ttlSeconds;
  const payload = { resource: { dashboard: id }, params: { [TENANT_PARAM_SLUG]: [tenantId] }, exp };
  const token = jwt.sign(payload, secret, { algorithm: 'HS256', noTimestamp: true });
  return {
    token,
    iframeUrl: `${metabaseSiteUrl()}/embed/dashboard/${token}#bordered=true&titled=false`,
    expiresAt: new Date(exp * 1000).toISOString(),
    ttlSeconds,
  };
}

module.exports = { signDashboardEmbed, embeddingSecret, EMBED_TTL_SECONDS, TENANT_PARAM_SLUG };
