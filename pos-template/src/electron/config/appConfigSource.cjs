'use strict';

/**
 * The one place the main process reads the POS's app config.
 *
 * Two sources, in order:
 *   1. The CLIENT config delivered at activation (generic installer): a signed envelope
 *      `{ format: 'carthapos-config', payload: { licenseId, licenseKey, issuedAt, config },
 *      signature }` stored in userData/client-config.json. It is used only when its
 *      signature verifies with the trusted public key; an edited or foreign file is ignored.
 *   2. The BUNDLED app-config.json shipped in the app (dist/ when packaged). In a generic
 *      installer it holds only what every client shares (the licence server URL); in a
 *      per-client build (the older path) it holds the whole client config.
 *
 * The client config wins over the bundled one, except for the keys the installed app keeps
 * from its own build: `security.licenseServerUrl` (where this build activates) and
 * `security.licensePublicKey` (dev builds only).
 *
 * Trusted key: the one embedded in the main-process code (license/embeddedPublicKey.cjs);
 * the bundled config's key only in an unpackaged dev build, as in LicenseVerifier.
 */

const fs = require('fs');
const path = require('path');
const { verifyEnvelope } = require('../license/signedEnvelope.cjs');

const CLIENT_CONFIG_FILE = 'client-config.json';
const CONFIG_FORMAT = 'carthapos-config';
const CONFIG_VERSION = 1;
const KEPT_FROM_BUILD = ['licenseServerUrl', 'licensePublicKey'];

// pos-template/ (this file is pos-template/src/electron/config/appConfigSource.cjs).
const TEMPLATE_ROOT = path.join(__dirname, '..', '..', '..');

function readJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.warn(`[appConfigSource] unreadable ${file}: ${err.message}`);
    return null;
  }
}

function createAppConfigSource({ app, embeddedPublicKey, templateRoot = TEMPLATE_ROOT }) {
  let cached = null;

  function bundledCandidates() {
    if (app.isPackaged) {
      return [
        path.join(app.getAppPath(), 'dist', 'app-config.json'),
        path.join(path.dirname(app.getPath('exe')), 'resources', 'config.json')
      ];
    }
    return [
      path.join(templateRoot, 'public', 'app-config.json'),
      path.join(templateRoot, 'src', 'config', 'app-config.json')
    ];
  }

  function readBundled() {
    for (const candidate of bundledCandidates()) {
      const config = readJson(candidate);
      if (config) return config;
    }
    return null;
  }

  function clientConfigPath() {
    return path.join(app.getPath('userData'), CLIENT_CONFIG_FILE);
  }

  function trustedKey(bundled) {
    if (embeddedPublicKey) return embeddedPublicKey;
    if (app.isPackaged) return null;
    return bundled?.security?.licensePublicKey || null;
  }

  /** The envelope if it is well-formed and its signature verifies, else null. */
  function verified(envelope, bundled) {
    if (!envelope || envelope.format !== CONFIG_FORMAT) return null;
    const payload = envelope.payload;
    if (!payload || typeof payload.config !== 'object' || payload.config === null) return null;
    if ((payload.version || 1) > CONFIG_VERSION) return null;
    if (!verifyEnvelope(envelope, trustedKey(bundled), CONFIG_FORMAT)) return null;
    return envelope;
  }

  function merge(bundled, envelope) {
    const base = bundled || {};
    const served = envelope.payload.config;
    const security = { ...(served.security || {}) };
    for (const key of KEPT_FROM_BUILD) {
      if (base.security && base.security[key] !== undefined) security[key] = base.security[key];
    }
    return {
      ...base,
      ...served,
      security,
      activation: {
        source: 'activation',
        licenseId: envelope.payload.licenseId || null,
        licenseKey: envelope.payload.licenseKey || null,
        issuedAt: envelope.payload.issuedAt || null
      }
    };
  }

  function load() {
    if (cached) return cached;
    const bundled = readBundled();
    const envelope = verified(readJson(clientConfigPath()), bundled);
    if (!envelope && fs.existsSync(clientConfigPath())) {
      console.warn('[appConfigSource] client-config.json ignored: missing, edited or not signed by the trusted key');
    }
    cached = envelope ? merge(bundled, envelope) : bundled;
    return cached;
  }

  /**
   * Store a client config received from the server, only if it verifies. Atomic write.
   * @returns {boolean} whether it was stored
   */
  function saveClientConfig(envelope) {
    const bundled = readBundled();
    if (!verified(envelope, bundled)) return false;
    const target = clientConfigPath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), 'utf8');
    fs.renameSync(tmp, target);
    cached = null;
    return true;
  }

  /** The stored, verified envelope (for a refresh: is the server's one newer/different). */
  function readClientConfigEnvelope() {
    return verified(readJson(clientConfigPath()), readBundled());
  }

  function invalidate() {
    cached = null;
  }

  /**
   * Whether this is the generic installer (its bundled config says `generic: true`): one
   * app for every client, whose design, modules and database name come only from the
   * client config stored at activation. Reads the bundled file only (no userData).
   */
  function isGenericBuild() {
    return readBundled()?.generic === true;
  }

  return { load, invalidate, saveClientConfig, readClientConfigEnvelope, clientConfigPath, isGenericBuild };
}

let defaultSource = null;

/** The app-wide source (main process). Tests build their own with createAppConfigSource. */
function getAppConfigSource() {
  if (!defaultSource) {
    const { app } = require('electron');
    defaultSource = createAppConfigSource({
      app,
      embeddedPublicKey: require('../license/embeddedPublicKey.cjs')
    });
  }
  return defaultSource;
}

module.exports = { createAppConfigSource, getAppConfigSource, CLIENT_CONFIG_FILE, CONFIG_FORMAT };
