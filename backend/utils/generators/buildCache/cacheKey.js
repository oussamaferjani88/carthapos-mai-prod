/**
 * The build cache key (GENERATION_SPEED.md, Part 2): one prebuilt POS per TEMPLATE
 * VERSION. Any change to what is compiled into the shared build gives a new key:
 *   - every pos-template source file (src/, public/, the vendored src/vendor/pos-ui,
 *     index.html, vite.config.js, package.json, package-lock.json, nsis-installer.nsh...),
 *     path and bytes;
 *   - the installed Electron and electron-builder versions;
 *   - the licence public key baked into the shared build (one platform key for all
 *     clients), as a fingerprint;
 *   - CACHE_FORMAT, bumped when the cache layout or the build recipe changes.
 * Excluded: build output and caches (node_modules, dist, release*, .shell-cache,
 * .build-cache, generated-pos, dot folders) and the files every client overwrites
 * (public/app-config.json, favicons, the embedded key module, which the key fingerprint
 * covers).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CACHE_FORMAT = 2;
const EXCLUDE_DIRS = new Set(['node_modules', 'dist', 'release', 'release-src', '.shell-cache', '.build-cache', 'generated-pos', 'coverage']);
const EXCLUDE_FILES = new Set(['app-config.json', 'favicon.ico', 'favicon.svg', 'embeddedPublicKey.cjs']);

/** Sorted relative paths of the files the key covers (exported for the tests and the report). */
function keyedFiles(templateDir) {
  const out = [];
  const walk = (dir, rel) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isSymbolicLink()) continue; // a link is never followed (GENERATION_SPEED.md, cleanup and links)
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!EXCLUDE_DIRS.has(entry.name)) walk(path.join(dir, entry.name), relPath);
      } else if (entry.isFile() && !EXCLUDE_FILES.has(entry.name)) {
        out.push(relPath);
      }
    }
  };
  walk(templateDir, '');
  return out;
}

function installedVersion(templateDir, pkg) {
  try {
    return JSON.parse(fs.readFileSync(path.join(templateDir, 'node_modules', pkg, 'package.json'), 'utf8')).version;
  } catch {
    return 'missing';
  }
}

const keyFingerprint = (publicKeyPem) =>
  crypto.createHash('sha256').update(String(publicKeyPem || 'none').trim()).digest('hex').slice(0, 16);

/**
 * @param {string} templateDir pos-template
 * @param {{ publicKeyPem?: string }} [options]
 * @returns {{ key: string, files: number, electron: string, electronBuilder: string, publicKey: string }}
 */
function computeCacheKey(templateDir, { publicKeyPem = null } = {}) {
  const hash = crypto.createHash('sha256');
  hash.update(`format:${CACHE_FORMAT}\0`);
  const files = keyedFiles(templateDir);
  for (const rel of files) {
    hash.update(`${rel}\0`);
    hash.update(fs.readFileSync(path.join(templateDir, ...rel.split('/'))));
    hash.update('\0');
  }
  const electron = installedVersion(templateDir, 'electron');
  const electronBuilder = installedVersion(templateDir, 'electron-builder');
  const publicKey = keyFingerprint(publicKeyPem);
  hash.update(`electron:${electron}\0electron-builder:${electronBuilder}\0key:${publicKey}\0`);
  return { key: hash.digest('hex').slice(0, 20), files: files.length, electron, electronBuilder, publicKey };
}

module.exports = { computeCacheKey, keyedFiles, keyFingerprint, CACHE_FORMAT, EXCLUDE_DIRS, EXCLUDE_FILES };
