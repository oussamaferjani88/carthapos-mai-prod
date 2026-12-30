/**
 * Generic installer: activation by key (SHIP_PLAN.md §14).
 *
 * Every client installs the same app; on first launch the POS sends the activation key and
 * its machine fingerprint, and the server binds the licence and returns the signed licence
 * file plus the client's signed config (design, modules, business info).
 *
 * Real Ed25519 keys, the backend's real activationService and ThemeCustomizer (the same
 * config builder as a per-client build), the template's real LicenseVerifier and
 * appConfigSource. Only the database (licence rows) and the network (fetch → the service)
 * are replaced.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const backendCrypto = require('../../backend/src/services/license/crypto');
const PLATFORM = backendCrypto.generateKeyPair();
const ATTACKER = backendCrypto.generateKeyPair();
process.env.LICENSE_PRIVATE_KEY = PLATFORM.privateKeyPem;
process.env.LICENSE_PUBLIC_KEY = PLATFORM.publicKeyPem;

// ── the licence rows (in memory) ──────────────────────────────────────────────
const mockDb = { licences: new Map() };

jest.mock('../../backend/src/repositories/licenseRepository', () => ({
  findByKey: async (key) => {
    for (const licence of mockDb.licences.values()) if (licence.licenseKey === key) return licence;
    return null;
  },
}));

jest.mock('../../backend/src/services/licenseService', () => {
  const { ValidationError, NotFoundError } = require('../../backend/src/utils/errors');
  const { signPayload } = require('../../backend/src/services/license/crypto');
  const get = (id) => {
    const licence = mockDb.licences.get(id);
    if (!licence) throw new NotFoundError('License');
    return licence;
  };
  return {
    getLicenseById: async (id) => get(id),
    activateLicense: async (id, { machineFingerprint }) => {
      const licence = get(id);
      if (['REVOKED', 'SUSPENDED', 'EXPIRED'].includes(licence.status)) throw new ValidationError(`License is ${licence.status}`);
      if (licence.machineFingerprint && licence.machineFingerprint !== machineFingerprint) {
        throw new ValidationError('License is already bound to a different machine/USB device. Use transfer to move it.');
      }
      licence.machineFingerprint = machineFingerprint;
      licence.status = 'ACTIVATED';
      return licence;
    },
    generateLicenseFile: async (id) => {
      const licence = get(id);
      const payload = {
        version: 1,
        licenseId: licence.id,
        licenseKey: licence.licenseKey,
        clientName: licence.client.name,
        licenseType: 'LIFETIME',
        bindingType: 'MACHINE',
        machineFingerprint: licence.machineFingerprint || null,
        status: licence.status,
        issuedAt: new Date().toISOString(),
        modules: licence.modules.map((lm) => ({ name: lm.module.name, isEnabled: lm.isEnabled })),
      };
      const content = JSON.stringify({ format: 'carthapos-license', payload, signature: signPayload(payload, process.env.LICENSE_PRIVATE_KEY) });
      return { content, payload };
    },
  };
});

const activationService = require('../../backend/src/services/activationService');
const { ELECTRON } = require('./helpers/templateMain');
const LicenseVerifier = require(path.join(ELECTRON, 'license', 'LicenseVerifier.cjs'));
const { createAppConfigSource } = require(path.join(ELECTRON, 'config', 'appConfigSource.cjs'));
const { getMachineFingerprint } = require(path.join(ELECTRON, 'license', 'MachineIdentityProvider.cjs'));

const KEY = 'A1B2C3D4-E5F60718-293A4B5C-6D7E8F90';

function seedLicence(overrides = {}) {
  const licence = {
    id: 'lic-1',
    licenseKey: KEY,
    clientId: 'c1',
    client: { id: 'c1', name: 'Boulangerie Soleil' },
    bindingType: 'MACHINE',
    status: 'ISSUED',
    machineFingerprint: null,
    modules: [
      { isEnabled: true, module: { name: 'pos-core', displayName: 'Caisse' } },
      { isEnabled: true, module: { name: 'inventory', displayName: 'Stock' } },
    ],
    configuration: { businessName: 'Boulangerie Soleil', primaryColor: '#E11D48', currency: 'TND' },
    ...overrides,
  };
  mockDb.licences.set(licence.id, licence);
  return licence;
}

// fetch → the real service, with the controller's error-to-status mapping.
function serveWith(service) {
  return async (url, opts) => {
    const body = JSON.parse(opts.body);
    const route = new URL(url).pathname;
    try {
      const data = route.endsWith('/licenses/activate-by-key')
        ? await service.activateByKey(body)
        : await service.refreshConfig(body);
      return { ok: true, status: 200, json: async () => ({ success: true, data }) };
    } catch (error) {
      const status = error.statusCode || 500;
      return { ok: false, status, json: async () => ({ success: false, message: error.message }) };
    }
  };
}

describe('activation by key (generic installer)', () => {
  let userData;
  let appRoot;
  let savedFetch;

  beforeEach(() => {
    mockDb.licences.clear();
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-activation-'));
    appRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-app-'));
    // The generic installer's bundled config: only what every client shares.
    fs.mkdirSync(path.join(appRoot, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(appRoot, 'dist', 'app-config.json'), JSON.stringify({
      generic: true,
      modules: [],
      theme: {},
      security: { licenseServerUrl: 'https://api.example.test' },
    }));
    savedFetch = global.fetch;
    global.fetch = serveWith(activationService);
  });
  afterEach(() => {
    global.fetch = savedFetch;
    fs.rmSync(userData, { recursive: true, force: true });
    fs.rmSync(appRoot, { recursive: true, force: true });
  });

  function installedApp({ embeddedPublicKey = PLATFORM.publicKeyPem } = {}) {
    const app = {
      isPackaged: true,
      getPath: (name) => (name === 'exe' ? path.join(appRoot, 'CarthaPOS.exe') : userData),
      getAppPath: () => appRoot,
    };
    const configSource = createAppConfigSource({ app, embeddedPublicKey });
    const verifier = new LicenseVerifier({ app, loadAppConfig: () => configSource.load(), embeddedPublicKey, configSource });
    return { app, configSource, verifier };
  }

  it('before activation the generic app has no licence and no client design', async () => {
    seedLicence();
    const { verifier, configSource } = installedApp();
    expect(await verifier.validateLocal()).toMatchObject({ isValid: false, reason: 'NO_LICENSE' });
    expect(configSource.load().theme).toEqual({});
  });

  it('a valid key binds this machine and installs the client licence and design', async () => {
    seedLicence();
    const { verifier, configSource } = installedApp();

    const result = await verifier.activateWithKey(KEY.toLowerCase().replace(/-/g, ' ')); // as typed
    expect(result).toMatchObject({ isValid: true, status: 'ACTIVATED' });
    expect(mockDb.licences.get('lic-1').machineFingerprint).toBe(await getMachineFingerprint());

    // The next start: the licence validates offline and the design is the client's.
    configSource.invalidate();
    const fresh = installedApp();
    expect(await fresh.verifier.validateLocal()).toMatchObject({ isValid: true });
    const config = fresh.configSource.load();
    expect(config.modules.map((m) => m.name)).toEqual(['pos-core', 'inventory']);
    expect(config.license).toMatchObject({ id: 'lic-1', key: KEY });
    expect(config.database.filename).toBe('Boulangerie-Soleil.db');
    expect(config.activation).toMatchObject({ source: 'activation', licenseId: 'lic-1' });
    // The installed app keeps talking to the server it was built for.
    expect(config.security.licenseServerUrl).toBe('https://api.example.test');
    expect(config.security.licensePublicKey).toBeUndefined();
    expect(config.licenseFile).toBeUndefined();
  });

  it('a licence file left on the PC without its client config (an older install or test) is not an activation: the key is asked', async () => {
    seedLicence();
    const first = installedApp();
    await first.verifier.activateWithKey(KEY);
    // Same PC, the client config is gone (another app's folder, a test build...): only license.key remains.
    fs.rmSync(first.configSource.clientConfigPath());
    expect(fs.existsSync(path.join(userData, 'license.key'))).toBe(true);
    const later = installedApp();
    expect(await later.verifier.validateLocal()).toMatchObject({ isValid: false, reason: 'NO_LICENSE' });
    expect(later.configSource.load().theme).toEqual({}); // what the POS would have run with: no design
    // Typing the key again brings the licence AND the design back.
    expect(await later.verifier.activateWithKey(KEY)).toMatchObject({ isValid: true });
    later.configSource.invalidate();
    const again = installedApp();
    expect(await again.verifier.validateLocal()).toMatchObject({ isValid: true });
    expect(again.configSource.load().theme.businessName).toBe('Boulangerie Soleil');
  });

  it('a licence signed with a former platform key (reinstall after a key change) asks for the key, and typing it works', async () => {
    seedLicence();
    await installedApp().verifier.activateWithKey(KEY);
    // The same PC still holds that licence; the new installer trusts another key.
    const oldFile = JSON.parse(fs.readFileSync(path.join(userData, 'license.key'), 'utf8'));
    oldFile.signature = backendCrypto.signPayload(oldFile.payload, ATTACKER.privateKeyPem);
    fs.writeFileSync(path.join(userData, 'license.key'), JSON.stringify(oldFile));
    const reinstalled = installedApp();
    expect(await reinstalled.verifier.validateLocal()).toMatchObject({ isValid: false, status: 'NO_LICENSE', reason: 'NO_LICENSE' });
    expect(await reinstalled.verifier.activateWithKey(KEY)).toMatchObject({ isValid: true });
    expect(await installedApp().verifier.validateLocal()).toMatchObject({ isValid: true });
  });

  it('a client config for ANOTHER licence does not validate this licence file', async () => {
    seedLicence();
    seedLicence({ id: 'lic-2', licenseKey: 'B1C2D3E4-F5061728-394A5B6C-7D8E9F01', client: { id: 'c2', name: 'Café Lune' }, configuration: { businessName: 'Café Lune' } });
    const { verifier } = installedApp();
    await verifier.activateWithKey('B1C2D3E4-F5061728-394A5B6C-7D8E9F01');
    const otherConfig = fs.readFileSync(path.join(userData, 'client-config.json'), 'utf8');
    await verifier.activateWithKey(KEY); // licence + config of lic-1
    fs.writeFileSync(path.join(userData, 'client-config.json'), otherConfig); // lic-2's config next to lic-1's licence
    const later = installedApp();
    expect(await later.verifier.validateLocal()).toMatchObject({ isValid: false, reason: 'NO_LICENSE' });
  });

  it('a per-client build (no `generic` flag) still runs on its licence alone: its config is inside the app', async () => {
    seedLicence();
    const first = installedApp();
    await first.verifier.activateWithKey(KEY);
    fs.rmSync(first.configSource.clientConfigPath());
    fs.writeFileSync(path.join(appRoot, 'dist', 'app-config.json'), JSON.stringify({ modules: [], theme: { businessName: 'Built in' }, security: { licenseServerUrl: 'https://api.example.test' } }));
    const perClient = installedApp();
    expect(perClient.configSource.isGenericBuild()).toBe(false);
    expect(await perClient.verifier.validateLocal()).toMatchObject({ isValid: true });
  });

  it('the design published in the portal (configuration.rawConfig.layoutDocument) arrives with the activation', async () => {
    const published = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'publish-payload-tuiles.json'), 'utf8'));
    seedLicence({ configuration: { businessName: 'Boulangerie Soleil', rawConfig: { layoutDocument: published.layoutDocument } } });
    const { verifier, configSource } = installedApp();
    await verifier.activateWithKey(KEY);
    configSource.invalidate();
    const layout = installedApp().configSource.load().layout;
    expect(layout).toEqual({ schemaVersion: expect.any(Number), document: published.layoutDocument });
  });

  it('serves exactly the config a per-client build would write (same builder)', async () => {
    const licence = seedLicence();
    const { verifier, configSource } = installedApp();
    await verifier.activateWithKey(KEY);
    const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');
    const perClient = new ThemeCustomizer(null, licence).buildAppConfig().appConfig;
    const served = configSource.load();
    for (const key of ['modules', 'theme', 'database', 'printer', 'features', 'license']) {
      expect(served[key]).toEqual(JSON.parse(JSON.stringify(perClient[key])));
    }
  });

  it('an unknown or malformed key is refused without binding anything', async () => {
    seedLicence();
    const { verifier } = installedApp();
    expect(await verifier.activateWithKey('FFFFFFFF-FFFFFFFF-FFFFFFFF-FFFFFFFF')).toMatchObject({ isValid: false, reason: 'INVALID_KEY' });
    expect(await verifier.activateWithKey('not-a-key-at-all-123')).toMatchObject({ isValid: false, reason: 'INVALID_KEY' });
    expect(mockDb.licences.get('lic-1').machineFingerprint).toBeNull();
    expect(fs.existsSync(path.join(userData, 'license.key'))).toBe(false);
  });

  it('a key already activated on another machine is refused (no second POS on one licence)', async () => {
    seedLicence({ machineFingerprint: 'another-machine-fingerprint-0000', status: 'ACTIVATED' });
    const { verifier } = installedApp();
    expect(await verifier.activateWithKey(KEY)).toMatchObject({ isValid: false, reason: 'ALREADY_BOUND' });
    expect(fs.existsSync(path.join(userData, 'client-config.json'))).toBe(false);
  });

  it('reinstalling on the SAME machine re-activates with the same key', async () => {
    seedLicence({ machineFingerprint: await getMachineFingerprint(), status: 'ACTIVATED' });
    const { verifier } = installedApp();
    expect(await verifier.activateWithKey(KEY)).toMatchObject({ isValid: true });
  });

  it('offline: a clear network error, nothing stored', async () => {
    seedLicence();
    global.fetch = async () => { throw new Error('ENOTFOUND'); };
    const { verifier } = installedApp();
    expect(await verifier.activateWithKey(KEY)).toMatchObject({ isValid: false, reason: 'NETWORK_ERROR' });
    expect(fs.existsSync(path.join(userData, 'license.key'))).toBe(false);
  });

  it('a response signed with another key is refused (a fake server cannot install a licence)', async () => {
    seedLicence();
    const { verifier } = installedApp({ embeddedPublicKey: ATTACKER.publicKeyPem });
    expect(await verifier.activateWithKey(KEY)).toMatchObject({ isValid: false, reason: 'INVALID_SIGNATURE' });
    expect(fs.existsSync(path.join(userData, 'license.key'))).toBe(false);
    expect(fs.existsSync(path.join(userData, 'client-config.json'))).toBe(false);
  });

  it('an edited client-config.json is ignored: the app falls back to the bundled config', async () => {
    seedLicence();
    const { verifier, configSource } = installedApp();
    await verifier.activateWithKey(KEY);
    const file = configSource.clientConfigPath();
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8'));
    envelope.payload.config.theme.primaryColor = '#000000';
    fs.writeFileSync(file, JSON.stringify(envelope));
    configSource.invalidate();
    expect(configSource.load().activation).toBeUndefined();
    expect(configSource.load().theme).toEqual({});
  });

  it('a design changed in the portal reaches the activated POS (applies at next start)', async () => {
    const licence = seedLicence();
    const { verifier, configSource } = installedApp();
    await verifier.activateWithKey(KEY);
    expect(await verifier.refreshClientConfig()).toBe('unchanged');

    licence.configuration = { ...licence.configuration, businessName: 'Soleil & Fils' };
    expect(await verifier.refreshClientConfig()).toBe('updated');
    configSource.invalidate();
    expect(configSource.load().database.filename).toBe('Soleil-&-Fils.db');
  });

  it('the config refresh answers only the bound machine', async () => {
    seedLicence({ machineFingerprint: 'another-machine-fingerprint-0000', status: 'ACTIVATED' });
    await expect(activationService.refreshConfig({ licenseKey: KEY, machineFingerprint: 'yet-another-machine-000000' }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('normalises a typed key', () => {
    expect(activationService.normalizeLicenseKey(' a1b2c3d4 e5f60718-293a4b5c6d7e8f90 ')).toBe(KEY);
    expect(activationService.normalizeLicenseKey('A1B2')).toBeNull();
    expect(activationService.normalizeLicenseKey(null)).toBeNull();
  });
});
