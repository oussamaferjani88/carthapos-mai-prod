/**
 * How a client gets their POS (SHIP_PLAN.md §14).
 *
 * 'activation' (default): every client downloads the same generic installer; the design
 *   and the licence arrive at first launch with the activation key. "Generate" only saves
 *   and marks the licence ready: nothing is built per client.
 * 'per-client' (POS_DELIVERY=per-client, and always for USB / HYBRID licences, whose
 *   licence travels on the USB key): the older path, one installer built per client.
 *
 * The generic installer comes from GENERIC_INSTALLER_URL when set (production: built once
 * on Windows and published), else from the local build cache (LOCAL_BUILD=true), built in
 * the background the first time it is needed. Either way it is downloaded as
 * `carthapos-<business>.exe` (routes/pos.js), and the installer takes the shop's name, its
 * folder and its shortcut from that file name.
 */

const { createLogger } = require('../utils/common/logger');

const logger = createLogger('POS delivery');

/** buildProjectName marking a licence whose POS is the generic installer. */
const GENERIC_MARKER = 'generic-installer';

function deliveryMode(licence) {
  if (process.env.POS_DELIVERY === 'per-client') return 'per-client';
  const binding = String((licence && licence.bindingType) || 'MACHINE').toUpperCase();
  return binding === 'MACHINE' ? 'activation' : 'per-client';
}

function isGenericDelivery(licence) {
  return Boolean(licence && licence.buildProjectName === GENERIC_MARKER);
}

/** An absolute https URL of the published installer, or null. */
function externalInstallerUrl() {
  const url = (process.env.GENERIC_INSTALLER_URL || '').trim();
  return /^https:\/\//i.test(url) ? url : null;
}

let building = null;

/**
 * Build the local generic installer once, in the background (LOCAL_BUILD only, and only
 * when no published URL is configured). Never throws; concurrent calls share one build.
 * @returns {Promise<object|null>}
 */
function prepareLocalInstaller() {
  if (externalInstallerUrl() || process.env.LOCAL_BUILD !== 'true') return Promise.resolve(null);
  if (building) return building;
  const { ensureGenericInstaller } = require('../utils/generators/buildCache/genericInstaller');
  const perfLogger = require('../utils/generators/PerfLogger');
  const { getPublicKey } = require('../src/services/license/keys');
  building = ensureGenericInstaller({
    publicKeyPem: getPublicKey(),
    run: (name, cmd, opts) => perfLogger.measureCommand(name, cmd, opts),
    log: (m) => logger.info(m),
  }).catch((error) => {
    logger.error(`generic installer build failed: ${error.message}`);
    return null;
  }).finally(() => {
    building = null;
  });
  return building;
}

/**
 * The local generic installer of the CURRENT template, if already built, else null (does
 * not build). An installer built from an older template is never served: "Generate"
 * marks the POS ready at once and builds in the background, and serving the newest
 * finished build meant handing out the previous version (without the latest fixes) while
 * the current one was still building. Null → the caller answers "being prepared" and
 * starts the build.
 */
function localInstaller() {
  const { findGenericInstaller } = require('../utils/generators/buildCache/genericInstaller');
  const { computeCacheKey } = require('../utils/generators/buildCache/cacheKey');
  const buildCache = require('../utils/generators/buildCache');
  const { getPublicKey } = require('../src/services/license/keys');
  let key;
  try {
    ({ key } = computeCacheKey(buildCache.TEMPLATE_PATH, { publicKeyPem: getPublicKey() }));
  } catch (error) {
    // No licence key configured (or the template unreadable): no build can be current.
    logger.error(`generic installer: cannot tell the current template version: ${error.message}`);
    return null;
  }
  return findGenericInstaller(undefined, { key });
}

module.exports = { deliveryMode, isGenericDelivery, externalInstallerUrl, prepareLocalInstaller, localInstaller, GENERIC_MARKER };
