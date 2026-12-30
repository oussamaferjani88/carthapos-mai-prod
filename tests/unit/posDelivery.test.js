/**
 * One installer for every client (SHIP_PLAN.md §14): "Generate" builds nothing per client,
 * marks the licence ready and returns the activation key; the download is the generic
 * installer (published URL, or the local build cache). USB / HYBRID licences and
 * POS_DELIVERY=per-client keep the per-client build.
 *
 * The real routes/pos.js behind a real session (stubbed Prisma rows), on a throwaway server.
 */
const { describe, it, beforeAll, afterAll, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BACKEND = path.resolve(__dirname, '..', '..', 'backend');
const express = require(path.join(BACKEND, 'node_modules', 'express'));

const mockDb = { licences: new Map(), updates: [] };
jest.mock('../../backend/node_modules/@prisma/client', () => ({
  PrismaClient: class {
    constructor() {
      this.userPermission = { findMany: async () => [] };
      this.revokedToken = { findUnique: async () => null };
      this.user = {
        findUnique: async ({ where }) => {
          const role = String(where.id).replace(/^u-/, '');
          return { id: where.id, username: role.toLowerCase(), email: 'x@example.test', role, isActive: true, emailVerifiedAt: new Date(), tokenVersion: 0, client: role === 'CLIENT' ? { id: 'c1' } : null };
        },
      };
      this.license = {
        findUnique: async ({ where }) => mockDb.licences.get(where.id) || null,
        findFirst: async () => null,
        update: async ({ where, data }) => {
          mockDb.updates.push({ id: where.id, data });
          Object.assign(mockDb.licences.get(where.id), data);
          return mockDb.licences.get(where.id);
        },
      };
      this.$disconnect = async () => {};
    }
  },
}));

const mockGenerate = jest.fn();
jest.mock('../../backend/utils/pos-generator', () => ({ generatePOSApplication: (...args) => mockGenerate(...args) }));

// The platform public key: the installer's template version depends on it (buildCache key).
if (!process.env.LICENSE_PUBLIC_KEY) process.env.LICENSE_PUBLIC_KEY = require('../../backend/src/services/license/crypto').generateKeyPair().publicKeyPem;
const { generateToken } = require('../../backend/middleware/auth');
const posRoutes = require('../../backend/routes/pos');
const posDelivery = require('../../backend/services/posDelivery');
const { genericAppConfig, genericPackageJson, findGenericInstaller, licenseServerUrl } = require('../../backend/utils/generators/buildCache/genericInstaller');

let server;
let base;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/pos', posRoutes);
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const ENV_KEYS = ['POS_DELIVERY', 'GENERIC_INSTALLER_URL', 'LOCAL_BUILD', 'GENERATE_CACHE_DIR', 'LICENSE_SERVER_URL'];
let savedEnv;
let cacheDir;
beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-generic-cache-'));
  process.env.GENERATE_CACHE_DIR = cacheDir;
  mockDb.licences.clear();
  mockDb.updates.length = 0;
  mockGenerate.mockReset();
  mockDb.licences.set('lic-1', {
    id: 'lic-1', clientId: 'c1', licenseKey: 'A1B2C3D4-E5F60718-293A4B5C-6D7E8F90', isActive: true, bindingType: 'MACHINE',
    buildProjectPath: null, buildProjectName: null, buildRunId: null, buildStatus: null,
    client: { id: 'c1', name: 'Boulangerie Soleil' }, modules: [], configuration: { businessName: 'Boulangerie Soleil' },
  });
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; }
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

