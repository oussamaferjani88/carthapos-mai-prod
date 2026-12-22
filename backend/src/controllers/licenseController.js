'use strict';

const licenseService = require('../services/licenseService');
const activationService = require('../services/activationService');
const ApiResponse = require('../utils/apiResponse');
const { asyncHandler } = require('../middleware/errorHandler');
const { NotFoundError, ForbiddenError } = require('../utils/errors');
// The real actor of every licence change: "username [ROLE] userId", never a body field.
const { actorLabel } = require('../../services/auditLog');

// Access rules: security/routeRules.js. Where a CLIENT is allowed, the guard sets
// req.accessScope = 'own' and these handlers restrict to req.user.clientId (another
// client's licence answers 404, like one that does not exist).
const isOwnScope = (req) => req.accessScope === 'own';
function assertOwn(req, licence) {
  if (isOwnScope(req) && (!licence || licence.clientId !== req.user.clientId)) {
    throw new NotFoundError('License not found');
  }
}

class LicenseController {
  // ── Lookups ────────────────────────────────────────────────

  // GET /api/v1/licenses
  getAllLicenses = asyncHandler(async (req, res) => {
    // A client: its own licences only, whatever ?userId= says. Staff: all, or one client.
    const options = isOwnScope(req)
      ? { clientId: req.user.clientId }
      : (req.query.clientId ? { clientId: String(req.query.clientId) } : undefined);

    const licenses = await licenseService.getAllLicenses(options);
    return ApiResponse.success(res, licenses, 'Licenses retrieved successfully');
  });

  // GET /api/v1/licenses/:id
  getLicenseById = asyncHandler(async (req, res) => {
    const license = await licenseService.getLicenseById(req.params.id);
    assertOwn(req, license);
    return ApiResponse.success(res, license, 'License retrieved successfully');
  });

  // GET /api/v1/licenses/key/:licenseKey
  getLicenseByKey = asyncHandler(async (req, res) => {
    const license = await licenseService.getLicenseByKey(req.params.licenseKey);
    return ApiResponse.success(res, license, 'License retrieved successfully');
  });

  // GET /api/v1/licenses/client/:clientId
  getClientLicenses = asyncHandler(async (req, res) => {
    if (isOwnScope(req) && req.params.clientId !== req.user.clientId) throw new NotFoundError('Client not found');
    const licenses = await licenseService.getClientLicenses(req.params.clientId);
    return ApiResponse.success(res, licenses, 'Client licenses retrieved successfully');
  });

  // GET /api/v1/licenses/:id/history
  getLicenseHistory = asyncHandler(async (req, res) => {
    const history = await licenseService.getLicenseHistory(req.params.id);
    return ApiResponse.success(res, history, 'License history retrieved successfully');
  });

  // ── Creation / updates ─────────────────────────────────────

  // POST /api/v1/licenses
  createLicense = asyncHandler(async (req, res) => {
    const createdBy = actorLabel(req.user);
    // A client creates licences for its own client only (body clientId/userId ignored).
    const body = isOwnScope(req) ? { ...req.body, clientId: req.user.clientId } : req.body;
    const license = await licenseService.createLicense({ ...body, createdBy });
    return ApiResponse.created(res, license, 'License created successfully');
  });

  // POST /api/v1/licenses/admin-create
  adminCreateLicense = asyncHandler(async (req, res) => {
    const createdBy = actorLabel(req.user);
    const license = await licenseService.createLicense({ ...req.body, createdBy });
    return ApiResponse.created(res, license, 'License created successfully');
  });

