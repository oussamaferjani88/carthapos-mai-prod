/**
 * Backups of the generated POS (pos-template/src/electron/backup), on real SQLite files:
 * the latest sales are in the copy, a restore replaces the shop and keeps what it replaced,
 * a damaged database comes back from the newest good copy, and nobody but an admin (or a
 * till without any account) can restore.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');

const Manager = require(path.join(ELECTRON, 'ElectronDatabaseManager.cjs'));
const { inspect, applyPending } = require(path.join(ELECTRON, 'backup', 'backupFiles.cjs'));

let dir;
let opened;
const silent = (fn) => fn();
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-backup-')); opened = []; jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}); jest.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(async () => { for (const till of opened) await till.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); jest.restoreAllMocks(); });

/** The till's own database manager, started on a folder as the app does. */
async function startTill(folder = path.join(dir, 'data')) {
  fs.mkdirSync(folder, { recursive: true });
  const till = new Manager();
  till.getAppInstallPath = () => folder;
  till.getConfiguredDatabaseFilename = () => 'shop.db';
  till.getBusinessNameFromConfig = () => 'Chez Lwess: café';
  await silent(() => till.initializeDatabase());
  opened.push(till);
  return till;
}
const sell = (till, name) => till.runQuery('INSERT INTO products (name, price, stock) VALUES (?, 5, 1)', [name]);
const names = async (till) => (await till.getData('SELECT name FROM products ORDER BY id')).map((row) => row.name);
const data = (...parts) => path.join(dir, 'data', ...parts);
const usb = () => { const folder = path.join(dir, 'usb'); fs.mkdirSync(folder, { recursive: true }); return folder; };

describe('saving', () => {
  it('holds what was just written, while a transaction is open, and says so', async () => {
    const till = await startTill();
    await sell(till, 'Café');
    const target = path.join(usb(), 'x.carthapos');
    await till.runTransaction(async ({ run }) => {
      await run("INSERT INTO products (name, price) VALUES ('Pas encore', 1)");
      await till.backups.saveTo(target);
    });
    expect(await inspect(target)).toMatchObject({ shop: 'Chez Lwess: café', products: 1 });
    expect(fs.readdirSync(usb())).toEqual(['x.carthapos']);
    expect((await till.backups.status()).lastOutside.where).toBe(usb());
    expect(till.backups.suggestedName()).toMatch(/^Chez Lwess café \d{4}-\d\d-\d\d \d\dh\d\d\.carthapos$/);
  });

  it('keeps one copy a day here and in the chosen folder, and only prunes its own files', async () => {
    const till = await startTill();
    const folder = usb();
    fs.mkdirSync(data('backups'), { recursive: true });
    for (let day = 10; day < 30; day += 1) {
      fs.writeFileSync(data('backups', `auto-2020-01-${day}.carthapos`), 'old');
      fs.writeFileSync(path.join(folder, `Chez Lwess café auto 2020-01-${day}.carthapos`), 'old');
    }
    fs.writeFileSync(path.join(folder, 'Photos.zip'), 'mine');
    till.backups.setFolder(folder);
    await till.backups.automatic();
    const here = fs.readdirSync(data('backups')).filter((name) => name.startsWith('auto-'));
    expect(here).toHaveLength(14);
    const there = fs.readdirSync(folder);
    expect(there).toHaveLength(15);
    expect(there).toContain('Photos.zip');
    expect(there.filter((name) => !/2020|Photos/.test(name))).toHaveLength(1);
  });

  it('a copy is listed at the time of its content, not of the end of its writing', async () => {
    const till = await startTill();
    const { writeBackup, inspect } = require('../../pos-template/src/electron/backup/backupFiles.cjs');
    fs.mkdirSync(data('backups'), { recursive: true });
    const at = new Date('2020-01-19T17:51:00.000Z'); // the PC slept while it was being written
    const file = data('backups', 'auto-2020-01-19.carthapos');
    await writeBackup(till.dbPath, file, { shop: 'x', at });
    const [listed] = (await till.backups.status()).copies;
    expect(listed.at).toBe(at.toISOString());
    expect((await inspect(file)).createdAt).toBe(listed.at);
  });

  it('a missing stick keeps the copy here, and a later hour brings it there', async () => {
    const till = await startTill();
    const folder = path.join(dir, 'usb');
    till.backups.setFolder(folder);
    await till.backups.automatic();
    expect(await till.backups.status()).toMatchObject({ folder: { ready: false }, lastOutside: null, copies: [{ kind: 'auto' }] });
    usb();
    await till.backups.automatic();
    expect((await till.backups.status()).lastOutside).not.toBeNull();
  });

  it('explains what went wrong and leaves no half file', async () => {
    const till = await startTill();
    await expect(till.backups.saveTo(path.join(dir, 'nowhere', 'x.carthapos'))).rejects.toMatchObject({ code: 'missing' });
    expect(fs.readdirSync(data('backups')).filter((name) => /envoi|partiel/.test(name))).toEqual([]);
  });

  it('reminds a shop that sells and never saved, not a new one', async () => {
    const till = await startTill();
    expect((await till.backups.status()).late).toBe(false);
    await till.runQuery("INSERT INTO sales (total, created_at) VALUES (5, datetime('now', '-2 days'))");
    expect((await till.backups.status()).late).toBe(true);
    await till.backups.saveTo(path.join(usb(), 'x.carthapos'));
    expect((await till.backups.status()).late).toBe(false);
  });
});

