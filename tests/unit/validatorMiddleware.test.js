/**
 * Unit Tests for the Joi body middleware (backend/src/middleware/validator.js).
 *
 * `validate()` used to discard Joi's result, so `stripUnknown` and defaults never
 * reached the controllers. It now hands the validated value on as `req.body`.
 */

const { describe, it, expect } = require('@jest/globals');

const { validate } = require('../../backend/src/middleware/validator');
const { createLicenseSchema, updateConfigurationSchema } = require('../../backend/src/validators/licenseValidator');

function run(schema, body) {
  const req = { body };
  const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
  const next = jest.fn();
  validate(schema)(req, res, next);
  return { req, res, next };
}

describe('validate()', () => {
  it('replaces req.body with the stripped, defaulted value', () => {
    const { req, next } = run(createLicenseSchema, {
      clientId: 'c1',
      sector: 'restaurant',
      licenseType: 'LIFETIME',
      userName: 'not in the schema',
      configuration: { businessName: 'Le Gourmet' }
    });

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.body).not.toHaveProperty('userName');
    expect(req.body.bindingType).toBe('MACHINE');
  });

  it('keeps configuration.layoutDocument untouched on licence creation (Publier)', () => {
    const layoutDocument = { schemaVersion: 1, pages: [{ pageId: 'p', instances: [], placements: { desktop: [] } }], extra: { any: 'key' } };
    const { req } = run(createLicenseSchema, {
      clientId: 'c1',
      sector: 'restaurant',
      licenseType: 'LIFETIME',
      configuration: { businessName: 'Le Gourmet', welcomeText: 'Bonjour', layoutDocument }
    });

    expect(req.body.configuration.layoutDocument).toEqual(layoutDocument);
    expect(req.body.configuration.welcomeText).toBe('Bonjour');
  });

  it('keeps layoutDocument on the admin configuration edit, strips unlisted keys', () => {
    const layoutDocument = { schemaVersion: 1, pages: [] };
    const { req, next } = run(updateConfigurationSchema, { borderRadius: 'full', layoutDocument, unknownKey: 1 });

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.body).toEqual({ borderRadius: 'full', layoutDocument });
  });

  it('answers 400 and does not call next on an invalid body', () => {
    const { res, next } = run(updateConfigurationSchema, { borderRadius: 'round' });

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
