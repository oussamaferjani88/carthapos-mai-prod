/**
 * M7 item 5: enabled modules come from the SIGNED licence
 * (pos-template/src/electron/security/enabledModules.cjs, ipc-license-handlers.cjs,
 * ipc-app-handlers.cjs). Editing app-config.json cannot enable a module the licence
 * does not include.
 */

const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const { ELECTRON } = require('./helpers/templateMain');
const { resolveEnabledModules, applyEnabledModules } = require(path.join(ELECTRON, 'security', 'enabledModules.cjs'));
const { registerLicenseHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-license-handlers.cjs'));
const { registerAppHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-app-handlers.cjs'));

const SIGNED = { isValid: true, status: 'ACTIVE', license: { licenseKey: 'K', modules: [{ name: 'pos-core' }, { name: 'reports' }, { name: 'inventory' }] } };
// What a client could put in app-config.json (the generator also adds feature-derived modules).
const EDITED_CONFIG = {
  theme: { businessName: 'Café' },
  modules: [
    { name: 'pos-core', displayName: 'Caisse', isEnabled: true },
    { name: 'reports', displayName: 'Rapports', isEnabled: true },
    { name: 'kitchen', displayName: 'Cuisine', isEnabled: true },
    { name: 'user-management', isEnabled: true },
    { name: 'admin-backdoor', isEnabled: true },
  ],
};

function wire({ licenseResult, isPackaged = true, config = EDITED_CONFIG }) {
  const handlers = {};
  const ipc = { handle: (channel, fn) => { handlers[channel] = fn; } };
  const verifier = { validateLocal: async () => licenseResult, activate: async () => licenseResult };
  const { moduleSource } = registerLicenseHandlers({ app: { isPackaged }, loadAppConfig: () => config, ipcMainOverride: ipc, verifier });
  const db = { getData: async () => [] }; // no settings overlay
  registerAppHandlers(() => config, db, moduleSource, ipc);
  return handlers;
}

describe('resolveEnabledModules', () => {
  it('a verified licence: its signed modules only (plus the mandatory set, user management included)', () => {
    expect(resolveEnabledModules({ licenseResult: SIGNED, appConfig: EDITED_CONFIG, isPackaged: true }))
      .toEqual({ source: 'signed-license', modules: ['pos-core', 'inventory', 'reports', 'user-management'] });
  });

  it('a signed module with isEnabled: false is not enabled (MODULES_AUDIT §5 M1)', () => {
    const licence = { isValid: true, license: { modules: [{ name: 'kitchen', isEnabled: false }, { name: 'tables', isEnabled: true }] } };
    const { modules } = resolveEnabledModules({ licenseResult: licence, appConfig: {}, isPackaged: true });
    expect(modules).toContain('tables');
    expect(modules).not.toContain('kitchen');
  });

  it('old names in a signed licence are mapped (the file is not rewritten)', () => {
    const licence = { isValid: true, license: { modules: ['kitchen-printer', { name: 'table-management' }, 'loyalty-program'] } };
    const { modules } = resolveEnabledModules({ licenseResult: licence, appConfig: {}, isPackaged: true });
    expect(modules).toEqual(expect.arrayContaining(['kitchen', 'tables', 'loyalty', 'user-management']));
    expect(licence.license.modules[0]).toBe('kitchen-printer');
  });

  it('a verified but expired licence still lists its signed modules (the licence gate blocks the app)', () => {
    const expired = { isValid: false, status: 'EXPIRED', license: SIGNED.license };
    expect(resolveEnabledModules({ licenseResult: expired, appConfig: EDITED_CONFIG, isPackaged: true }).source).toBe('signed-license');
  });

  it('no verified licence in a dev build: app-config, marked unsigned', () => {
    expect(resolveEnabledModules({ licenseResult: { isValid: false, license: null }, appConfig: EDITED_CONFIG, isPackaged: false }))
      .toEqual({ source: 'app-config-unsigned-dev', modules: ['pos-core', 'inventory', 'reports', 'user-management', 'kitchen', 'admin-backdoor'] });
  });

  it('no verified licence in a packaged build: nothing', () => {
    expect(resolveEnabledModules({ licenseResult: null, appConfig: EDITED_CONFIG, isPackaged: true })).toEqual({ source: 'none', modules: [] });
  });
});

describe('the IPC channels', () => {
  it('license:enabled-modules returns the signed list', async () => {
    const handlers = wire({ licenseResult: SIGNED });
    expect(await handlers['license:enabled-modules']({ sender: { id: 1 } })).toEqual({ source: 'signed-license', modules: ['pos-core', 'inventory', 'reports', 'user-management'] });
  });

  it('get-app-config: an edited app-config.json cannot enable a module the licence lacks', async () => {
    const handlers = wire({ licenseResult: SIGNED });
    const config = await handlers['get-app-config']({ sender: { id: 1 } });
    const names = config.modules.map((m) => m.name);
    expect(names).toEqual(['pos-core', 'inventory', 'reports', 'user-management']);
    expect(names).not.toContain('kitchen');
    expect(names).not.toContain('admin-backdoor');
    expect(config.modulesSource).toBe('signed-license');
    // Display data of licensed modules is kept; the loader's object is not mutated.
    expect(config.modules[0]).toEqual({ name: 'pos-core', displayName: 'Caisse', isEnabled: true });
    expect(EDITED_CONFIG.modules).toHaveLength(5);
  });

  it('get-app-config in a dev build without a licence keeps app-config modules, marked', async () => {
    const handlers = wire({ licenseResult: { isValid: false, license: null }, isPackaged: false });
    const config = await handlers['get-app-config']({ sender: { id: 1 } });
    expect(config.modulesSource).toBe('app-config-unsigned-dev');
    expect(config.modules.map((m) => m.name)).toContain('kitchen');
  });

  it('applyEnabledModules adds a signed module app-config does not list', () => {
    expect(applyEnabledModules({ modules: [] }, { modules: ['tables'] })).toEqual([{ name: 'tables', isEnabled: true }]);
  });
});
