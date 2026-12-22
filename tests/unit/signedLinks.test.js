/**
 * backend/services/signedLinks.js: 5-minute, single-resource download links.
 * Expired, tampered, other-kind, other-key and sign-in tokens are all refused.
 */
const { describe, it, expect } = require('@jest/globals');
const jwt = require('../../backend/node_modules/jsonwebtoken');

process.env.NODE_ENV = 'test';
const { signLink, verifyLink, LINK_TTL_SECONDS, LINK_KEY_FOR_TESTS } = require('../../backend/services/signedLinks');
const { generateToken } = require('../../backend/middleware/auth');
const { signDownload } = require('../../backend/services/bi-download');

describe('signed download links', () => {
  it('a fresh link names exactly its resource and lives 5 minutes', () => {
    const { token, expiresAt } = signLink('pos-installer', 'lic-a');
    expect(verifyLink('pos-installer', token)).toBe('lic-a');
    expect(LINK_TTL_SECONDS).toBe(300);
    const left = (Date.parse(expiresAt) - Date.now()) / 1000;
    expect(left).toBeGreaterThan(290);
    expect(left).toBeLessThanOrEqual(300);
  });

  it('an expired link is refused (reuse after expiry)', () => {
    const { token } = signLink('pos-installer', 'lic-a', { ttlSeconds: -1 });
    expect(verifyLink('pos-installer', token)).toBeNull();
  });

  it('a tampered link is refused (payload or signature changed)', () => {
    const { token } = signLink('pos-installer', 'lic-a');
    const [h, p, sig] = token.split('.');
    const forged = JSON.parse(Buffer.from(p, 'base64url').toString());
    forged.sub = 'lic-b';
    const swapped = `${h}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${sig}`;
    expect(verifyLink('pos-installer', swapped)).toBeNull();
    const flipped = token.slice(0, -2) + (token.endsWith('A') ? 'BB' : 'AA');
    expect(verifyLink('pos-installer', flipped)).toBeNull();
    expect(verifyLink('pos-installer', '')).toBeNull();
    expect(verifyLink('pos-installer', 'not-a-token')).toBeNull();
  });

  it('another kind, another key, a sign-in token or a BI link are refused', () => {
    const otherKind = jwt.sign({ sub: 'lic-a', kind: 'bi-upload' }, LINK_KEY_FOR_TESTS, { expiresIn: 60, audience: 'cpos-signed-link' });
    expect(verifyLink('pos-installer', otherKind)).toBeNull();
    const otherKey = jwt.sign({ sub: 'lic-a', kind: 'pos-installer' }, 'another-key', { expiresIn: 60, audience: 'cpos-signed-link' });
    expect(verifyLink('pos-installer', otherKey)).toBeNull();
    const signIn = generateToken({ id: 'lic-a', username: 'x', email: 'x@example.test', role: 'SUPER_ADMIN' });
    expect(verifyLink('pos-installer', signIn)).toBeNull();
    expect(verifyLink('pos-installer', signDownload('lic-a').token)).toBeNull();
  });

  it('unknown kinds cannot be signed', () => {
    expect(() => signLink('anything', 'x')).toThrow(/unknown signed-link kind/);
  });
});
