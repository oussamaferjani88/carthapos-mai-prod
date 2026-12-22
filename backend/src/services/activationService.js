'use strict';

/**
 * Activation by key, for the generic installer.
 *
 * Every client downloads the SAME installer (one per POS version). On first launch the POS
 * asks for the client's activation key (the licence key shown in the portal), then:
 *   1. binds the licence to this machine (licenseService.activateLicense: a key already
 *      bound to another machine is refused),
 *   2. receives the signed licence file (modules, status, binding), and
 *   3. receives the client's config (design, modules, business info) in a signed envelope.
 *
 * The config is the object the per-client generator writes into app-config.json
 * (ThemeCustomizer.buildAppConfig), so a generic install and a per-client build show the
 * same POS. The POS verifies the envelope with the public key embedded in its main-process
 * code and refuses an edited one (pos-template/src/electron/config/appConfigSource.cjs).
 *
 * `refreshConfig` lets an activated POS fetch a newer design later, only for the machine
 * the licence is bound to.
 */

const licenseRepository = require('../repositories/licenseRepository');
const licenseService = require('./licenseService');
const licenseCrypto = require('./license/crypto');
const { getPrivateKey } = require('./license/keys');
const { NotFoundError, ValidationError, ForbiddenError } = require('../utils/errors');

const CONFIG_ENVELOPE_FORMAT = 'carthapos-config';
const CONFIG_ENVELOPE_VERSION = 1;

// Keys the generic POS keeps from its own bundled config, never from the served one:
// the server it talks to and the dev-only public key.
const SERVED_SECURITY_DROP = ['licensePublicKey', 'licenseServerUrl'];

/**
 * Accepts the key as typed: any case, with or without dashes or spaces.
 * Licence keys are 4 groups of 8 hex characters (licenseService.generateLicenseKey).
 * @returns {string|null} the canonical key, or null when it cannot be one
 */
function normalizeLicenseKey(input) {
  if (typeof input !== 'string') return null;
  const compact = input.toUpperCase().replace(/[\s-]/g, '');
  if (!/^[0-9A-F]{32}$/.test(compact)) return null;
  return compact.match(/.{8}/g).join('-');
}

async function findByKeyOrFail(licenseKey) {
  const key = normalizeLicenseKey(licenseKey);
  // One message for a malformed and an unknown key: the response says nothing about
  // which keys exist.
  if (!key) throw new NotFoundError('Activation key');
  const license = await licenseRepository.findByKey(key);
  if (!license) throw new NotFoundError('Activation key');
  return license;
}

/**
 * The client's config, as the generator would write it, minus what the generic POS keeps
 * from its own build (server URL, public key) and minus the embedded licence file (the
 * licence travels on its own).
 */
function buildClientConfig(license) {
  // Required lazily: the generator module pulls in the build tooling's logger and paths.
  const ThemeCustomizer = require('../../utils/generators/ThemeCustomizer');
  const { appConfig } = new ThemeCustomizer(null, license).buildAppConfig();
  const config = { ...appConfig };
  delete config.licenseFile;
  if (config.security) {
    config.security = { ...config.security };
    for (const key of SERVED_SECURITY_DROP) delete config.security[key];
  }
  // Signed bytes = what the POS will parse: drop undefined values the way JSON does.
  return JSON.parse(JSON.stringify(config));
}

function signConfig(license, config) {
  const payload = {
    version: CONFIG_ENVELOPE_VERSION,
    licenseId: license.id,
    licenseKey: license.licenseKey,
    issuedAt: new Date().toISOString(),
    config
  };
  return {
    format: CONFIG_ENVELOPE_FORMAT,
    payload,
    signature: licenseCrypto.signPayload(payload, getPrivateKey())
  };
}

async function deliverFor(licenseId) {
  const licenseFile = await licenseService.generateLicenseFile(licenseId);
  const license = await licenseService.getLicenseById(licenseId);
  return {
    licenseFile: licenseFile.content,
    clientConfig: signConfig(license, buildClientConfig(license))
  };
}

/**
 * First launch of a generic install: bind and deliver.
 * Re-activating on the SAME machine (a reinstall) is allowed; another machine is refused
 * by licenseService.activateLicense (a transfer is a staff action).
 */
async function activateByKey({ licenseKey, machineFingerprint, usbDeviceId = null }) {
  if (!machineFingerprint) throw new ValidationError('machineFingerprint is required');
  const license = await findByKeyOrFail(licenseKey);
  const bindingType = license.bindingType || 'MACHINE';
  if (bindingType !== 'MACHINE' && !usbDeviceId) {
    throw new ValidationError('This licence is bound to a USB key: insert the USB key that carries it.');
  }
  await licenseService.activateLicense(license.id, {
    machineFingerprint,
    usbDeviceId,
    performedBy: 'pos-activation-key'
  });
  return deliverFor(license.id);
}

/**
 * An activated POS asks for its latest config (a design or module change in the portal).
 * Only the machine the licence is bound to gets it.
 */
async function refreshConfig({ licenseKey, machineFingerprint }) {
  if (!machineFingerprint) throw new ValidationError('machineFingerprint is required');
  const license = await findByKeyOrFail(licenseKey);
  if (!license.machineFingerprint || license.machineFingerprint !== machineFingerprint) {
    throw new ForbiddenError('This licence is bound to another device.');
  }
  if (['REVOKED', 'REPLACED', 'SUSPENDED', 'EXPIRED'].includes(license.status)) {
    throw new ForbiddenError(`License is ${license.status}`);
  }
  return deliverFor(license.id);
}

module.exports = {
  activateByKey,
  refreshConfig,
  normalizeLicenseKey,
  buildClientConfig,
  signConfig,
  CONFIG_ENVELOPE_FORMAT
};
