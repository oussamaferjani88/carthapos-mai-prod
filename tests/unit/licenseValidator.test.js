/**
 * Unit Tests for the licence Joi schemas (backend/src/validators/licenseValidator.js).
 *
 * `updateConfigurationSchema` guards the admin edit route
 * `PUT /api/licenses/:id/configuration`; it must accept every border radius the
 * portal emits (frontend/src/features/pos-builder/contract/legacyMapping.ts).
 */

const { describe, it, expect } = require('@jest/globals');

const { updateConfigurationSchema } = require('../../backend/src/validators/licenseValidator');

describe('updateConfigurationSchema borderRadius', () => {
  it.each(['none', 'small', 'medium', 'large', 'xl', 'full'])('accepts %s', (borderRadius) => {
    expect(updateConfigurationSchema.validate({ borderRadius }).error).toBeUndefined();
  });

  it('rejects an unknown radius', () => {
    expect(updateConfigurationSchema.validate({ borderRadius: 'round' }).error).toBeDefined();
  });
});
