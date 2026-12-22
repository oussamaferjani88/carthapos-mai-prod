/**
 * The licence key pair must match: the backend signs with the private key and every POS
 * checks with the public key. A public key from another pair made every activation fail
 * in the POS ("La réponse du serveur est invalide") while the backend looked healthy.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { licenceKeyPairError } = require('../../backend/security/startupChecks');

const pair = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }),
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
};

describe('licence key pair check at boot', () => {
  it('accepts the two halves of one pair (inline or from a file)', () => {
    const a = pair();
    expect(licenceKeyPairError({ LICENSE_PRIVATE_KEY: a.privatePem, LICENSE_PUBLIC_KEY: a.publicPem })).toBeNull();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keypair-'));
    const file = path.join(dir, 'private.pem');
    fs.writeFileSync(file, a.privatePem);
    try {
      expect(licenceKeyPairError({ LICENSE_PRIVATE_KEY_FILE: file, LICENSE_PUBLIC_KEY: a.publicPem })).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a public key from another pair', () => {
    const a = pair();
    const b = pair();
    expect(licenceKeyPairError({ LICENSE_PRIVATE_KEY: a.privatePem, LICENSE_PUBLIC_KEY: b.publicPem })).toMatch(/not the public half/);
  });

  it('refuses unreadable keys; leaves a missing key to the production checks', () => {
    expect(licenceKeyPairError({ LICENSE_PRIVATE_KEY: 'garbage', LICENSE_PUBLIC_KEY: pair().publicPem })).toMatch(/cannot be read/);
    expect(licenceKeyPairError({ LICENSE_PUBLIC_KEY: pair().publicPem })).toBeNull();
  });
});
