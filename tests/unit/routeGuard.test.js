/**
 * The API route guard (backend/security/routeGuard.js + routeRules.js), in the style of the
 * POS IPC guard test (ipcAccessGuard.test.js):
 *   - the real app (backend/app.js) boots only if every registered route has a rule, and
 *     every rule names a real route;
 *   - a route registered without a rule makes installRouteGuard throw;
 *   - for EVERY route in the table: no token → 401 unless public; a CLIENT → 403 on every
 *     staff / user-admin / super-admin route; a staff account without the permission → 403;
 *     SUPER_ADMIN is never refused by the guard.
 * Identity is replaced by a stub of middleware/session.js; Prisma is a stub, so no database
 * is touched (handlers that get past the guard may answer anything but 401/403 from it).
 */
const { describe, it, beforeAll, afterAll, expect } = require('@jest/globals');
const path = require('path');

const BACKEND = path.resolve(__dirname, '..', '..', 'backend');
const express = require(path.join(BACKEND, 'node_modules', 'express'));

const mockUsers = {
  'tok-super': { id: 'u-super', username: 'super', role: 'SUPER_ADMIN', clientId: null, isStaff: true },
  'tok-admin-all': { id: 'u-admin-all', username: 'adminall', role: 'ADMIN', clientId: null, isStaff: true },
  'tok-admin-none': { id: 'u-admin-none', username: 'adminnone', role: 'ADMIN', clientId: null, isStaff: true },
  'tok-client': { id: 'u-client', username: 'client', role: 'CLIENT', clientId: 'c-1', isStaff: false },
  'tok-client-noclient': { id: 'u-client2', username: 'client2', role: 'CLIENT', clientId: null, isStaff: false },
};
jest.mock('../../backend/middleware/session', () => {
  const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BI_SPECIALIST'];
  const resolveSession = async (req) => {
    const h = req.headers.authorization || '';
    const tok = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!tok) return { hadToken: false, error: 'NO_TOKEN' };
    const u = mockUsers[tok];
    return u ? { hadToken: true, user: { ...u } } : { hadToken: true, error: 'INVALID_TOKEN' };
  };
  const requireUser = async (req, res, next) => {
    const s = await resolveSession(req);
    if (!s.user) return res.status(401).json({ code: s.error });
    req.user = s.user;
    return next();
  };
  return { resolveSession, requireUser, STAFF_ROLES, prisma: {} };
});

// Every Prisma model answers "nothing" (no database).
jest.mock('../../backend/node_modules/@prisma/client', () => {
  const ALL_KEYS = ['dashboard.view', 'clients.view', 'clients.create', 'clients.update', 'clients.delete', 'sales.view', 'sales.manage', 'licenses.view', 'licenses.create', 'licenses.update', 'licenses.suspend', 'licenses.revoke', 'licenses.delete', 'modules.view', 'modules.manage', 'pos.view', 'pos.generate', 'pos.build', 'usb.view', 'usb.write', 'users.view', 'users.create', 'users.update', 'users.delete', 'users.permissions', 'reports.view', 'bi.view', 'audit.view'];
  const model = (name) => new Proxy({}, {
    get: (_t, op) => async (args) => {
      if (name === 'userPermission' && op === 'findMany') {
        const uid = args && args.where && args.where.userId;
        return uid === 'u-admin-all' ? ALL_KEYS.map((key) => ({ permission: { key } })) : [];
      }
      if (op === 'findMany' || op === 'groupBy') return [];
      if (op === 'count') return 0;
      return null;
    },
  });
  class PrismaClient {
    constructor() {
      return new Proxy(this, {
        get: (t, k) => {
          if (k === '$connect' || k === '$disconnect') return async () => {};
          if (k === '$transaction') return async (x) => (typeof x === 'function' ? x(t) : Promise.all(x));
          if (k === '$queryRaw' || k === '$queryRawUnsafe' || k === '$executeRaw' || k === '$executeRawUnsafe') return async () => [];
          if (k === 'then') return undefined;
          if (typeof k === 'string' && !(k in t)) t[k] = model(k);
          return t[k];
        },
      });
    }
  }
  return { PrismaClient, Prisma: { sql: () => ({}), join: () => ({}) } };
});

