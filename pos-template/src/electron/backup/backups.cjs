/**
 * The till's backups: what it keeps by itself, what the owner saves, and restoring.
 *
 *   <data>/backups/auto-AAAA-MM-JJ.carthapos   one a day, kept up to date, the last 14 days
 *   <data>/backups/avant-restauration-….carthapos   the data a restore replaced, the last 3
 *   <data>/backups/state.json                  this PC's own notes (chosen folder, last copies);
 *                                              not in the database, which a restore replaces
 *
 * Those copies are on the same PC: they save the shop from a mistake, not from a dead disk.
 * So the owner chooses a folder (USB stick, synced folder): each automatic copy goes there
 * too, and the till reminds the owner when nothing has left the PC for a week.
 */
const { tr } = require('../i18n/index.cjs');
const fs = require('fs');
const path = require('path');
const { EXTENSION, BackupError, explain, writeBackup, deliver, inspect, setAside, leavePending } = require('./backupFiles.cjs');

const KEEP_DAYS = 14;
const KEEP_BEFORE_RESTORE = 3;
const EVERY_MS = 60 * 60 * 1000;
const FIRST_AFTER_MS = 30 * 1000;
const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const SYNCED = /onedrive|dropbox|google ?drive|icloud|nextcloud/i;

const two = (number) => String(number).padStart(2, '0');
const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const stampOf = (date) => `${dayOf(date)} ${two(date.getHours())}h${two(date.getMinutes())}`;
const fileSafe = (text) => String(text).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 60) || 'Caisse';
const exists = (file) => { try { return fs.existsSync(file); } catch { return false; } };

/**
 * @param {object} manager the database manager (`dbPath`, `getRow`, `runQuery`)
 * @param {{ shopName: () => string, now?: () => Date }} options
 */
