#!/usr/bin/env node
/**
 * Build the generic CarthaPOS installer for the current pos-template version (Windows only:
 * NSIS). Every client downloads this one file and activates it with their licence key
 * (SHIP_PLAN.md §14).
 *
 *   cd backend
 *   LICENSE_PUBLIC_KEY=... LICENSE_SERVER_URL=https://api.example.com node scripts/build-generic-installer.js
 *
 * Needs: the platform licence PUBLIC key (LICENSE_PUBLIC_KEY or LICENSE_PUBLIC_KEY_FILE,
 * the one the server signs with) and the server the POS activates against
 * (LICENSE_SERVER_URL, else API_PUBLIC_URL). Reuses the build cache: a template version
 * already built is not rebuilt.
 *
 * Then publish the printed file (a GitHub release, R2, any static host) and set
 * GENERIC_INSTALLER_URL on the backend to its https URL.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { ensureGenericInstaller, licenseServerUrl } = require('../utils/generators/buildCache/genericInstaller');
const perfLogger = require('../utils/generators/PerfLogger');
const { getPublicKey } = require('../src/services/license/keys');

async function main() {
  if (process.platform !== 'win32') {
    console.error('The installer is an NSIS (Windows) build: run this on Windows.');
    process.exit(2);
  }
  const serverUrl = licenseServerUrl();
  if (!serverUrl) {
    console.error('Set LICENSE_SERVER_URL (or API_PUBLIC_URL): the server the POS activates against.');
    process.exit(2);
  }
  const started = Date.now();
  const installer = await ensureGenericInstaller({
    publicKeyPem: getPublicKey(),
    serverUrl,
    run: (name, cmd, opts) => perfLogger.measureCommand(name, cmd, opts),
    log: (message) => console.log(message),
  });
  console.log(JSON.stringify({
    path: installer.path,
    file: installer.file,
    version: installer.version,
    serverUrl: installer.serverUrl,
    sha256: installer.sha256,
    sizeMB: Math.round(installer.size / 1048576),
    reused: installer.hit,
    seconds: Math.round((Date.now() - started) / 1000),
  }, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
