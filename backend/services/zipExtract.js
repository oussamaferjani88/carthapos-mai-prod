/**
 * Safe, asynchronous extraction of a POS BI export ZIP (replaces the synchronous `unzip` /
 * adm-zip extraction, which blocked the event loop and trusted the sizes the ZIP declares).
 *
 * Limits are enforced WHILE extracting, on the bytes actually inflated, not only on the
 * central directory's declared sizes (which an attacker writes):
 *   - at most `maxEntries` entries;
 *   - no absolute path, drive letter, `..` segment, backslash trick or link: every entry is
 *     written strictly inside the destination folder (checked again after joining);
 *   - the total inflated bytes may not exceed `maxBytes`: the running count is checked on
 *     every chunk and the extraction stops at the first byte over the limit (zip bomb, or a
 *     declared size that lies);
 *   - entries are streamed to disk (zlib inflate runs in the thread pool), never held whole.
 * On any error the partially written files are left to the caller's cleanup (the folder is
 * the caller's temp folder).
 */
const fs = require('fs');
const path = require('path');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');

class ZipLimitError extends Error {
  constructor(message) { super(message); this.name = 'ZipLimitError'; this.permanent = true; }
}

function safeEntryPath(destDir, entryPath) {
  const name = String(entryPath).replace(/\\/g, '/');
  if (!name || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').some((s) => s === '..') || name.includes('\0')) {
    throw new ZipLimitError(`ZIP entry "${entryPath}" has an unsafe path.`);
  }
  const full = path.resolve(destDir, name);
  const root = path.resolve(destDir) + path.sep;
  if (!full.startsWith(root)) throw new ZipLimitError(`ZIP entry "${entryPath}" leaves the extraction folder.`);
  return full;
}

/**
 * @param {string} zipPath
 * @param {string} destDir  an existing, empty folder owned by the caller
 * @param {{ maxBytes: number, maxEntries: number }} limits
 * @returns {Promise<{ entries: number, bytes: number }>}
 */
async function extractZipBounded(zipPath, destDir, { maxBytes, maxEntries }) {
  const unzipper = require('unzipper');
  // A source that tracks every read stream it hands out: unzipper.Open.file leaves a stream
  // over the whole file open (never read to the end), which keeps the file locked on Windows.
  const opened = new Set();
  const source = {
    stream(start, length) {
      const end = length ? start + length : undefined;
      const s = fs.createReadStream(zipPath, { start, end });
      opened.add(s);
      s.once('close', () => opened.delete(s));
      return s;
    },
    size: () => fs.promises.stat(zipPath).then((st) => st.size),
  };
  try {
    return await extractFrom(unzipper, source, destDir, { maxBytes, maxEntries });
  } finally {
    await Promise.all([...opened].map((s) => new Promise((resolve) => {
      if (s.closed) return resolve();
      s.once('close', resolve);
      s.destroy();
      return undefined;
    })));
  }
}

async function extractFrom(unzipper, source, destDir, { maxBytes, maxEntries }) {
  let directory;
  try {
    directory = await unzipper.Open.custom(source);
  } catch (e) {
    throw new ZipLimitError(`Cannot read ZIP: ${e.message}`);
  }
  const files = directory.files || [];
  if (files.length > maxEntries) throw new ZipLimitError(`ZIP has ${files.length} entries (limit ${maxEntries}).`);
  // Paths and declared sizes first (cheap); the real sizes are counted while inflating.
  let declared = 0;
  for (const f of files) {
    safeEntryPath(destDir, f.path);
    if (f.type === 'SymbolicLink') throw new ZipLimitError(`ZIP entry "${f.path}" is a link.`);
    declared += Number(f.uncompressedSize) || 0;
    if (declared > maxBytes) throw new ZipLimitError(`ZIP declares more than ${maxBytes} bytes (limit BI_MAX_UNZIPPED_BYTES).`);
  }
  let written = 0;
  for (const f of files) {
    const target = safeEntryPath(destDir, f.path);
    if (f.type === 'Directory' || f.path.endsWith('/')) {
      fs.mkdirSync(target, { recursive: true });
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const counter = new Transform({
      transform(chunk, _enc, cb) {
        written += chunk.length;
        if (written > maxBytes) return cb(new ZipLimitError(`ZIP expands to more than ${maxBytes} bytes (limit BI_MAX_UNZIPPED_BYTES); stopped while extracting "${f.path}".`));
        return cb(null, chunk);
      },
    });
    const out = fs.createWriteStream(target, { flags: 'wx' });
    try {
      await pipeline(f.stream(), counter, out);
    } finally {
      if (!out.closed) await new Promise((resolve) => { out.once('close', resolve); out.destroy(); });
    }
  }
  return { entries: files.length, bytes: written };
}

module.exports = { extractZipBounded, ZipLimitError, safeEntryPath };