function createBackups(manager, { shopName, now = () => new Date() }) {
  const home = () => {
    if (!manager.dbPath) throw new BackupError('not-ready', tr('La caisse n\'est pas encore prête.'));
    const folder = path.join(path.dirname(manager.dbPath), 'backups');
    fs.mkdirSync(folder, { recursive: true });
    return folder;
  };
  const stateFile = () => path.join(home(), 'state.json');
  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; } };
  const note = (changes) => {
    const state = { ...readState(), ...changes };
    fs.writeFileSync(`${stateFile()}.partiel`, JSON.stringify(state, null, 2));
    fs.renameSync(`${stateFile()}.partiel`, stateFile());
    return state;
  };

  // One job at a time: an hourly copy never meets a restore.
  let last = Promise.resolve();
  const alone = (job) => { const next = last.then(job, job); last = next.catch(() => {}); return next; };

  /** The copies kept on this PC, newest first. */
  const copies = () => fs.readdirSync(home()).filter((name) => /^(auto|avant-restauration)-/.test(name) && name.endsWith(EXTENSION)).map((name) => {
    const { mtime, size } = fs.statSync(path.join(home(), name));
    return { id: name, kind: name.startsWith('auto-') ? 'auto' : 'before-restore', at: mtime.toISOString(), sizeBytes: size };
  }).sort((a, b) => b.at.localeCompare(a.at));

  /** Keeps the newest files a folder has of one kind. The names sort by date. */
  const prune = (folder, start, keep) => {
    const names = fs.readdirSync(folder).filter((name) => name.startsWith(start) && name.endsWith(EXTENSION)).sort().reverse();
    for (const name of names.slice(keep)) fs.rmSync(path.join(folder, name), { force: true });
  };

  /** Changes when a sale is written: an idle till is not copied again every hour. */
  const fingerprint = () => ['', '-wal'].map((part) => { try { const { mtimeMs, size } = fs.statSync(`${manager.dbPath}${part}`); return `${mtimeMs}:${size}`; } catch { return '-'; } }).join('|');
  let copied = { day: '', print: '', folder: undefined };

  /** Today's copy here, and in the owner's folder when it is there. */
  const automatic = () => alone(async () => {
    const today = dayOf(now());
    const { folder } = readState();
    const reachable = folder && exists(folder) ? folder : undefined;
    const print = fingerprint();
    if (copied.day === today && copied.print === print && copied.folder === reachable) return;
    const file = path.join(home(), `auto-${today}${EXTENSION}`);
    try {
      await writeBackup(manager.dbPath, file, { shop: shopName(), at: now() });
      prune(home(), 'auto-', KEEP_DAYS);
      note({ lastAutoAt: now().toISOString(), problem: null });
    } catch (error) {
      // Nothing is pruned: the older copies are the good ones.
      note({ problem: { at: now().toISOString(), message: explain(error).message } });
      throw error;
    }
    if (reachable) {
      const start = `${fileSafe(shopName())} auto `;
      try {
        await deliver(file, path.join(folder, `${start}${today}${EXTENSION}`));
        prune(folder, start, KEEP_DAYS);
        note({ lastOutside: { at: now().toISOString(), where: folder } });
      } catch (error) {
        note({ problem: { at: now().toISOString(), message: error.message } });
        throw error;
      }
    }
    copied = { day: today, print, folder: reachable };
  });

  const suggestedName = () => `${fileSafe(shopName())} ${stampOf(now())}${EXTENSION}`;

  /** A backup now, at `target`. */
  const saveTo = (target) => alone(async () => {
    const draft = path.join(home(), `envoi-${Date.now()}${EXTENSION}`);
    try {
      await writeBackup(manager.dbPath, draft, { shop: shopName(), at: now() });
      await deliver(draft, target);
      note({ lastOutside: { at: now().toISOString(), where: path.dirname(target) } });
      return { path: target, sizeBytes: fs.statSync(target).size };
    } finally {
      fs.rmSync(draft, { force: true });
    }
  });

  /** The file being looked at before a restore, copied beside the database: the stick can go. */
  const drafts = () => fs.readdirSync(path.dirname(manager.dbPath)).filter((name) => name.startsWith('a-restaurer-'));
  const forgetDrafts = () => { for (const name of drafts()) fs.rmSync(path.join(path.dirname(manager.dbPath), name), { force: true }); };

  /** Copies and checks a file; nothing changes yet. `ticket` names it for `restore`. */
  const prepare = (source) => alone(async () => {
    home();
    forgetDrafts();
    const ticket = `a-restaurer-${Date.now()}`;
    const draft = path.join(path.dirname(manager.dbPath), ticket);
    try {
      await fs.promises.copyFile(source, draft);
      const content = await inspect(draft);
      return { ticket, ...content, otherShop: Boolean(content.shop) && content.shop !== shopName() };
    } catch (error) {
      fs.rmSync(draft, { force: true });
      throw explain(error);
    }
  });
  const prepareCopy = (id) => {
    if (!copies().some((copy) => copy.id === id)) return Promise.reject(new BackupError('missing', tr('Cette sauvegarde n\'existe plus.')));
    return prepare(path.join(home(), id));
  };

  /** Keeps today's data, then leaves the prepared file for the next start. */
  const restore = (ticket, author) => alone(async () => {
    if (!drafts().includes(ticket)) throw new BackupError('missing', tr('Choisissez à nouveau la sauvegarde à restaurer.'));
    const draft = path.join(path.dirname(manager.dbPath), ticket);
    const content = await inspect(draft);
    const kept = path.join(home(), `avant-restauration-${dayOf(now())}-${two(now().getHours())}${two(now().getMinutes())}${two(now().getSeconds())}${EXTENSION}`);
    try {
      await writeBackup(manager.dbPath, kept, { shop: shopName(), at: now() });
      prune(home(), 'avant-restauration-', KEEP_BEFORE_RESTORE);
    } catch (error) {
      // A damaged database cannot be copied, and is the best reason to restore: the start-up
      // keeps its file aside. Any other reason (a full disk) stops here.
      if (error.code !== 'damaged') throw error;
    }
    await leavePending(draft, manager.dbPath, author);
    note({ notice: { kind: 'restored', at: now().toISOString(), from: content.createdAt }, problem: null });
    return content;
  });

  /** A till whose database no longer opens: the newest good copy takes its place. */
  async function recover() {
    const stamp = `${dayOf(now())}-${now().getTime()}`;
    setAside(manager.dbPath, `${manager.dbPath}.abimee-${stamp}`);
    for (const { id, at } of copies()) {
      const file = path.join(home(), id);
      try {
        const { createdAt } = await inspect(file);
        fs.copyFileSync(file, manager.dbPath);
        note({ notice: { kind: 'recovered', at: now().toISOString(), from: createdAt ?? at } });
        return createdAt;
      } catch (error) {
        console.error(`Backup ${id} not usable:`, error.message);
        fs.rmSync(manager.dbPath, { force: true });
      }
    }
    note({ notice: { kind: 'lost', at: now().toISOString() } });
    return null;
  }

  async function status() {
    const state = readState();
    const first = await manager.getRow('SELECT MIN(created_at) AS at FROM sales').catch(() => null);
    const since = state.lastOutside?.at ?? (first?.at ? `${first.at.replace(' ', 'T').replace(/Z?$/, 'Z')}` : null);
    const folder = state.folder ?? null;
    const samePc = folder ? path.parse(folder).root.toLowerCase() === path.parse(manager.dbPath).root.toLowerCase() && !SYNCED.test(folder) : false;
    return {
      folder: folder ? { path: folder, ready: exists(folder), samePc } : null,
      lastOutside: state.lastOutside ?? null,
      lastAutoAt: state.lastAutoAt ?? null,
      problem: state.problem ?? null,
      notice: state.notice ?? null,
      // A week without a backup outside this PC; a shop that never made one hears of it after a day.
      late: Boolean(since) && now() - new Date(since) > (state.lastOutside ? REMIND_AFTER_MS : REMIND_AFTER_MS / 7),
      copies: copies(),
    };
  }

  let timers = [];
  function start() {
    forgetDrafts();
    for (const name of fs.readdirSync(home())) if (name.endsWith('.partiel') || name.startsWith('envoi-')) fs.rmSync(path.join(home(), name), { force: true });
    const quiet = () => automatic().catch((error) => console.error('Automatic backup:', error.message));
    const first = setTimeout(quiet, FIRST_AFTER_MS);
    const hourly = setInterval(quiet, EVERY_MS);
    timers = [() => clearTimeout(first), () => clearInterval(hourly)];
  }
  const stop = () => { timers.forEach((clear) => clear()); timers = []; };

  return {
    automatic, saveTo, suggestedName, prepare, prepareCopy, restore, recover, status, start, stop,
    folder: () => readState().folder ?? null,
    setFolder: (folder) => { note({ folder }); },
    clearNotice: () => { note({ notice: null }); },
  };
}

module.exports = { createBackups };