  // PUT /api/v1/licenses/:id
  updateLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.updateLicense(req.params.id, req.body);
    return ApiResponse.success(res, license, 'License updated successfully');
  });

  // PUT /api/v1/licenses/:id/configuration
  updateConfiguration = asyncHandler(async (req, res) => {
    const config = await licenseService.updateConfiguration(req.params.id, req.body);
    return ApiResponse.success(res, config, 'License configuration updated successfully');
  });

  // PATCH /api/v1/licenses/:id/toggle
  toggleLicenseStatus = asyncHandler(async (req, res) => {
    const license = await licenseService.toggleLicenseStatus(req.params.id);
    return ApiResponse.success(res, license, 'License status toggled successfully');
  });

  // DELETE /api/v1/licenses/:id
  deleteLicense = asyncHandler(async (req, res) => {
    await licenseService.deleteLicense(req.params.id);
    return ApiResponse.success(res, null, 'License deleted successfully');
  });

  // GET /api/v1/licenses/active
  getActiveLicenses = asyncHandler(async (req, res) => {
    const licenses = await licenseService.getActiveLicenses();
    return ApiResponse.success(res, licenses, 'Active licenses retrieved successfully');
  });

  // GET /api/v1/licenses/expiring?days=30
  getExpiringSoon = asyncHandler(async (req, res) => {
    const days = parseInt(req.query.days) || 30;
    const licenses = await licenseService.getExpiringSoon(days);
    return ApiResponse.success(res, licenses, 'Expiring licenses retrieved successfully');
  });

  // POST /api/v1/licenses/:id/generate-file
  generateLicenseFile = asyncHandler(async (req, res) => {
    // Public route (the installed POS calls it after online activation, with no session).
    // Only staff with licenses.update may bind a NEW identity here. Anyone else (the POS,
    // the owning client, a stranger) gets the file re-signed for the identity already
    // bound by activation: a different fingerprint or USB id is refused.
    const { resolveSession } = require('../../middleware/session');
    const { hasPermission } = require('../../utils/access');
    const s = await resolveSession(req);
    const staffMayBind = s.user && await hasPermission(s.user, 'licenses.update');
    const body = req.body || {};
    if (!staffMayBind) {
      const current = await licenseService.getLicenseById(req.params.id);
      const askedMachine = body.machineFingerprint || body.machineId || null;
      const askedUsb = body.usbDeviceId || null;
      const machineOk = !askedMachine || askedMachine === current.machineFingerprint;
      const usbOk = !askedUsb || askedUsb === current.usbDeviceId;
      if (!machineOk || !usbOk) throw new ForbiddenError('This licence is bound to another device; activate it first.');
    }
    const fileData = await licenseService.generateLicenseFile(req.params.id, staffMayBind ? body : {});
    return ApiResponse.success(res, fileData, 'License file generated successfully');
  });

  // POST /api/v1/licenses/:id/regenerate
  regenerateSignature = asyncHandler(async (req, res) => {
    const fileData = await licenseService.regenerateSignature(req.params.id, actorLabel(req.user));
    return ApiResponse.success(res, fileData, 'License re-signed successfully');
  });

  // ── Activation / binding ───────────────────────────────────

  // POST /api/v1/licenses/:id/activate
  activateLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.activateLicense(req.params.id, {
      machineFingerprint: req.body.machineFingerprint,
      usbDeviceId: req.body.usbDeviceId,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License activated successfully');
  });

  // POST /api/licenses/activate-by-key (public: the generic POS on first launch)
  // Body: { licenseKey, machineFingerprint, usbDeviceId? }. Returns the signed licence file
  // and the client's signed config (activationService).
  activateByKey = asyncHandler(async (req, res) => {
    const data = await activationService.activateByKey({
      licenseKey: req.body.licenseKey,
      machineFingerprint: req.body.machineFingerprint,
      usbDeviceId: req.body.usbDeviceId || null
    });
    return ApiResponse.success(res, data, 'License activated successfully');
  });

  // POST /api/licenses/client-config (public: an activated POS fetching its latest design)
  // Body: { licenseKey, machineFingerprint }. Only the bound machine is answered.
  clientConfig = asyncHandler(async (req, res) => {
    const data = await activationService.refreshConfig({
      licenseKey: req.body.licenseKey,
      machineFingerprint: req.body.machineFingerprint
    });
    return ApiResponse.success(res, data, 'Client configuration');
  });

  // POST /api/v1/licenses/:id/deactivate
  deactivateLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.deactivateLicense(req.params.id, {
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License deactivated successfully');
  });

  // POST /api/v1/licenses/:id/validate
  validateLicense = asyncHandler(async (req, res) => {
    const result = await licenseService.validateLicense(req.params.id, {
      machineFingerprint: req.body.machineFingerprint,
      usbDeviceId: req.body.usbDeviceId
    });
    return ApiResponse.success(res, result, 'License validation completed');
  });

  // ── Lifecycle ──────────────────────────────────────────────

  // POST /api/v1/licenses/:id/suspend
  suspendLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.suspendLicense(req.params.id, {
      reason: req.body.reason,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License suspended successfully');
  });

  // POST /api/v1/licenses/:id/resume
  resumeLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.resumeLicense(req.params.id, {
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License resumed successfully');
  });

  // POST /api/v1/licenses/:id/revoke
  revokeLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.revokeLicense(req.params.id, {
      reason: req.body.reason,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License revoked successfully');
  });

  // POST /api/v1/licenses/:id/renew
  renewLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.renewLicense(req.params.id, {
      expirationDate: req.body.expirationDate,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License renewed successfully');
  });

  // POST /api/v1/licenses/:id/extend
  extendLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.extendLicense(req.params.id, {
      days: parseInt(req.body.days) || req.body.days,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License extended successfully');
  });

  // POST /api/v1/licenses/:id/transfer
  transferLicense = asyncHandler(async (req, res) => {
    const license = await licenseService.transferLicense(req.params.id, {
      machineFingerprint: req.body.machineFingerprint,
      usbDeviceId: req.body.usbDeviceId,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License transferred successfully');
  });

  // POST /api/v1/licenses/:id/reset-binding
  resetBinding = asyncHandler(async (req, res) => {
    const license = await licenseService.resetBinding(req.params.id, {
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, license, 'License binding reset successfully');
  });

  // POST /api/v1/licenses/:id/replace
  replaceLicense = asyncHandler(async (req, res) => {
    const result = await licenseService.replaceLicense(req.params.id, {
      ...req.body,
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, result, 'License replaced successfully');
  });

  // ── Modules ────────────────────────────────────────────────

  // POST /api/v1/licenses/:id/modules/:moduleId
  attachModule = asyncHandler(async (req, res) => {
    const license = await licenseService.attachModule(req.params.id, req.params.moduleId);
    return ApiResponse.success(res, license, 'Module attached successfully');
  });

  // DELETE /api/v1/licenses/:id/modules/:moduleId
  detachModule = asyncHandler(async (req, res) => {
    const license = await licenseService.detachModule(req.params.id, req.params.moduleId);
    return ApiResponse.success(res, license, 'Module detached successfully');
  });

  // PUT /api/v1/licenses/:id/modules — a new module set, a NEW signed licence file
  changeModules = asyncHandler(async (req, res) => {
    const result = await licenseService.changeModules(req.params.id, req.body.modules, {
      performedBy: actorLabel(req.user)
    });
    return ApiResponse.success(res, result, 'Modules updated; a new signed licence was issued');
  });

  // PATCH /api/v1/licenses/:id/modules/:moduleId/toggle
  toggleModule = asyncHandler(async (req, res) => {
    const { isEnabled } = req.body;
    const license = await licenseService.toggleModule(req.params.id, req.params.moduleId, isEnabled);
    return ApiResponse.success(res, license, 'Module toggled successfully');
  });
}

module.exports = new LicenseController();
