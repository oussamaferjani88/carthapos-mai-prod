/**
 * The licence-signing public key (Ed25519, SPKI PEM) this POS trusts.
 *
 * The template ships `null`; the generator overwrites this file with the platform's
 * key (ThemeCustomizer.writeEmbeddedPublicKey, and BuildSystemManager swaps it into a
 * cached shell). It lives with the main-process code, not in app-config.json: that
 * file is shipped unpacked and editable, and a key there would let anyone sign their
 * own licence and enable any module. LicenseVerifier reads the app-config key only in
 * an unpackaged (dev) build.
 */
module.exports = null;