let app;
let server;
let base;
beforeAll(async () => {
  // This test sends a few thousand requests on purpose: lift the per-token burst limit.
  process.env.API_BURST_LIMIT = '1000000';
  app = require('../../backend/app');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const concrete = (p) => p.replace(/:(\w+)\(\*\)/g, 'X').replace(/:(\w+)\??/g, 'x1').replace(/\*/g, 'x');
async function hit(route, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${concrete(route.path)}`, { method: route.method, headers, body: ['GET', 'HEAD'].includes(route.method) ? undefined : '{}' });
  let body = null;
  try { body = await r.json(); } catch { /* not json */ }
  return { status: r.status, code: body && body.code };
}
const fromGuard = (r) => r.status === 401 || (r.status === 403 && /INSUFFICIENT_PERMISSIONS|SUPER_ADMIN_REQUIRED|USER_ADMIN_REQUIRED|NO_CLIENT/.test(r.code || ''));

describe('every route has exactly one declared rule', () => {
  it('the real app boots: no route without a rule, no rule without a route', () => {
    expect(Array.isArray(app.routeTable)).toBe(true);
    expect(app.routeTable.length).toBeGreaterThan(200);
    expect(app.routeTable.filter((r) => r.rule === 'NONE')).toEqual([]);
  });

  it('a route registered without a rule makes installRouteGuard throw', () => {
    const { installRouteGuard } = require('../../backend/security/routeGuard');
    const a = express();
    const r = express.Router();
    r.get('/', (req, res) => res.end());
    r.get('/a-new-route-nobody-declared', (req, res) => res.end());
    a.use('/api/clients', r);
    expect(() => installRouteGuard(a, [{ prefix: '/api/clients', router: r }])).toThrow(/registered without an access rule[\s\S]*GET \/api\/clients\/a-new-route-nobody-declared/);
  });

  it('a router mounted without mount() makes it throw', () => {
    const { installRouteGuard } = require('../../backend/security/routeGuard');
    const a = express();
    const r = express.Router();
    r.get('/', (req, res) => res.end());
    a.use('/api/clients', r);
    expect(() => installRouteGuard(a, [])).toThrow(/mounted without mount/);
  });

  it('the public list is exactly the expected one (each with a reason)', () => {
    const pub = app.routeTable.filter((r) => r.rule.startsWith('public')).map((r) => `${r.method} ${r.path}`).sort();
    expect(pub).toEqual([
      'GET /api/auth/invite',
      'GET /api/auth/verify-email',
      'GET /api/bi-uploads/:id/download',
      'GET /api/health',
      'GET /api/pos/download/signed',
      'POST /api/auth/accept-invite',
      'POST /api/auth/resend-verification',
      'POST /api/auth/verify-email',
      'POST /api/auth/login',
      'POST /api/auth/logout',
      'POST /api/auth/password-reset/confirm',
      'POST /api/auth/password-reset/request',
      'POST /api/auth/register',
      'POST /api/licenses/activate-by-key',
      'POST /api/licenses/client-config',
      'POST /api/licenses/:id/activate',
      'POST /api/licenses/:id/generate-file',
      'POST /api/licenses/:id/validate',
    ].sort());
  });
});

describe('the guard on every route', () => {
  const nonBi = () => app.routeTable.filter((r) => !r.rule.startsWith('BI') && !r.rule.startsWith('public'));
  const staffOnly = () => app.routeTable.filter((r) => /^(staff: [a-z.]+$|SUPER_ADMIN|SUPER_ADMIN or ADMIN)/.test(r.rule));

  it('no token → 401 on every non-public, non-BI route', async () => {
    const bad = [];
    for (const r of nonBi()) {
      const res = await hit(r, null);
      if (res.status !== 401) bad.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(bad).toEqual([]);
  });

  it('a forged/unknown token → 401 everywhere it would be checked', async () => {
    const bad = [];
    for (const r of nonBi()) {
      const res = await hit(r, 'tok-forged');
      if (res.status !== 401) bad.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(bad).toEqual([]);
  });

  it('a CLIENT → 403 from the guard on every staff, user-admin and super-admin route', async () => {
    const bad = [];
    for (const r of staffOnly()) {
      const res = await hit(r, 'tok-client');
      if (!(res.status === 403 && fromGuard(res))) bad.push(`${r.method} ${r.path} → ${res.status} ${res.code}`);
    }
    expect(staffOnly().length).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it('a signed-in user without a client → 403 on "own client" routes', async () => {
    const bad = [];
    for (const r of app.routeTable.filter((x) => x.rule.includes('client: own'))) {
      const res = await hit(r, 'tok-client-noclient');
      if (!(res.status === 403 && res.code === 'NO_CLIENT')) bad.push(`${r.method} ${r.path} → ${res.status} ${res.code}`);
    }
    expect(bad).toEqual([]);
  });

  it('an ADMIN without permissions → 403 on every permission route', async () => {
    const bad = [];
    for (const r of app.routeTable.filter((x) => x.rule.startsWith('staff:'))) {
      const res = await hit(r, 'tok-admin-none');
      if (!(res.status === 403 && fromGuard(res))) bad.push(`${r.method} ${r.path} → ${res.status} ${res.code}`);
    }
    expect(bad).toEqual([]);
  });

  it('SUPER_ADMIN and an ADMIN with every permission are never refused by the guard on permission routes', async () => {
    const bad = [];
    for (const r of app.routeTable.filter((x) => x.rule.startsWith('staff:'))) {
      for (const tok of ['tok-super', 'tok-admin-all']) {
        const res = await hit(r, tok);
        if (fromGuard(res)) bad.push(`${tok} ${r.method} ${r.path} → ${res.status} ${res.code}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
