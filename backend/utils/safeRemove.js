/**
 * Deleting folders without ever following a junction or a symbolic link
 * (GENERATION_SPEED.md, "Cleanup and links").
 *
 * Measured on Windows (Node 20): `fs.rmSync(dir, { recursive })` and `rmdir /s /q` remove a
 * junction found INSIDE the tree as a link (its target survives), but any delete whose
 * PATH goes through a junction (`work\node_modules\x` where `node_modules` is a junction)
 * deletes the real files behind it. So every cleanup goes through `safeRemove`:
 *   - the path is refused if any of its components is a link (nothing is deleted
 *     "through" a junction);
 *   - a link met while walking the tree is removed as a link, never followed;
 *   - with `root`, the path must be strictly inside that root;
 *   - the tree is walked with lstat, so a link that appears during the walk is still
 *     seen as a link.
 */

const fs = require('fs');
const path = require('path');

class UnsafeRemoveError extends Error {
  constructor(message, target) {
    super(message);
    this.name = 'UnsafeRemoveError';
    this.target = target;
  }
}

const sameOrInside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const lstatOrNull = (p) => {
  try {
    return fs.lstatSync(p);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
};

/** The first component of `target` (itself included) that is a junction or a symlink, or null. */
function firstLinkInPath(target) {
  const resolved = path.resolve(target);
  const { root } = path.parse(resolved);
  let current = root;
  for (const part of resolved.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = lstatOrNull(current);
    if (!stat) return null; // the rest does not exist
    if (stat.isSymbolicLink()) return current;
  }
  return null;
}

/** Removes a link itself (a junction or a directory symlink is a directory entry on Windows). */
function removeLinkOnly(link) {
  try {
    fs.unlinkSync(link);
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EISDIR') fs.rmdirSync(link);
    else if (error.code !== 'ENOENT') throw error;
  }
}

function removeTree(dir) {
  for (const entry of fs.readdirSync(dir)) {
    const child = path.join(dir, entry);
    const stat = lstatOrNull(child);
    if (!stat) continue;
    if (stat.isSymbolicLink()) removeLinkOnly(child);
    else if (stat.isDirectory()) removeTree(child);
    else {
      try {
        fs.unlinkSync(child);
      } catch (error) {
        if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
        fs.chmodSync(child, 0o666); // a read-only file (git objects, npm caches)
        fs.unlinkSync(child);
      }
    }
  }
  fs.rmdirSync(dir);
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Removes `target` (a file, a folder, or a link) without following links.
 * @param {string} target
 * @param {{ root?: string, retries?: number, retryDelayMs?: number }} [options]
 *   root: refuse unless `target` is strictly inside `root`;
 *   retries: attempts on EBUSY / ENOTEMPTY / EPERM (Windows holds files briefly).
 * @returns {boolean} true when something was removed, false when it did not exist.
 */
function safeRemove(target, { root = null, retries = 0, retryDelayMs = 300 } = {}) {
  if (typeof target !== 'string' || !target.trim()) throw new UnsafeRemoveError('safeRemove: empty path', target);
  const resolved = path.resolve(target);
  if (resolved === path.parse(resolved).root) throw new UnsafeRemoveError(`safeRemove: refusing to remove a drive root: ${resolved}`, resolved);
  if (root) {
    const rootResolved = path.resolve(root);
    if (resolved === rootResolved || !sameOrInside(resolved, rootResolved)) {
      throw new UnsafeRemoveError(`safeRemove: ${resolved} is not inside ${rootResolved}`, resolved);
    }
  }
  const self = lstatOrNull(resolved);
  if (!self) return false;
  const parentLink = firstLinkInPath(path.dirname(resolved));
  if (parentLink) {
    throw new UnsafeRemoveError(`safeRemove: refusing to delete through a link (${parentLink}): ${resolved}`, resolved);
  }
  for (let attempt = 0; ; attempt += 1) {
    try {
      if (self.isSymbolicLink()) removeLinkOnly(resolved);
      else if (self.isDirectory()) removeTree(resolved);
      else fs.unlinkSync(resolved);
      return true;
    } catch (error) {
      const transient = ['EBUSY', 'ENOTEMPTY', 'EPERM'].includes(error.code);
      if (!transient || attempt >= retries) throw error;
      sleep(retryDelayMs);
    }
  }
}

module.exports = { safeRemove, firstLinkInPath, removeLinkOnly, UnsafeRemoveError };
