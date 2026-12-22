/**
 * Containment check for every file the API serves, writes or deletes on behalf of a caller.
 *
 * Rule: a caller never names a filesystem path. Routes look a record up in the database
 * (a licence, an upload) and get a path from it; that path is then resolved here against a
 * fixed, server-defined base directory. Only a path whose REAL location (after resolving
 * symlinks and junctions, on both sides) is strictly inside the base is returned. Anything
 * else (`..`, an absolute path elsewhere, another drive, a UNC path, a link that points
 * outside, the base itself) gives null, and the route answers 404.
 */
const fs = require('fs');
const path = require('path');

const realpath = (p) => (fs.realpathSync.native || fs.realpathSync)(p);

/** Case-insensitive on Windows, exact elsewhere. */
function samePrefix(child, parent) {
  const a = process.platform === 'win32' ? child.toLowerCase() : child;
  const b = process.platform === 'win32' ? parent.toLowerCase() : parent;
  const withSep = b.endsWith(path.sep) ? b : b + path.sep;
  return a.startsWith(withSep);
}

/** True for strings that can never be a safe relative path: UNC, device, NUL. */
function looksDangerous(candidate) {
  const s = String(candidate);
  return s.includes('\0') || /^\\\\|^\/\/|^\\\\\?\\|^\\\\\.\\/.test(s);
}

/**
 * Resolve `candidate` (absolute, or relative to `base`) and return its real path when it
 * exists and lies strictly inside `base`; otherwise null.
 * @param {string} base  server-defined directory (must exist)
 * @param {string} candidate  a path taken from the database
 * @param {{ mustExist?: boolean }} [opts]  mustExist defaults to true
 * @returns {string|null}
 */
function resolveInside(base, candidate, { mustExist = true } = {}) {
  if (!base || candidate == null || candidate === '') return null;
  if (looksDangerous(candidate)) return null;
  let realBase;
  try {
    realBase = realpath(path.resolve(base));
  } catch {
    return null;
  }
  const lexicalBase = path.resolve(base);
  const abs = path.resolve(lexicalBase, String(candidate));
  // Lexical check first (catches ../ and other drives before touching the disk). The base
  // may be spelled two ways on Windows (8.3 short name vs long name); the real-path check
  // below is the one that decides.
  if (!samePrefix(abs, lexicalBase) && !samePrefix(abs, realBase)) return null;
  if (!fs.existsSync(abs)) {
    if (mustExist) return null;
    // A path that does not exist yet: check its nearest existing parent instead.
    let parent = path.dirname(abs);
    while (!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
    let realParent;
    try { realParent = realpath(parent); } catch { return null; }
    if (realParent !== realBase && !samePrefix(realParent, realBase)) return null;
    return path.join(realParent, path.relative(parent, abs));
  }
  let real;
  try {
    real = realpath(abs);
  } catch {
    return null;
  }
  // The real path (links followed) must still be inside the real base.
  return samePrefix(real, realBase) ? real : null;
}

/** The fixed base of generated POS projects (ProjectBuilder writes there). */
function posBaseDir() {
  return path.resolve(process.env.GENERATED_POS_PATH || path.join(process.cwd(), 'generated-pos'));
}

/** The base's real path (links and 8.3 names resolved): the `root` to give safeRemove. */
function realBase(base) {
  try { return realpath(path.resolve(base)); } catch { return path.resolve(base); }
}

module.exports = { resolveInside, posBaseDir, looksDangerous, realBase };
