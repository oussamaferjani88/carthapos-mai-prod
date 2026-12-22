'use strict';

/**
 * License IPC Handlers
 * Canonical contract: { isValid, status, reason, license }
 */

const LicenseVerifier = require('../license/LicenseVerifier.cjs');
const { detectUSBDrives } = require('../license/USBIdentityProvider.cjs');
const { createModuleSource } = require('../security/enabledModules.cjs');

const RELAUNCH_DELAY_MS = 1500; // lets the licence screen show "Activated" first
const CONFIG_REFRESH_DELAY_MS = 20000; // after start-up, off the critical path

/**
 * Returns { moduleSource }: the modules the SIGNED licence enables
 * (security/enabledModules.cjs), shared with get-app-config.
 * `ipcMainOverride` / `verifier`: tests only.
 */
function registerLicenseHandlers({ app, loadAppConfig, ipcMainOverride, verifier: verifierOverride }) {
  const ipcMain = ipcMainOverride || require('electron').ipcMain;
  // The real verifier stores a client config received at activation (generic installer).
  const verifier = verifierOverride || new LicenseVerifier({
    app,
    loadAppConfig,
    configSource: require('../config/appConfigSource.cjs').getAppConfigSource()
  });
  const moduleSource = createModuleSource({ verifier, loadAppConfig, isPackaged: Boolean(app?.isPackaged) });

  // Read-only: the enabled modules and where they come from ('signed-license', or the
  // unsigned app-config fallback of a dev build). Route gating and the layout renderer
  // use it; a renderer cannot widen it.
  ipcMain.handle('license:enabled-modules', async () => moduleSource.get());

  ipcMain.handle('validate-license', async () => {
    try {
      return await verifier.validateLocal();
    } catch (error) {
      console.error('[validate-license] error:', error);
      return { isValid: false, status: null, reason: 'LICENSE_CORRUPTED', license: null };
    }
  });

  ipcMain.handle('activate-license', async () => {
    try {
      moduleSource.invalidate();
      return await verifier.activate();
    } catch (error) {
      console.error('[activate-license] error:', error);
      return { isValid: false, status: 'ACTIVATION_REQUIRED', reason: 'ACTIVATION_REQUIRED', license: null };
    }
  });

  // Generic installer, first launch: the activation key typed on the licence screen.
  // On success the app restarts, so the database, modules and design all load from the
  // activated config (the database file name comes from it).
  ipcMain.handle('license:activate-with-key', async (_event, licenseKey) => {
    try {
      moduleSource.invalidate();
      const result = await verifier.activateWithKey(licenseKey);
      if (result.isValid && app && typeof app.relaunch === 'function') {
        setTimeout(() => {
          app.relaunch();
          app.exit(0);
        }, RELAUNCH_DELAY_MS);
      }
      return result;
    } catch (error) {
      console.error('[license:activate-with-key] error:', error.message);
      return { isValid: false, status: 'NO_LICENSE', reason: 'ACTIVATION_REFUSED', license: null };
    }
  });

  ipcMain.handle('detect-usb-drives', async () => {
    try {
      return await detectUSBDrives();
    } catch (error) {
      console.error('[detect-usb-drives] error:', error);
      return [];
    }
  });

  // A POS activated by key picks up a newer design from the portal in the background;
  // it applies at the next start. Offline, nothing happens.
  if (!verifierOverride) {
    setTimeout(() => {
      verifier.refreshClientConfig().then((outcome) => {
        if (outcome === 'updated') console.log('[license] a newer client config was stored; it applies at the next start');
      });
    }, CONFIG_REFRESH_DELAY_MS);
  }

  return { moduleSource };
}

module.exports = { registerLicenseHandlers };