const client = () => generateToken({ id: 'u-CLIENT', username: 'client', email: 'x@example.test', role: 'CLIENT' });
const call = (method, url, body) => fetch(`${base}${url}`, {
  method,
  redirect: 'manual',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${client()}` },
  body: body ? JSON.stringify(body) : undefined,
});

/** The template version the backend would build now (buildCache key). */
function currentTemplateKey() {
  const { computeCacheKey } = require('../../backend/utils/generators/buildCache/cacheKey');
  const buildCache = require('../../backend/utils/generators/buildCache');
  const { getPublicKey } = require('../../backend/src/services/license/keys');
  return computeCacheKey(buildCache.TEMPLATE_PATH, { publicKeyPem: getPublicKey() }).key;
}

function fakeLocalInstaller(serverUrl, { key = currentTemplateKey(), builtAt = new Date().toISOString(), content = 'MZ-fake-installer' } = {}) {
  const dir = path.join(cacheDir, key, 'generic');
  fs.mkdirSync(dir, { recursive: true });
  const file = `CarthaPOS-Setup-1.0.0-${key.slice(0, 8)}.exe`;
  fs.writeFileSync(path.join(dir, file), content);
  fs.writeFileSync(path.join(dir, 'installer.json'), JSON.stringify({ file, key, serverUrl, builtAt }));
}

describe('Generate with one installer for every client', () => {
  it('builds nothing, marks the licence ready and returns the activation key', async () => {
    const res = await call('POST', '/api/pos/generate', { licenseId: 'lic-1' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ delivery: 'activation', buildStatus: 'completed', licenseKey: 'A1B2C3D4-E5F60718-293A4B5C-6D7E8F90', executablePath: null });
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(mockDb.licences.get('lic-1')).toMatchObject({ buildStatus: 'completed', buildProjectName: posDelivery.GENERIC_MARKER, buildProjectPath: null });
  });

  it('a USB licence keeps the per-client build (its licence travels on the key)', async () => {
    mockDb.licences.get('lic-1').bindingType = 'USB';
    mockGenerate.mockResolvedValue({ outputPath: path.join(cacheDir, 'p'), timings: {} });
    const res = await call('POST', '/api/pos/generate', { licenseId: 'lic-1' });
    expect((await res.json()).delivery).toBeUndefined();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it('POS_DELIVERY=per-client restores the per-client build', async () => {
    process.env.POS_DELIVERY = 'per-client';
    mockGenerate.mockResolvedValue({ outputPath: path.join(cacheDir, 'p'), timings: {} });
    await call('POST', '/api/pos/generate', { licenseId: 'lic-1' });
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });
});

describe('downloading the generic installer', () => {
  beforeEach(async () => {
    await call('POST', '/api/pos/generate', { licenseId: 'lic-1' });
  });

  it('published: streamed through here, under the name of the business', async () => {
    process.env.GENERIC_INSTALLER_URL = 'https://downloads.example.test/CarthaPOS-Setup-1.0.0.exe';
    const link = await (await call('GET', '/api/pos/download-url?licenseId=lic-1')).json();
    expect(link.data.url).toMatch(/^\/api\/pos\/download\/signed\?dl=/);
    const realFetch = global.fetch;
    const answer = { status: 200 };
    const spy = jest.spyOn(global, 'fetch').mockImplementation((url, options) => (
      String(url).startsWith('https://downloads.') ? Promise.resolve(new Response('MZ-published', { ...answer, headers: { 'content-length': '12' } })) : realFetch(url, options)));
    try {
      const file = await fetch(`${base}${link.data.url}`);
      expect(file.headers.get('content-disposition')).toBe('attachment; filename="carthapos-Boulangerie-Soleil.exe"');
      expect(await file.text()).toBe('MZ-published');
      answer.status = 404;
      const missing = await fetch(`${base}${link.data.url}`);
      expect(missing.status).toBe(502);
      expect(missing.headers.get('content-disposition')).toBeNull();
    } finally { spy.mockRestore(); }
  });

  it('local, not built yet: 503 "being prepared" (the portal shows it)', async () => {
    const res = await call('GET', '/api/pos/download-url?licenseId=lic-1');
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('INSTALLER_PREPARING');
  });

  it('local, built: a signed link that streams the installer, which is never deleted', async () => {
    fakeLocalInstaller(licenseServerUrl());
    const link = await (await call('GET', '/api/pos/download-url?licenseId=lic-1')).json();
    expect(link.data.url).toMatch(/^\/api\/pos\/download\/signed\?dl=/);
    const file = await fetch(`${base}${link.data.url}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toBe('attachment; filename="carthapos-Boulangerie-Soleil.exe"');
    expect(await file.text()).toBe('MZ-fake-installer');
    expect(findGenericInstaller()).not.toBeNull(); // still there for the next client
  });

  it('an installer built from an OLDER template is never served, even when it is the newest finished build', async () => {
    // The previous version finished; the current one is still building (Generate starts it in the background).
    fakeLocalInstaller(licenseServerUrl(), { key: 'older0123456789abcd', content: 'MZ-old-version' });
    const res = await call('GET', '/api/pos/download-url?licenseId=lic-1');
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('INSTALLER_PREPARING');
    // Once the current version is built, that one is served.
    fakeLocalInstaller(licenseServerUrl(), { builtAt: '2000-01-01T00:00:00.000Z' });
    const link = await (await call('GET', '/api/pos/download-url?licenseId=lic-1')).json();
    expect(await (await fetch(`${base}${link.data.url}`)).text()).toBe('MZ-fake-installer');
  });

  it('another client cannot get a link for this licence', async () => {
    mockDb.licences.get('lic-1').clientId = 'someone-else';
    const res = await call('GET', '/api/pos/download-url?licenseId=lic-1');
    expect(res.status).toBe(404);
  });
});

describe('the generic installer contents', () => {
  it('its bundled config holds the server only: no licence, no design, no key', () => {
    const config = genericAppConfig('https://api.example.test');
    expect(config).toEqual({
      generic: true, theme: {}, modules: [],
      security: { licenseServerUrl: 'https://api.example.test', licenseFileName: 'license.key', requireUSBLicense: false },
    });
    expect(() => genericAppConfig(null)).toThrow(/LICENSE_SERVER_URL/);
  });

  it('is named CarthaPOS, keeping the template build settings', () => {
    const pkg = genericPackageJson(path.resolve(__dirname, '..', '..', 'pos-template'));
    expect(pkg.build.productName).toBe('CarthaPOS');
    expect(pkg.build.nsis.shortcutName).toBe('CarthaPOS');
    expect(pkg.build.asarUnpack).toContain('dist/app-config.json');
  });

  it('local testing without a configured URL activates against this backend; production needs one', () => {
    expect(licenseServerUrl()).toBe('http://localhost:3001');
    process.env.LICENSE_SERVER_URL = 'http://192.168.1.20:3001';
    expect(licenseServerUrl()).toBe('http://192.168.1.20:3001');
    delete process.env.LICENSE_SERVER_URL;
    const saved = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try { expect(licenseServerUrl()).toBeNull(); } finally { process.env.NODE_ENV = saved; }
  });

  it('a build for another server URL is not served', () => {
    fakeLocalInstaller('https://old.example.test');
    expect(findGenericInstaller('https://api.example.test')).toBeNull();
    expect(findGenericInstaller('https://old.example.test')).toMatchObject({ file: `CarthaPOS-Setup-1.0.0-${currentTemplateKey().slice(0, 8)}.exe` });
  });
});
