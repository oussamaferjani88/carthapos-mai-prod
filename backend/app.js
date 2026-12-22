/**
 * The Express application: middleware, the route guard and every mount. server.js adds
 * the startup checks and listen(); tests require this file without listening.
 *
 * Access control: every route has ONE declared rule in security/routeRules.js. The guard
 * (security/routeGuard.js) runs before every router, finds the route Express will dispatch
 * to, and applies its rule: deny by default. A route registered without a rule makes
 * installRouteGuard() throw, so the server does not start (same idea as the POS IPC guard).
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const { biAuthenticate } = require('./middleware/bi-auth');
const { routeGuardMiddleware, installRouteGuard } = require('./security/routeGuard');

const app = express();

// ── CORS: exact origins only ─────────────────────────────────────────────────
// CORS_ORIGINS lists the exact origins of the admin and the portal. Production accepts
// nothing else (startup checks refuse wildcards, http and localhost). Development also
// accepts any localhost port. Requests without an Origin (curl, the Electron POS,
// server-to-server) are not browser requests and pass CORS (the route guard still applies).
const ALLOWED_ORIGINS = String(process.env.CORS_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://localhost:4173'))
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const isLocalOrigin = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
function originAllowed(origin) {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return process.env.NODE_ENV !== 'production' && isLocalOrigin(origin);
}

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || originAllowed(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  // X-User-Id / X-Access-Mode are still sent by the portal's user mode; the backend never
  // trusts them (identity comes only from the token).
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Access-Mode', 'X-User-Id', 'x-user-id', 'X-User-Email', 'x-user-email', 'x-access-mode']
}));
app.use(morgan('combined'));

// ── Request bodies: JSON, or multipart on the upload routes. Nothing else. ───────────
// A form-encoded or text/plain body is what a cross-site HTML form can send without a CORS
// preflight; refusing it (415) closes that path. No urlencoded parser.
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use('/api', (req, res, next) => {
  if (!UNSAFE.has(req.method)) return next();
  const hasBody = Number(req.headers['content-length'] || 0) > 0 || !!req.headers['transfer-encoding'];
  if (!hasBody) return next();
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (type.startsWith('application/json') || type.startsWith('multipart/form-data')) return next();
  return res.status(415).json({ error: 'Send JSON (Content-Type: application/json).', code: 'UNSUPPORTED_MEDIA_TYPE' });
});
app.use(express.json({ limit: '10mb' }));

// ── CSRF: cookie-authenticated writes must come from an allowed origin ───────────────
// The session cookie is SameSite=Strict (middleware/auth.js), so other sites cannot make the
// browser send it. In addition, any unsafe request authenticated by the cookie (not by an
// Authorization header, which browsers never add on their own) must carry an Origin (or
// Referer) that is an allowed origin or this API's own host. Bearer requests are exempt.
const { parseCookies, AUTH_COOKIE_NAME } = require('./middleware/auth');
app.use('/api', (req, res, next) => {
  if (!UNSAFE.has(req.method)) return next();
  if (String(req.headers.authorization || '').startsWith('Bearer ')) return next();
  if (!parseCookies(req)[AUTH_COOKIE_NAME]) return next();
  let origin = req.headers.origin;
  if (!origin && req.headers.referer) { try { origin = new URL(req.headers.referer).origin; } catch { origin = null; } }
  if (!origin) return res.status(403).json({ error: 'Missing Origin on a cookie-authenticated request.', code: 'CSRF_ORIGIN_REQUIRED' });
  let sameHost = false;
  try { sameHost = new URL(origin).host === req.headers.host; } catch { sameHost = false; }
  if (sameHost || originAllowed(origin)) return next();
  return res.status(403).json({ error: 'Request refused: not from an allowed origin.', code: 'CSRF_ORIGIN_REFUSED' });
});

// ── Burst limit on the whole API (middleware/limits.js) ──────────────────────────────
app.use('/api', require('./middleware/limits').apiBurst);

// Increase server timeout for long-running operations (like POS generation)
app.use((req, res, next) => {
  req.setTimeout(1200000); // 20 minutes
  res.setTimeout(1200000);
  next();
});

// BI files (uploaded ZIPs, previews) are NEVER served statically: they hold clients'
// data. They are served only by authenticated, ownership-checked routes, or by a
// short-lived signed link (services/bi-download.js). TENANT_ISOLATION_REPORT.md §2, §6.

// The audit log records the audited routes when they answer (services/auditLog.js); it is
// installed before the guard so the guard's own refusals are recorded too.
app.use('/api', require('./services/auditLog').auditMiddleware);
// The guard runs before every route below (its table is filled by installRouteGuard).
app.use('/api', routeGuardMiddleware);

/** Every mount goes through here, so the guard knows each router's prefix. */
const mounts = [];
function mount(prefix, ...handlers) {
  mounts.push({ prefix, router: handlers[handlers.length - 1] });
  app.use(prefix, ...handlers);
}

