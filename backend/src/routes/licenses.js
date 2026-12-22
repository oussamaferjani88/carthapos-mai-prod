'use strict';

const express = require('express');
const router = express.Router();
const licenseController = require('../controllers/licenseController');
const { validate, validateQuery } = require('../middleware/validator');
const { createLimiter, licenseActionLimiter, licenseValidateLimiter } = require('../middleware/rateLimiter');
// Access: security/routeRules.js (the route guard runs before this router).
const {
  createLicenseSchema,
  adminCreateLicenseSchema,
  updateLicenseSchema,
  updateConfigurationSchema,
  generateLicenseFileSchema,
  activateLicenseSchema,
  activateByKeySchema,
  clientConfigSchema,
  validateLicenseSchema,
  suspendRevokeSchema,
  renewLicenseSchema,
  extendLicenseSchema,
  transferLicenseSchema,
  replaceLicenseSchema,
  toggleModuleSchema,
  expiringQuerySchema,
  changeModulesSchema
} = require('../validators/licenseValidator');

// Special routes (before :id routes)
// Generic installer (activationService): activation by key, then later design refreshes.
router.post('/activate-by-key', licenseActionLimiter, validate(activateByKeySchema), licenseController.activateByKey);
router.post('/client-config', licenseValidateLimiter, validate(clientConfigSchema), licenseController.clientConfig);
router.get('/active', licenseController.getActiveLicenses);
router.get('/expiring', validateQuery(expiringQuerySchema), licenseController.getExpiringSoon);
router.get('/key/:licenseKey', licenseController.getLicenseByKey);
router.get('/client/:clientId', licenseController.getClientLicenses);

// CRUD operations
// NOTE: GET /, GET /:id and POST / are shared with the web client portal
// (frontend/). They are permission-enforced ONLY for admin sessions via
// A client sees only its own licences (req.accessScope === 'own', licenseController).
router.get('/', licenseController.getAllLicenses);
router.get('/:id', licenseController.getLicenseById);
router.get('/:id/history', licenseController.getLicenseHistory);
router.post('/', createLimiter, validate(createLicenseSchema), licenseController.createLicense);
router.post('/admin-create', createLimiter, validate(adminCreateLicenseSchema), licenseController.adminCreateLicense);
router.put('/:id', validate(updateLicenseSchema), licenseController.updateLicense);
router.put('/:id/configuration', validate(updateConfigurationSchema), licenseController.updateConfiguration);
router.patch('/:id/toggle', licenseController.toggleLicenseStatus);
router.delete('/:id', licenseController.deleteLicense);
router.post('/:id/generate-file', licenseActionLimiter, validate(generateLicenseFileSchema), licenseController.generateLicenseFile);
router.post('/:id/regenerate', licenseActionLimiter, licenseController.regenerateSignature);

// Activation / binding
// activate / validate / generate-file must stay public (Electron POS runtime).
router.post('/:id/activate', licenseActionLimiter, validate(activateLicenseSchema), licenseController.activateLicense);
router.post('/:id/deactivate', licenseActionLimiter, licenseController.deactivateLicense);
router.post('/:id/validate', licenseValidateLimiter, validate(validateLicenseSchema), licenseController.validateLicense);

// Lifecycle (admin panel)
router.post('/:id/suspend', licenseActionLimiter, validate(suspendRevokeSchema), licenseController.suspendLicense);
router.post('/:id/resume', licenseActionLimiter, licenseController.resumeLicense);
router.post('/:id/revoke', licenseActionLimiter, validate(suspendRevokeSchema), licenseController.revokeLicense);
router.post('/:id/renew', licenseActionLimiter, validate(renewLicenseSchema), licenseController.renewLicense);
router.post('/:id/extend', licenseActionLimiter, validate(extendLicenseSchema), licenseController.extendLicense);
router.post('/:id/transfer', licenseActionLimiter, validate(transferLicenseSchema), licenseController.transferLicense);
router.post('/:id/reset-binding', licenseActionLimiter, licenseController.resetBinding);
router.post('/:id/replace', licenseActionLimiter, validate(replaceLicenseSchema), licenseController.replaceLicense);

// Module management (admin panel)
// A delivered licence's modules change only through a NEW signed licence (MODULES_AUDIT item 6).
router.put('/:id/modules', licenseActionLimiter, validate(changeModulesSchema), licenseController.changeModules);
router.post('/:id/modules/:moduleId', licenseActionLimiter, licenseController.attachModule);
router.delete('/:id/modules/:moduleId', licenseActionLimiter, licenseController.detachModule);
router.patch('/:id/modules/:moduleId/toggle', licenseActionLimiter, validate(toggleModuleSchema), licenseController.toggleModule);

module.exports = router;
