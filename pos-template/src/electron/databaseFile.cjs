/**
 * The till's database is named after the business (`Café de la Gare.db`). That name can
 * change: tills made before had `caf-de-la-gare.db`, and an owner can rename the shop. The
 * file then takes the new name, with the sales still waiting in its -wal; it must never be
 * left behind for an empty one.
 *
 * `.db-map.json` (licence → file) says which file is this licence's: the database of
 * another licence in the same folder is never taken.
 */
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');
const { writeBackup } = require('./backup/backupFiles.cjs');

const MAP = '.db-map.json';

function readMap(folder) {
  try {
    const map = JSON.parse(fs.readFileSync(path.join(folder, MAP), 'utf8'));
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch { return {}; }
}

function remember(folder, licence, file) {
  if (!licence) return;
  const map = readMap(folder);
  if (map[licence] === file) return;
  try {
    const draft = path.join(folder, `${MAP}.tmp`);
    fs.writeFileSync(draft, JSON.stringify({ ...map, [licence]: file }, null, 2), 'utf8');
    fs.renameSync(draft, path.join(folder, MAP));
  } catch (error) {
    console.warn('⚠️ Could not note the database file name:', error.message);
  }
}

/** The name the generator gave the file until December 2026. */
const formerName = (business) => `${String(business ?? '').toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')}.db`;

const present = (file) => fs.existsSync(file) || fs.existsSync(`${file}.restore`);

/**
 * The database file to open in `folder`, renamed to `wanted` when it had another name.
 * Runs before anything opens it. The database itself moves last: cut short, the next start
 * finds it under its former name and finishes.
 * @returns {string} the file name
 */
function settleDatabaseFile(folder, wanted, { licence = null, business = '' } = {}) {
  const at = (name) => path.join(folder, name);
  if (!present(at(wanted))) {
    const owned = readMap(folder);
    const others = new Set(Object.keys(owned).filter((key) => key !== licence).map((key) => owned[key]));
    const from = [owned[licence], formerName(business)]
      .find((name) => typeof name === 'string' && name && name === path.basename(name) && name !== wanted && !others.has(name) && present(at(name)));
    if (from) {
      const moved = [];
      try {
        for (const part of ['-wal', '-shm', '.restore', '']) {
          if (!fs.existsSync(at(`${from}${part}`))) continue;
          fs.renameSync(at(`${from}${part}`), at(`${wanted}${part}`));
          moved.push(part);
        }
        console.log(`✅ Database renamed: ${from} → ${wanted}`);
      } catch (error) {
        // Held by another program: everything goes back, and the till opens as before.
        for (const part of moved.reverse()) fs.renameSync(at(`${wanted}${part}`), at(`${from}${part}`));
        console.warn(`⚠️ Database not renamed (${error.message}); opened as ${from}`);
        remember(folder, licence, from);
        return from;
      }
    }
  }
  remember(folder, licence, wanted);
  return wanted;
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const subfolders = (folder, keep = () => true) => {
  try { return fs.readdirSync(folder, { withFileTypes: true }).filter((e) => e.isDirectory() && keep(e.name)).map((e) => path.join(folder, e.name)); } catch { return []; }
};
const lastWrite = (file) => Math.max(...['', '-wal'].map((part) => { try { return fs.statSync(`${file}${part}`).mtimeMs; } catch { return 0; } }));

/**
 * This licence's database elsewhere on the PC, the most recent one, or null:
 *   - in %APPDATA%\<profile>\data: until December 2026 the installer could not open the
 *     data folder to everyone on a Windows that is not in English, and the till wrote there;
 *   - in the folder of another till: the same shop, installed before under another name.
 * Only the licence counts. Another shop's data is never taken, whatever its name.
 */
function findOwnDatabase({ folder, licence, installDir, appData }) {
  if (!licence) return null;
  const profiles = subfolders(appData, (name) => name.startsWith('CarthaPOS'));
  const names = new Set(profiles
    .map((profile) => readJson(path.join(profile, 'client-config.json'))?.payload)
    .filter((payload) => payload?.licenseKey === licence)
    .map((payload) => payload.config?.database?.filename));
  const places = [...profiles, ...subfolders(path.dirname(installDir), (name) => fs.existsSync(path.join(path.dirname(installDir), name, 'data', '.profil')) || name === 'CarthaPOS')]
    .map((place) => path.join(place, 'data'))
    .filter((place) => path.resolve(place) !== path.resolve(folder));
  const found = [];
  for (const place of places) {
    const map = readMap(place);
    const mine = map[licence] ? [map[licence]] : [...names].filter((name) => !Object.values(map).includes(name));
    for (const name of mine) {
      if (typeof name !== 'string' || !name || name !== path.basename(name)) continue;
      const file = path.join(place, name);
      if (fs.existsSync(file)) found.push(file);
    }
  }
  return found.sort((a, b) => lastWrite(b) - lastWrite(a))[0] ?? null;
}

/**
 * Brings this licence's data into `folder` when it has none there. A whole, checked copy;
 * the original stays where it is. A failure stops the start: opening an empty till instead
 * would make the shop believe its sales are lost.
 */
async function fetchOwnDatabase(folder, wanted, { licence, business, installDir, appData }) {
  if (present(path.join(folder, wanted))) return null;
  const from = findOwnDatabase({ folder, licence, installDir, appData });
  if (!from) return null;
  await writeBackup(from, path.join(folder, wanted), { shop: business });
  console.log(`✅ The shop's data was fetched from ${from}`);
  return from;
}

/** Whether a database has neither an account nor a sale. When in doubt: no. */
function neverUsed(file) {
  return new Promise((resolve) => {
    const db = new sqlite3.Database(file, sqlite3.OPEN_READWRITE, (failed) => {
      if (failed) { resolve(false); return; }
      db.get('SELECT (SELECT COUNT(*) FROM users) + (SELECT COUNT(*) FROM sales) AS n', (error, row) => {
        db.close(() => resolve(!error && row?.n === 0));
      });
    });
  });
}

/**
 * Before its activation key a till has no business name yet and opens `CarthaposDB.db`.
 * Once the shop has its own file, that one goes, only if nobody ever used it.
 */
async function dropWaitingDatabases(folder, current) {
  for (const name of fs.readdirSync(folder)) {
    if (!/^CarthaposDB(_\d+)?\.db$/.test(name) || name === current) continue;
    const file = path.join(folder, name);
    try {
      if (!await neverUsed(file)) continue;
      for (const part of ['', '-wal', '-shm']) fs.rmSync(`${file}${part}`, { force: true });
    } catch (error) {
      console.warn(`⚠️ ${name} left in place: ${error.message}`);
    }
  }
}

module.exports = { settleDatabaseFile, fetchOwnDatabase, dropWaitingDatabases, formerName };
