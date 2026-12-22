/**
 * PUT /api/licenses/:id/modules (re-issues a NEW signed licence, MODULES_AUDIT item 6)
 * needs a sign-in AND a staff role holding licenses.update. The real router
 * (backend/src/routes/licenses.js) is mounted behind the real route guard
 * (security/routeGuard.js + routeRules.js: staff('licenses.update'); SUPER_ADMIN always,
 * ADMIN/MANAGER only with that permission row, BI_SPECIALIST never: outside its role scope)
 * on a throwaway Express server. The session is read from a stubbed Prisma (the role comes
 * from the database row, not the token); the licence service is replaced.
 */
const { describe, it, beforeAll, afterAll, beforeEach, expect } = require('@jest/globals');
const path = require('path');

const BACKEND = path.resolve(__dirname, '..', '..', 'backend');
const express = require(path.join(BACKEND, 'node_modules', 'express'));

const mockPermissionKeys = { value: [] };
jest.mock('../../backend/node_modules/@prisma/client', () => ({
  PrismaClient: class {
    constructor() {
      this.userPermission = { findMany: async () => mockPermissionKeys.value.map((key) => ({ permission: { key } })) };
      this.revokedToken = { findUnique: async () => null };
      // The session re-reads the user: role from the id ("u-ADMIN" → ADMIN), clients own "c1".
      this.user = {
        findUnique: async ({ where }) => {
          const role = String(where.id).replace(/^u-/, '');
          return { id: where.id, username: role.toLowerCase(), email: 'x@example.test', role, isActive: true, emailVerifiedAt: new Date(), tokenVersion: 0, client: role === 'CLIENT' ? { id: 'c1' } : null };
        },
      };
    }
  },
}));
jest.mock('../../backend/src/config/database', () => ({ license: {}, licenseConfiguration: {} }));

const mockCalls = [];
jest.mock('../../backend/src/services/licenseService', () => ({
  changeModules: async (id, modules, options) => {
    mockCalls.push({ id, modules, options });
    return { license: { id }, licenseFile: { payload: { licenseVersion: 2 } } };
  },
}));

const { generateToken } = require('../../backend/middleware/auth');
const licenseRoutes = require('../../backend/src/routes/licenses');
const { routeGuardMiddleware, installRouteGuard } = require('../../backend/security/routeGuard');

let server;
let base;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', routeGuardMiddleware);
  app.use('/api/licenses', licenseRoutes);
  installRouteGuard(app, [{ prefix: '/api/licenses', router: licenseRoutes }], { allowUnusedRules: true });
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ error: error.message })); // eslint-disable-line no-unused-vars
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  mockCalls.length = 0;
  mockPermissionKeys.value = [];
});

const token = (role, extra = {}) => generateToken({ id: `u-${role}`, username: role.toLowerCase(), email: 'x@example.test', role, ...extra });
const put = (licenseId, { bearer, body = { modules: ['kitchen'] } } = {}) => fetch(`${base}/api/licenses/${licenseId}/modules`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
  body: JSON.stringify(body),
});

describe('PUT /api/licenses/:id/modules: sign-in and an admin role', () => {
  it('no token: 401, nothing re-issued', async () => {
    const res = await put('lic-1');
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('NO_TOKEN');
    expect(mockCalls).toHaveLength(0);
  });

  it('a forged or expired token: 401', async () => {
    const res = await put('lic-1', { bearer: 'not-a-jwt' });
    expect(res.status).toBe(401);
    expect(mockCalls).toHaveLength(0);
  });

  it('a client (portal) token on its own licence: 403', async () => {
    const res = await put('lic-of-c1', { bearer: token('CLIENT', { clientId: 'c1' }) });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('INSUFFICIENT_PERMISSIONS');
    expect(mockCalls).toHaveLength(0);
  });

  it("a client token on ANOTHER client's licence: 403 (no client may change modules at all)", async () => {
    const res = await put('lic-of-c2', { bearer: token('CLIENT', { clientId: 'c1' }) });
    expect(res.status).toBe(403);
    expect(mockCalls).toHaveLength(0);
  });

  it('a plain user token: 403', async () => {
    expect((await put('lic-1', { bearer: token('user') })).status).toBe(403);
    expect(mockCalls).toHaveLength(0);
  });

  it('BI_SPECIALIST: 403 even holding licenses.update (licence changes are outside its role scope)', async () => {
    mockPermissionKeys.value = ['licenses.update'];
    expect((await put('lic-1', { bearer: token('BI_SPECIALIST') })).status).toBe(403);
    expect(mockCalls).toHaveLength(0);
  });

  it('ADMIN without the licenses.update permission: 403', async () => {
    const res = await put('lic-1', { bearer: token('ADMIN') });
    expect(res.status).toBe(403);
    expect((await res.json()).requiredPermission).toBe('licenses.update');
    expect(mockCalls).toHaveLength(0);
  });

  it('ADMIN with licenses.update: 200, the service re-issues', async () => {
    mockPermissionKeys.value = ['licenses.update'];
    const res = await put('lic-1', { bearer: token('ADMIN') });
    expect(res.status).toBe(200);
    expect(mockCalls).toEqual([{ id: 'lic-1', modules: ['kitchen'], options: { performedBy: 'admin [ADMIN] u-ADMIN' } }]);
  });

  it('SUPER_ADMIN: 200', async () => {
    expect((await put('lic-1', { bearer: token('SUPER_ADMIN') })).status).toBe(200);
    expect(mockCalls).toHaveLength(1);
  });

  it('an admin with an invalid body: 400, nothing re-issued', async () => {
    const res = await put('lic-1', { bearer: token('SUPER_ADMIN'), body: { modules: [] } });
    expect(res.status).toBe(400);
    expect(mockCalls).toHaveLength(0);
  });
});
