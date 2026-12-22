'use strict';

/**
 * Ed25519 verification of a signed envelope `{ format, payload, signature }`, shared by the
 * licence file (format 'carthapos-license') and the client config delivered at activation
 * (format 'carthapos-config'). The signature covers the canonical form of `payload`, the
 * same serialisation as the backend signer (backend/src/services/license/crypto.js).
 */

const crypto = require('crypto');

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'string') return JSON.stringify(value);
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
}

/** A PEM public key, from PEM or from the base64 of a PEM (app-config's dev key). */
function toPem(publicKey) {
  if (!publicKey || typeof publicKey !== 'string') return null;
  return publicKey.includes('BEGIN') ? publicKey : Buffer.from(publicKey, 'base64').toString('utf8');
}

/**
 * @param {{payload: Object, signature: string}} envelope
 * @param {string} publicKey PEM (or base64 of a PEM)
 * @param {string} [format] when given, the envelope's `format` must equal it
 * @returns {boolean}
 */
function verifyEnvelope(envelope, publicKey, format) {
  const pem = toPem(publicKey);
  if (!pem || !envelope || typeof envelope !== 'object') return false;
  if (format && envelope.format !== format) return false;
  if (!envelope.payload || typeof envelope.signature !== 'string') return false;
  try {
    return crypto.verify(
      null,
      Buffer.from(canonicalStringify(envelope.payload), 'utf8'),
      crypto.createPublicKey({ key: pem, format: 'pem', type: 'spki' }),
      Buffer.from(envelope.signature, 'base64')
    );
  } catch {
    return false;
  }
}

module.exports = { canonicalStringify, verifyEnvelope, toPem };