describe('restoring', () => {
  it('brings the shop back at the next start and keeps what it replaced', async () => {
    const till = await startTill();
    await sell(till, 'Café');
    const file = path.join(usb(), 'x.carthapos');
    await till.backups.saveTo(file);
    await sell(till, 'Thé');
    const found = await till.backups.prepare(file);
    expect(found).toMatchObject({ products: 1, otherShop: false });
    fs.rmSync(file); // the stick is pulled out
    await till.backups.restore(found.ticket, { id: 1, name: 'Sarra' });
    expect(await names(till)).toEqual(['Café', 'Thé']); // nothing moves before the restart
    await till.close();

    const again = await startTill();
    expect(await names(again)).toEqual(['Café']);
    expect((await again.getRow("SELECT user_name FROM audit_logs WHERE action_type = 'backup_restore'")).user_name).toBe('Sarra');
    const status = await again.backups.status();
    expect(status.notice.kind).toBe('restored');

    // And back: the replaced data is one of the copies.
    const before = status.copies.find((copy) => copy.kind === 'before-restore');
    const undo = await again.backups.prepareCopy(before.id);
    await again.backups.restore(undo.ticket, null);
    await again.close();
    expect(await names(await startTill())).toEqual(['Café', 'Thé']);
  });

  it('a power cut in the middle of the change finishes at the next start', async () => {
    const till = await startTill();
    await sell(till, 'Café');
    const file = path.join(usb(), 'x.carthapos');
    await till.backups.saveTo(file);
    await till.close();
    // The old data is already aside, the new one not yet in place.
    fs.renameSync(data('shop.db'), data('shop.db.avant-restauration'));
    fs.copyFileSync(file, data('shop.db.restore'));
    expect(await names(await startTill())).toEqual(['Café']);
    expect(applyPending(data('shop.db'))).toBe(false);
  });

  it('refuses a photo, a cut file and another program\'s database; nothing changes', async () => {
    const till = await startTill();
    for (let index = 0; index < 200; index += 1) await sell(till, `Produit ${index} ${'x'.repeat(200)}`);
    const file = path.join(usb(), 'x.carthapos');
    await till.backups.saveTo(file);
    const whole = fs.readFileSync(file);
    fs.writeFileSync(path.join(usb(), 'photo.carthapos'), 'JPEG');
    fs.writeFileSync(path.join(usb(), 'cut.carthapos'), whole.subarray(0, Math.floor(whole.length / 2)));
    await expect(till.backups.prepare(path.join(usb(), 'photo.carthapos'))).rejects.toMatchObject({ code: 'not-a-backup' });
    await expect(till.backups.prepare(path.join(usb(), 'cut.carthapos'))).rejects.toMatchObject({ code: 'damaged' });
    await expect(till.backups.restore('../shop.db')).rejects.toMatchObject({ code: 'missing' });
    expect(fs.readdirSync(data()).filter((name) => /restaur|restore/.test(name))).toEqual([]);
  });
});

describe('a till that does not open', () => {
  it('a damaged database comes back from the newest good copy; the damaged one is kept', async () => {
    const till = await startTill();
    await sell(till, 'Café');
    await till.backups.automatic();
    await till.close();
    fs.writeFileSync(data('backups', 'auto-2999-01-01.carthapos'), 'not good');
    fs.writeFileSync(data('shop.db'), Buffer.alloc(8192, 7));
    const again = await startTill();
    expect(await names(again)).toEqual(['Café']);
    expect((await again.backups.status()).notice.kind).toBe('recovered');
    expect(fs.readdirSync(data()).some((name) => name.startsWith('shop.db.abimee-'))).toBe(true);
  });

  it('any other failure stops the till and never touches the data', async () => {
    const till = await startTill();
    await sell(till, 'Café');
    await till.close();
    const broken = new Manager();
    broken.getAppInstallPath = () => data();
    broken.getConfiguredDatabaseFilename = () => 'shop.db';
    broken.getBusinessNameFromConfig = () => 'X';
    broken.createTables = async () => { throw new Error('migration failed'); };
    await expect(broken.initializeDatabase()).rejects.toThrow('migration failed');
    expect(await names(await startTill())).toEqual(['Café']);
  });
});

describe('who may', () => {
  it('admins only; anyone while the till has no account', async () => {
    const main = await createTemplateMain();
    try {
      await registerTemplateApp(main);
      const restore = (sender) => main.invoke('backup:restore', sender, { ticket: 'a-restaurer-1' });
      // A new till: the choice is open (and this ticket does not exist).
      expect((await restore(901)).message).not.toMatch(/réservé/);
      await main.createUser({ username: 'sarra', role: 'admin' });
      const cashier = await main.createUser({ username: 'ali', role: 'cashier' });
      expect((await restore(901)).message).toMatch(/réservé aux administrateurs/);
      activeSessions.set(902, { userId: cashier, role: 'cashier', permissions: {}, userData: { id: cashier, role: 'cashier' }, loginAt: Date.now(), lastActivity: Date.now() });
      expect((await restore(902)).message).toMatch(/réservé aux administrateurs/);
      for (const channel of ['backup:status', 'backup:save', 'backup:choose-folder', 'backup:forget-folder', 'backup:clear-notice']) {
        await expect(main.invoke(channel, 902)).rejects.toThrow();
        await expect(main.invoke(channel, 903)).rejects.toThrow();
      }
    } finally {
      activeSessions.delete(902);
      await main.close();
    }
  });
});