mount('/api/users', require('./routes/users'));
mount('/api/auth', require('./routes/auth'));

// Health check (public)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// GET /api/bi-uploads/:id/download?dl=<token>: the link from /download-url. Checked here,
// before biAuthenticate, because a browser following the link sends no Authorization.
// Without ?dl the request falls through to the authenticated route.
app.get('/api/bi-uploads/:id/download', async (req, res, next) => {
  if (!req.query.dl) return next();
  try {
    const { verifyDownload } = require('./services/bi-download');
    if (verifyDownload(req.query.dl) !== req.params.id) return res.status(401).json({ error: 'Invalid or expired download link.' });
    const upload = await prisma.biUpload.findUnique({ where: { id: req.params.id }, select: { filePath: true, fileName: true } });
    if (!upload || !upload.filePath || !require('fs').existsSync(upload.filePath)) return res.status(404).json({ error: 'Upload not found' });
    res.setHeader('Cache-Control', 'no-store');
    return res.download(upload.filePath, upload.fileName || 'bi_export.zip');
  } catch (err) {
    return next(err);
  }
});

mount('/api/admin', require('./routes/admin'));
mount('/api/clients', require('./routes/clients'));
mount('/api/sales', require('./routes/sales'));
mount('/api/affiliate', require('./routes/affiliate'));
mount('/api/licenses', require('./src/routes/licenses'));
mount('/api/modules', require('./routes/modules'));
mount('/api/usb', require('./routes/usb'));
mount('/api/pos', require('./routes/pos'));
mount('/api/takeaway', require('./routes/takeaway'));
mount('/api/loyalty', require('./routes/loyalty'));
mount('/api', require('./routes/direct-convert'));
mount('/api', require('./routes/seed-api'));
mount('/api/barcode', require('./routes/barcode'));
mount('/api/suppliers', require('./routes/suppliers'));
mount('/api/menu-management', require('./routes/menu-management'));
mount('/api/quick-service', require('./routes/quick-service'));
mount('/api/payment-advanced', require('./routes/payment-advanced'));
mount('/api/gift-cards', require('./routes/gift-cards'));
mount('/api/prescriptions', require('./routes/prescriptions'));
mount('/api/production', require('./routes/production'));
// BI routes: always signed in (middleware/bi-auth.js), roles and ownership per route.
const biDashboardsRoutes = require('./routes/bi-dashboards');
const biReviewsRoutes = require('./routes/bi-reviews');
mount('/api/bi-requests', biAuthenticate, require('./routes/bi-requests'));
mount('/api/bi-uploads', biAuthenticate, require('./routes/bi-uploads'));
mount('/api/bi/debug', biAuthenticate, require('./routes/bi-debug'));
mount('/api/bi/dashboards', biAuthenticate, biDashboardsRoutes);
mount('/api/bi/dashboard', biAuthenticate, biDashboardsRoutes);
mount('/api/bi/dashboard-templates', biAuthenticate, require('./routes/bi-dashboard-templates'));
mount('/api/bi/metabase', biAuthenticate, require('./routes/bi-metabase'));
mount('/api/bi/notifications', biAuthenticate, require('./routes/bi-notifications'));
mount('/api/bi/analysis', biAuthenticate, require('./routes/bi-analysis'));
mount('/api/bi/analytics', biAuthenticate, require('./routes/bi-analytics'));
mount('/api/bi/reviews', biAuthenticate, biReviewsRoutes);
mount('/api/bi/review', biAuthenticate, biReviewsRoutes);
mount('/api/bi/assignments', biAuthenticate, require('./routes/bi-assignments'));
mount('/api/bi/stats', biAuthenticate, require('./routes/bi-stats'));

// Every registered route must have a declared rule: throws otherwise (server won't start).
app.routeTable = installRouteGuard(app, mounts);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('❌ Error caught by middleware:', err.stack);

  // Don't send response if headers already sent
  if (res.headersSent) {
    return next(err);
  }

  res.status(err.statusCode || err.status || 500).json({
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

module.exports = app;
