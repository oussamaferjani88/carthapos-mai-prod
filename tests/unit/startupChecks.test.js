/**
 * backend/security/startupChecks.js: what production refuses to start with.
 */
const { describe, it, expect } = require('@jest/globals');
const { productionConfigErrors, durationSeconds } = require('../../backend/security/startupChecks');

const GOOD = {
  NODE_ENV: 'production',
  AUTH_REQUIRED: 'true',
  JWT_SECRET: 'x'.repeat(48),
  JWT_EXPIRES_IN: '8h',
  CORS_ORIGINS: 'https://admin.carthapos.tn,https://app.carthapos.tn',
  LICENSE_PRIVATE_KEY: 'pem', LICENSE_PUBLIC_KEY: 'pem',
  ADMIN_INITIAL_USERNAME: 'owner', ADMIN_INITIAL_EMAIL: 'owner@carthapos.tn', ADMIN_INITIAL_PASSWORD: 'une phrase de passe longue 2026',
};
const errs = (over) => productionConfigErrors({ ...GOOD, ...over });

describe('production startup checks', () => {
  it('a good configuration passes', () => {
    expect(errs({})).toEqual([]);
  });
  it('development is not checked', () => {
    expect(productionConfigErrors({ NODE_ENV: 'development' })).toEqual([]);
  });
  it('AUTH_REQUIRED, JWT_SECRET (missing, public fallback, short), BI bypass', () => {
    expect(errs({ AUTH_REQUIRED: 'false' }).join()).toMatch(/AUTH_REQUIRED/);
    expect(errs({ JWT_SECRET: '' }).join()).toMatch(/JWT_SECRET must be set/);
    expect(errs({ JWT_SECRET: 'carthapos-secret-key-change-in-production-2025' }).join()).toMatch(/at least 32/);
    expect(errs({ JWT_SECRET: 'short' }).join()).toMatch(/at least 32/);
    expect(errs({ BI_DEV_AUTH_BYPASS: 'true' }).join()).toMatch(/BI_DEV_AUTH_BYPASS/);
    expect(errs({ DEV_SKIP_EMAIL_VERIFICATION: 'true' }).join()).toMatch(/DEV_SKIP_EMAIL_VERIFICATION/);
  });
  it('token lifetime at most 12 hours', () => {
    expect(errs({ JWT_EXPIRES_IN: '7d' }).join()).toMatch(/at most 12h/);
    expect(errs({ JWT_EXPIRES_IN: '13h' }).join()).toMatch(/at most 12h/);
    expect(errs({ JWT_EXPIRES_IN: '12h' })).toEqual([]);
    expect(errs({ JWT_EXPIRES_IN: 'soon' }).join()).toMatch(/not a duration/);
    expect(durationSeconds('30m')).toBe(1800);
  });
  it('CORS: exact https origins only, no wildcard, no localhost, no http', () => {
    expect(errs({ CORS_ORIGINS: '' }).join()).toMatch(/CORS_ORIGINS must list/);
    expect(errs({ CORS_ORIGINS: '*' }).join()).toMatch(/wildcard/);
    expect(errs({ CORS_ORIGINS: 'https://*.onrender.com' }).join()).toMatch(/wildcard/);
    expect(errs({ CORS_ORIGINS: 'http://admin.carthapos.tn' }).join()).toMatch(/exact https/);
    expect(errs({ CORS_ORIGINS: 'https://localhost:5173' }).join()).toMatch(/localhost/);
    expect(errs({ CORS_ORIGINS: 'https://admin.carthapos.tn/path' }).join()).toMatch(/exact https/);
  });
  it('the cookie SameSite must be strict or lax', () => {
    expect(errs({ AUTH_COOKIE_SAMESITE: 'none' }).join()).toMatch(/AUTH_COOKIE_SAMESITE/);
    expect(errs({ AUTH_COOKIE_SAMESITE: 'lax' })).toEqual([]);
  });
  it('development mail transports and public sign-up without a mail transport are refused', () => {
    expect(errs({ MAIL_TRANSPORT: 'outbox' }).join()).toMatch(/MAIL_TRANSPORT=outbox/);
    expect(errs({ MAIL_TRANSPORT: 'log' }).join()).toMatch(/MAIL_TRANSPORT=log/);
    expect(errs({ PUBLIC_SIGNUP_ENABLED: 'true' }).join()).toMatch(/PUBLIC_SIGNUP_ENABLED/);
  });
  it('a weak bootstrap password is refused', () => {
    expect(errs({ ADMIN_INITIAL_PASSWORD: 'admin123' }).join()).toMatch(/ADMIN_INITIAL_PASSWORD/);
    expect(errs({ ADMIN_INITIAL_PASSWORD: 'Password123!' }).join()).toMatch(/ADMIN_INITIAL_PASSWORD/);
    expect(errs({ ADMIN_INITIAL_PASSWORD: 'owner2026!!', ADMIN_INITIAL_USERNAME: 'owner' }).join()).toMatch(/ADMIN_INITIAL_PASSWORD/);
  });
  it('licence keys are required', () => {
    expect(errs({ LICENSE_PRIVATE_KEY: '' }).join()).toMatch(/LICENSE_PRIVATE_KEY/);
    expect(errs({ LICENSE_PUBLIC_KEY: '' }).join()).toMatch(/LICENSE_PUBLIC_KEY/);
  });
});
