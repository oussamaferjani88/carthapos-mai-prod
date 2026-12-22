/**
 * Short-lived download links for BI files (uploaded ZIPs).
 *
 * BI files used to be served by `express.static('/uploads')` to anyone who knew the file
 * name (TENANT_ISOLATION_REPORT.md §2, §6). Now a file is only served:
 *   - to a signed-in caller who owns it (Authorization header or admin cookie), or
 *   - through a link from GET /api/bi-uploads/:id/download-url, which checks sign-in and
 *     ownership first and returns a URL carrying a token that names THAT upload only and
 *     expires after DOWNLOAD_TTL_SECONDS. A browser can follow it without a header.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');

// A key derived from JWT_SECRET but distinct from it: a download token is never a valid
// sign-in token (verifyToken would reject it), and a sign-in token is never a download link.
const DOWNLOAD_KEY = crypto.createHmac('sha256', JWT_SECRET).update('cpos-bi-download-v1').digest('hex');

const DOWNLOAD_TTL_SECONDS = 5 * 60;
const AUDIENCE = 'cpos-bi-download';

function signDownload(uploadId, { ttlSeconds = DOWNLOAD_TTL_SECONDS } = {}) {
  const token = jwt.sign({ sub: String(uploadId), purpose: 'bi-download' }, DOWNLOAD_KEY, { expiresIn: ttlSeconds, audience: AUDIENCE });
  return { token, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
}

/** The upload id the token was issued for, or null (bad signature, expired, other purpose). */
function verifyDownload(token) {
  try {
    const p = jwt.verify(String(token || ''), DOWNLOAD_KEY, { audience: AUDIENCE });
    return p && p.purpose === 'bi-download' && p.sub ? String(p.sub) : null;
  } catch {
    return null;
  }
}

module.exports = { signDownload, verifyDownload, DOWNLOAD_TTL_SECONDS };
