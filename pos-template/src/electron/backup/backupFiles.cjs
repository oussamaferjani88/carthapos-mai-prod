/**
 * A backup is ONE file holding the whole shop: the till's SQLite database (the pictures are
 * in it) plus a `backup_info` row saying which shop and when. This file knows how to write
 * one, check one, and put one in the place of the till's database.
 *
 * - Written with `VACUUM INTO` on a connection of its own: copying the .db file misses the
 *   latest sales (they are still in the -wal file), and the till keeps selling meanwhile.
 * - Checked by SQLite itself before it counts as a backup, and compared byte for byte once
 *   on the USB stick.
 * - Put in place at the next start, before the database opens (`applyPending`): the file
 *   waits as `<db>.restore`, so a power cut at any moment leaves the old data or the new,
 *   never half of each.
 */
const { tr } = require('../i18n/index.cjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');

const EXTENSION = '.carthapos';
const NEEDED_TABLES = ['products', 'sales', 'sale_items', 'users', 'settings'];
const PENDING = '.restore';
const ASIDE = '.avant-restauration';

/** Something the owner can do something about: the message is shown as is. */
class BackupError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** What went wrong with the disk, in the owner's words. */
function explain(error) {
  if (error instanceof BackupError) return error;
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`;
  if (/ENOSPC|SQLITE_FULL/.test(text)) return new BackupError('full', tr('Il n\'y a plus assez de place. Libérez de l\'espace ou choisissez un autre endroit.'));
  if (/EACCES|EPERM|EROFS|SQLITE_READONLY/.test(text)) return new BackupError('denied', tr('Impossible d\'écrire à cet endroit. Choisissez un autre dossier.'));
  if (/ENOENT|ENODEV|ENXIO|EIO|UNKNOWN|SQLITE_CANTOPEN/.test(text)) return new BackupError('missing', tr('Cet endroit n\'est plus accessible. La clé USB est-elle branchée ?'));
  if (isDamage(error)) return new BackupError('damaged', tr('Les données sont abîmées et ne peuvent pas être copiées.'));
  return new BackupError('failed', tr('La sauvegarde a échoué : {v}', { v: error?.message ?? tr('erreur inconnue') }));
}

const isDamage = (error) => /SQLITE_(CORRUPT|NOTADB)|malformed|not a database/i.test(`${error?.code ?? ''} ${error?.message ?? ''}`);

/** A connection of its own, closed whatever happens. */
async function withDatabase(file, mode, work) {
  const db = await new Promise((resolve, reject) => {
    const opened = new sqlite3.Database(file, mode, (error) => (error ? reject(error) : resolve(opened)));
  });
  db.configure('busyTimeout', 15000);
  const call = (method) => (sql, params = []) => new Promise((resolve, reject) => {
    db[method](sql, params, (error, result) => (error ? reject(error) : resolve(result)));
  });
  try {
    return await work({ run: call('run'), get: call('get'), all: call('all') });
  } finally {
    await new Promise((resolve) => db.close(() => resolve()));
  }
}

const remove = (file) => fs.rmSync(file, { force: true });
const checkWhole = async ({ get }) => {
  const row = await get('PRAGMA integrity_check(1)');
  if (Object.values(row ?? {})[0] !== 'ok') throw new BackupError('damaged', tr('Ce fichier est abîmé. Essayez une autre sauvegarde.'));
};

/** Writes a checked backup of `dbPath` at `target` (a local file that takes its name only once good). */
async function writeBackup(dbPath, target, { shop, at = new Date() }) {
  const draft = `${target}.partiel`;
  remove(draft);
  try {
    await withDatabase(dbPath, sqlite3.OPEN_READWRITE, ({ run }) => run('VACUUM INTO ?', [draft]));
    await withDatabase(draft, sqlite3.OPEN_READWRITE, async (copy) => {
      await copy.get('PRAGMA journal_mode = DELETE');
      await copy.run('DROP TABLE IF EXISTS backup_info');
      await copy.run('CREATE TABLE backup_info (shop TEXT, created_at TEXT)');
      await copy.run('INSERT INTO backup_info (shop, created_at) VALUES (?, ?)', [shop, at.toISOString()]);
      // Nobody stays signed in through a restore.
      await copy.run('DELETE FROM session_tokens').catch(() => {});
      await checkWhole(copy);
    });
    // The list shows the file's date: the time of its content, even if the PC slept meanwhile.
    fs.utimesSync(draft, at, at);
    fs.renameSync(draft, target);
    return target;
  } catch (error) {
    remove(draft);
    throw explain(error);
  }
}

const digest = (file) => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  fs.createReadStream(file).on('error', reject).on('data', (part) => hash.update(part)).on('end', () => resolve(hash.digest('hex')));
});

/** Copies a backup to a USB stick or a folder: on the disk for good, read back and compared. */
async function deliver(file, target) {
  const draft = `${target}.partiel`;
  try {
    await fs.promises.copyFile(file, draft);
    const handle = await fs.promises.open(draft, 'r+');
    try { await handle.sync(); } finally { await handle.close(); }
    if (await digest(file) !== await digest(draft)) throw new BackupError('unreliable', tr('La copie ne correspond pas à l\'original : cette clé ou ce disque n\'est pas fiable. Utilisez-en un autre.'));
    await fs.promises.rename(draft, target);
    return target;
  } catch (error) {
    try { remove(draft); } catch { /* the stick is gone */ }
    throw explain(error);
  }
}

/** What a file holds, for the owner to recognise it; refused when it is not a whole backup. */
async function inspect(file) {
  const head = Buffer.alloc(16);
  try {
    const handle = fs.openSync(file, 'r');
    try { fs.readSync(handle, head, 0, 16, 0); } finally { fs.closeSync(handle); }
  } catch (error) { throw explain(error); }
  if (head.toString('latin1') !== 'SQLite format 3\0') throw new BackupError('not-a-backup', tr('Ce fichier n\'est pas une sauvegarde de la caisse.'));
  try {
    return await withDatabase(file, sqlite3.OPEN_READONLY, async (db) => {
      await checkWhole(db);
      const tables = new Set((await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).map((row) => row.name));
      if (NEEDED_TABLES.some((name) => !tables.has(name))) throw new BackupError('not-a-backup', tr('Ce fichier n\'est pas une sauvegarde de la caisse.'));
      const info = tables.has('backup_info') ? await db.get('SELECT shop, created_at FROM backup_info') : null;
      const count = async (sql) => (await db.get(`SELECT COUNT(*) AS n FROM ${sql}`)).n;
      return {
        shop: info?.shop ?? null,
        createdAt: info?.created_at ?? fs.statSync(file).mtime.toISOString(),
        sizeBytes: fs.statSync(file).size,
        sales: await count('sales'),
        products: await count('products'),
        customers: tables.has('customers') ? await count('customers') : 0,
        lastSaleAt: (await db.get('SELECT MAX(created_at) AS at FROM sales')).at ?? null,
      };
    });
  } catch (error) {
    if (isDamage(error)) throw new BackupError('damaged', tr('Ce fichier est abîmé. Essayez une autre sauvegarde.'));
    throw explain(error);
  }
}

/** Moves a database and the sales still waiting in its -wal file out of the way, together. */
function setAside(dbPath, aside) {
  for (const part of ['', '-wal']) {
    if (!fs.existsSync(`${dbPath}${part}`)) continue;
    remove(`${aside}${part}`);
    fs.renameSync(`${dbPath}${part}`, `${aside}${part}`);
  }
  remove(`${dbPath}-shm`);
}

/** Leaves a checked backup for the next start. `draft` must be beside the database. */
async function leavePending(draft, dbPath, author) {
  await withDatabase(draft, sqlite3.OPEN_READWRITE, ({ run }) => run(
    "INSERT INTO audit_logs (user_id, user_name, action_type, entity_type, notes) VALUES (?, ?, 'backup_restore', 'backup', ?)",
    [author?.id ?? 0, author?.name ?? 'Nouvelle installation', 'Sauvegarde restaurée'],
  )).catch(() => { /* an old file without the log: the restore matters more */ });
  fs.renameSync(draft, `${dbPath}${PENDING}`);
}

/** Windows (or an antivirus) can hold a file for a moment after the till has closed. */
function patiently(move) {
  for (let turn = 0; ; turn += 1) {
    try { return move(); } catch (error) {
      if (turn >= 20 || !/EBUSY|EPERM|EACCES/.test(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

/** At start-up, before the database opens. Safe to run again after a power cut. */
function applyPending(dbPath) {
  const pending = `${dbPath}${PENDING}`;
  if (!fs.existsSync(pending)) return false;
  patiently(() => setAside(dbPath, `${dbPath}${ASIDE}`));
  patiently(() => fs.renameSync(pending, dbPath));
  return true;
}

module.exports = { EXTENSION, BackupError, explain, isDamage, writeBackup, deliver, inspect, setAside, leavePending, applyPending };
