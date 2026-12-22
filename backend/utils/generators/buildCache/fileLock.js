/**
 * A lock that works across processes (GENERATION_SPEED.md, Part 2): two requests, in one
 * backend or in two, that need the same not-yet-built template version wait for ONE build.
 *
 * The lock is a directory created with mkdir (atomic on every file system: exactly one
 * caller succeeds); its owner.json names the owner's pid, host and start time. A waiter
 * polls; a lock whose owner process is gone (same host) or that is older than `staleMs`
 * is broken. Release removes only a lock this caller owns.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // exists, owned by someone else
  }
}

function readOwner(lockDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(lockDir, 'owner.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * A lock without its owner file: its creator writes owner.json right after mkdir, so after
 * a short grace it is a leftover (on Windows a holder's rmdir can fail while another
 * process stats the folder, leaving it empty: waiters then waited forever).
 */
const OWNERLESS_GRACE_MS = 5000;

function isStale(lockDir, staleMs) {
  const owner = readOwner(lockDir);
  if (!owner) {
    try { return Date.now() - fs.statSync(lockDir).mtimeMs > Math.min(staleMs, OWNERLESS_GRACE_MS); } catch { return false; }
  }
  if (owner.host === os.hostname() && !processAlive(owner.pid)) return true;
  return Date.now() - owner.since > staleMs;
}

function breakLock(lockDir) {
  try { fs.rmSync(path.join(lockDir, 'owner.json'), { force: true }); } catch { /* gone */ }
  // Windows refuses an rmdir while another process has the folder open: retry briefly.
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.rmdirSync(lockDir);
      return;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTEMPTY') return; // gone, or retaken by someone else
      Atomics.wait(pause, 0, 0, 25);
    }
  }
}

/**
 * Takes the lock at `lockDir`, waiting while another holder has it.
 * @returns {Promise<{ release: () => void, waitedMs: number }>}
 */
async function acquire(lockDir, { timeoutMs = 30 * 60 * 1000, staleMs = 45 * 60 * 1000, pollMs = 250, onWait = null } = {}) {
  fs.mkdirSync(path.dirname(lockDir), { recursive: true });
  const started = Date.now();
  const token = `${process.pid}-${Math.random().toString(36).slice(2)}`;
  let announced = false;
  for (;;) {
    try {
      fs.mkdirSync(lockDir);
      fs.writeFileSync(path.join(lockDir, 'owner.json'), JSON.stringify({ pid: process.pid, host: os.hostname(), since: Date.now(), token }));
      return {
        waitedMs: Date.now() - started,
        release() {
          const owner = readOwner(lockDir);
          if (owner && owner.token === token) breakLock(lockDir);
        },
      };
    } catch (error) {
      // EPERM: the folder is being deleted by its previous holder ("delete pending" on Windows).
      if (error.code !== 'EEXIST' && error.code !== 'EPERM') throw error;
      if (isStale(lockDir, staleMs)) {
        breakLock(lockDir);
        continue;
      }
      if (!announced && onWait) { announced = true; onWait(readOwner(lockDir)); }
      if (Date.now() - started > timeoutMs) throw new Error(`Timed out after ${timeoutMs} ms waiting for the lock ${lockDir}`);
      await sleep(pollMs);
    }
  }
}

/** Runs `fn` under the lock. */
async function withLock(lockDir, fn, options) {
  const lock = await acquire(lockDir, options);
  try {
    return await fn(lock);
  } finally {
    lock.release();
  }
}

module.exports = { acquire, withLock, isStale, processAlive };
