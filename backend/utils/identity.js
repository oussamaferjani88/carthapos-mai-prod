/**
 * Resolve the BI client identity for a request.
 *
 * The identity comes ONLY from the verified sign-in token, as resolved by
 * `biAuthenticate` (middleware/bi-auth.js) into `req.bi`. The former fallbacks — an
 * `X-User-Id` header, a `userId` body/query field — were removed: any caller could set them
 * and become any client (TENANT_ISOLATION_REPORT.md §6).
 *
 * Returns the caller's clientId, or null for an admin (or a request that did not pass
 * through biAuthenticate). Routes must not read "null" as "admin": use `req.bi.isAdmin`.
 */
async function resolveClientId(req) {
  return (req && req.bi && !req.bi.isAdmin && req.bi.clientId) || null;
}

module.exports = { resolveClientId };
