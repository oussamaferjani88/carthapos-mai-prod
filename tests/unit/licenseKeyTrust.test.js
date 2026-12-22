/**
 * M7 item 5 (follow-up): the licence public key a packaged POS trusts is the one the
 * generator embedded in the main-process code (src/electron/license/embeddedPublicKey.cjs),
 * never the one in app-config.json — that file ships unpacked and editable, and a key
 * there let anyone sign their own licence and enable every module. Real Ed25519 keys,
 * the backend's real signer, the template's real LicenseVerifier and module source.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLATFORM = require('../../backend/src/services/license/crypto').generateKeyPair();
const ATTACKER = require('../../backend/src/services/license/crypto').generateKeyPair();
process.env.LICENSE_PUBLIC_KEY = PLATFORM.publicKeyPem;

const { signPayload } = require('../../backend/src/services/license/crypto');
const ThemeCustomizer = require('../../backend/utils/generators/ThemeCustomizer');
const { ELECTRON } = require('./helpers/templateMain');
const LicenseVerifier = require(path.join(ELECTRON, 'license', 'LicenseVerifier.cjs'));
const { getMachineFingerprint } = require(path.join(ELECTRON, 'license', 'MachineIdentityProvider.cjs'));
const { resolveEnabledModules } = require(path.join(ELECTRON, 'security', 'enabledModules.cjs'));

async function licenceFile(privateKeyPem, modules) {
  const payload = {
    version: 1,
    licenseKey: 'TEST-KEY',
    clientName: 'Test',
    licenseType: 'LIFETIME',
    bindingType: 'MACHINE',
    status: 'ACTIVE',
    machineFingerprint: await getMachineFingerprint(),
    issuedAt: new Date().toISOString(),
    modules: modules.map((name) => ({ name })),
  };
  return JSON.stringify({ format: 'carthapos-license', payload, signature: signPayload(payload, privateKeyPem) });
}

describe('which licence key the POS trusts', () => {
  let userData;
  beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-key-trust-'));
  });
  afterEach(() => {
    fs.rmSync(userData, { recursive: true, force: true });
  });

  function verifier({ isPackaged, embeddedPublicKey, config }) {
    const app = { isPackaged, getPath: () => userData, getAppPath: () => userData };
    return new LicenseVerifier({ app, loadAppConfig: () => config, embeddedPublicKey });
  }
  const install = (content) => fs.writeFileSync(path.join(userData, 'license.key'), content, 'utf8');

  it('packaged: a licence signed with the embedded key is valid, with its signed modules', async () => {
    install(await licenceFile(PLATFORM.privateKeyPem, ['pos-core', 'reports']));
    const result = await verifier({ isPackaged: true, embeddedPublicKey: PLATFORM.publicKeyPem, config: {} }).validateLocal();
    expect(result).toMatchObject({ isValid: true, status: 'ACTIVE' });
    expect(resolveEnabledModules({ licenseResult: result, appConfig: {}, isPackaged: true }).modules).toEqual(['pos-core', 'inventory', 'reports', 'user-management']); // signed + the mandatory set
  });

  it('packaged: an edited app-config.json with its own key and self-signed licence enables nothing', async () => {
    install(await licenceFile(ATTACKER.privateKeyPem, ['pos-core', 'reports', 'kitchen', 'user-management']));
    const edited = { security: { licensePublicKey: ATTACKER.publicKeyPem }, modules: [{ name: 'kitchen', isEnabled: true }] };
    const result = await verifier({ isPackaged: true, embeddedPublicKey: PLATFORM.publicKeyPem, config: edited }).validateLocal();
    expect(result).toMatchObject({ isValid: false, reason: 'INVALID_SIGNATURE', license: null });
    expect(resolveEnabledModules({ licenseResult: result, appConfig: edited, isPackaged: true })).toEqual({ source: 'none', modules: [] });
  });

  it('packaged without an embedded key: the app-config key is not trusted either', async () => {
    install(await licenceFile(ATTACKER.privateKeyPem, ['pos-core']));
    const edited = { security: { licensePublicKey: ATTACKER.publicKeyPem } };
    const result = await verifier({ isPackaged: true, embeddedPublicKey: null, config: edited }).validateLocal();
    expect(result.reason).toBe('INVALID_SIGNATURE');
  });

  it('unpackaged dev build without an embedded key still reads the app-config key', async () => {
    install(await licenceFile(PLATFORM.privateKeyPem, ['pos-core']));
    const config = { security: { licensePublicKey: PLATFORM.publicKeyPem } };
    expect((await verifier({ isPackaged: false, embeddedPublicKey: null, config }).validateLocal()).isValid).toBe(true);
  });

  it('the template ships no key: only the generator puts one in', () => {
    expect(require(path.join(ELECTRON, 'license', 'embeddedPublicKey.cjs'))).toBeNull();
  });

  it('the generator writes the platform key into the generated main-process code', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-key-gen-'));
    try {
      new ThemeCustomizer(projectPath, { configuration: {} }).writeEmbeddedPublicKey();
      const written = path.join(projectPath, 'src', 'electron', 'license', 'embeddedPublicKey.cjs');
      expect(require(written)).toBe(PLATFORM.publicKeyPem.trim()); // keys.js trims the env value
    } finally {
      fs.rmSync(projectPath, { recursive: true, force: true });
    }
  });
});
