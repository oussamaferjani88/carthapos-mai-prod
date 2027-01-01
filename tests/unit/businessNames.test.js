/**
 * The business name on the installer, its folder and the till's database; and the till's
 * database taking a new name without ever losing (or borrowing) a sale.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ELECTRON } = require('./helpers/templateMain');
const { businessFileName, installerFileName, databaseFileName } = require('../../backend/utils/businessFileName');
const { settleDatabaseFile, fetchOwnDatabase } = require(path.join(ELECTRON, 'databaseFile.cjs'));
const { tillProfile } = require(path.join(ELECTRON, 'config', 'tillProfile.cjs'));
const Manager = require(path.join(ELECTRON, 'ElectronDatabaseManager.cjs'));

describe('the name on the files', () => {
  it.each([
    ['Boulangerie Soleil', 'Boulangerie-Soleil'],
    ['Chez Ali - Snack', 'Chez-Ali-Snack'],
    ["Café de l'Ami", "Café-de-l'Ami"],
    ['مقهى تونس', 'مقهى-تونس'],
    ['  A/B: "Chez" <Lui>?*|\\ ', 'A-B-Chez-Lui'],
    ['Chez Ali...', 'Chez-Ali'],
    ['Pizza (24)', 'Pizza-24'], // « (1) » is what a browser adds to a second download
    ['Con', 'Con_'],
    ['${productName}', '{productName}'],
    ['', 'CarthaPOS'],
    [null, 'CarthaPOS'],
  ])('%s → %s', (name, expected) => {
    expect(businessFileName(name)).toBe(expected);
    expect(businessFileName(expected)).toBe(expected);
  });
  it('installer and database', () => {
    expect(installerFileName('Café de la Gare')).toBe('carthapos-Café-de-la-Gare.exe');
    expect(databaseFileName('Café de la Gare')).toBe('Café-de-la-Gare.db');
    expect(businessFileName('x'.repeat(300)).length).toBe(60);
  });
});

describe('the database takes the name of the business', () => {
  let dir;
  const put = (name, text = name) => fs.writeFileSync(path.join(dir, name), text);
  const files = () => fs.readdirSync(dir).filter((name) => name !== '.db-map.json').sort();
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-names-')); for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('a till made before: its file is renamed, with its latest sales and a waiting restore', () => {
    ['caf-de-la-gare.db', 'caf-de-la-gare.db-wal', 'caf-de-la-gare.db-shm', 'caf-de-la-gare.db.restore'].forEach((n) => put(n));
    expect(settleDatabaseFile(dir, 'Café de la Gare.db', { licence: 'L1', business: 'Café de la Gare' })).toBe('Café de la Gare.db');
    expect(files()).toEqual(['Café de la Gare.db', 'Café de la Gare.db-shm', 'Café de la Gare.db-wal', 'Café de la Gare.db.restore']);
  });
  it('the shop changes its name: the same data', () => {
    put('Ancien.db', 'sales');
    settleDatabaseFile(dir, 'Ancien.db', { licence: 'L1', business: 'Ancien' });
    settleDatabaseFile(dir, 'Nouveau.db', { licence: 'L1', business: 'Nouveau' });
    expect(files()).toEqual(['Nouveau.db']);
  });
  it("never takes another licence's database, nor writes over an existing one", () => {
    put('Shop.db', 'mine'); put('shop-b.db', 'theirs');
    settleDatabaseFile(dir, 'shop-b.db', { licence: 'L2', business: 'Shop B' });
    expect(settleDatabaseFile(dir, 'Shop B.db', { licence: 'L1', business: 'Shop B' })).toBe('Shop B.db');
    expect(fs.readFileSync(path.join(dir, 'shop-b.db'), 'utf8')).toBe('theirs');
    settleDatabaseFile(dir, 'Shop.db', { licence: 'L2', business: 'Shop' });
    expect(fs.readFileSync(path.join(dir, 'Shop.db'), 'utf8')).toBe('mine');
  });
  it('a rename cut short is finished at the next start', () => {
    put('old.db', 'data'); put('New.db-wal', 'latest');
    settleDatabaseFile(dir, 'New.db', { licence: 'L1', business: 'old' });
    expect(files()).toEqual(['New.db', 'New.db-wal']);
  });
  it('a file held by another program: everything goes back and the till opens as before', () => {
    put('old.db', 'data'); put('old.db-wal', 'latest');
    const rename = fs.renameSync;
    jest.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (a.endsWith('old.db')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return rename(a, b); });
    expect(settleDatabaseFile(dir, 'New.db', { licence: 'L1', business: 'old' })).toBe('old.db');
    expect(files()).toEqual(['old.db', 'old.db-wal']);
  });

  it('the real till: sales kept through the new name, and the file of before activation goes only if unused', async () => {
    const start = async (file, licence) => {
      const till = new Manager();
      till.getAppInstallPath = () => dir;
      till.getConfiguredDatabaseFilename = () => file;
      till.getTenantIdentifierFromConfig = () => licence;
      till.getBusinessNameFromConfig = () => (file ? 'Café de la Gare' : 'CarthaposDB');
      await till.initializeDatabase();
      return till;
    };
    await (await start(null, null)).close();
    await (await start(null, null)).close();
    expect(files().filter((n) => n.endsWith('.db'))).toEqual(['CarthaposDB.db']);
    const before = await start('caf-de-la-gare.db', 'L1');
    await before.runQuery("INSERT INTO products (name, price, stock) VALUES ('Café', 5, 1)");
    await before.close();
    const after = await start('Café de la Gare.db', 'L1');
    expect((await after.getData('SELECT name FROM products WHERE name = ?', ['Café'])).length).toBe(1);
    await after.close();
    expect(files().filter((n) => n.endsWith('.db'))).toEqual(['Café de la Gare.db']);
    const used = await start(null, null);
    await used.runQuery("INSERT INTO users (username, password_hash, role) VALUES ('a', 'x', 'admin')");
    await used.close();
    await (await start('Café de la Gare.db', 'L1')).close();
    expect(files().filter((n) => n.endsWith('.db'))).toEqual(['Café de la Gare.db', 'CarthaposDB.db']);
  });
});

describe('two tills on one PC', () => {
  let dir;
  const at = (...parts) => path.join(dir, ...parts);
  const folder = (...parts) => { fs.mkdirSync(at(...parts), { recursive: true }); return at(...parts); };
  const makeDatabase = async (place, file, product) => {
    const till = new Manager();
    till.getAppInstallPath = () => place;
    till.getConfiguredDatabaseFilename = () => file;
    till.getTenantIdentifierFromConfig = () => null;
    till.getBusinessNameFromConfig = () => 'x';
    await till.initializeDatabase();
    await till.runQuery('INSERT INTO products (name, price, stock) VALUES (?, 5, 1)', [product]);
    await till.close();
  };
  const products = async (place, file) => {
    const till = new Manager();
    till.getAppInstallPath = () => place;
    till.getConfiguredDatabaseFilename = () => file;
    till.getTenantIdentifierFromConfig = () => null;
    till.getBusinessNameFromConfig = () => 'x';
    await till.initializeDatabase();
    const rows = await till.getData("SELECT name FROM products WHERE name LIKE 'sold%'");
    await till.close();
    return rows.map((row) => row.name);
  };
  const config = (profile, licenseKey, filename) => fs.writeFileSync(path.join(folder('appdata', profile), 'client-config.json'), JSON.stringify({ payload: { licenseKey, config: { database: { filename } } } }));
  const fetchFor = (licence, wanted, name = 'New') => fetchOwnDatabase(folder('pf', name, 'data'), wanted, { licence, business: name, installDir: at('pf', name), appData: at('appdata') });
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-two-')); folder('appdata'); for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

  it("a new shop starts empty beside the old one, wherever the old one's data is", async () => {
    config('CarthaPOS', 'OLD', 'old.db');
    await makeDatabase(folder('appdata', 'CarthaPOS', 'data'), 'old.db', 'sold by old');
    await makeDatabase(folder('pf', 'CarthaPOS', 'data'), 'old.db', 'sold by old');
    expect(await fetchFor('NEW', 'New.db')).toBeNull();
    expect(await fetchFor(null, 'New.db')).toBeNull();
    // Even under the very same database name.
    expect(await fetchFor('NEW', 'old.db')).toBeNull();
  });
  it("the same licence finds its data in AppData (Windows in French) and leaves the original", async () => {
    config('CarthaPOS', 'L1', 'laaba-kbira.db');
    await makeDatabase(folder('appdata', 'CarthaPOS', 'data'), 'laaba-kbira.db', 'sold here');
    expect(await fetchFor('L1', 'Laaba-kbira.db')).toBe(at('appdata', 'CarthaPOS', 'data', 'laaba-kbira.db'));
    expect(await products(at('pf', 'New', 'data'), 'Laaba-kbira.db')).toEqual(['sold here']);
    expect(fs.existsSync(at('appdata', 'CarthaPOS', 'data', 'laaba-kbira.db'))).toBe(true);
    expect(await fetchFor('L1', 'Laaba-kbira.db')).toBeNull(); // once only
  });
  it('a shop installed again under a new name fetches the most recent of its databases', async () => {
    const before = folder('pf', 'Before', 'data');
    fs.writeFileSync(path.join(before, '.profil'), '');
    fs.writeFileSync(path.join(before, '.db-map.json'), JSON.stringify({ L1: 'Before.db', L2: 'other.db' }));
    await makeDatabase(before, 'Before.db', 'sold lately');
    config('CarthaPOS', 'L1', 'Before.db');
    await makeDatabase(folder('appdata', 'CarthaPOS', 'data'), 'Before.db', 'sold long ago');
    fs.utimesSync(at('appdata', 'CarthaPOS', 'data', 'Before.db'), new Date(2020, 1), new Date(2020, 1));
    await fetchFor('L1', 'New.db');
    expect(await products(at('pf', 'New', 'data'), 'New.db')).toEqual(['sold lately']);
  });
  it('data that cannot be copied stops the start instead of opening an empty till', async () => {
    config('CarthaPOS', 'L1', 'x.db');
    fs.writeFileSync(path.join(folder('appdata', 'CarthaPOS', 'data'), 'x.db'), 'not a database, long enough to be read as one'.repeat(40));
    await expect(fetchFor('L1', 'New.db')).rejects.toThrow();
    expect(fs.existsSync(at('pf', 'New', 'data', 'New.db'))).toBe(false);
  });
});

describe('the folder of the licence', () => {
  it('is the one the installer wrote (UTF-16), else the former one', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-profile-'));
    try {
      expect(tillProfile(dir)).toBe('CarthaPOS');
      fs.mkdirSync(path.join(dir, 'data'));
      const write = (text) => fs.writeFileSync(path.join(dir, 'data', '.profil'), Buffer.from(`\uFEFF${text}`, 'utf16le'));
      write('CarthaPOS - مقهى تونس'); expect(tillProfile(dir)).toBe('CarthaPOS - مقهى تونس');
      write('CarthaPOS\\..\\Chrome'); expect(tillProfile(dir)).toBe('CarthaPOS');
      write('Google'); expect(tillProfile(dir)).toBe('CarthaPOS');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
