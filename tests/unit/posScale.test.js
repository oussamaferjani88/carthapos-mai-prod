/**
 * The shop's scale (licence module `weight-scale`; pos-template/src/electron/scale/): a label is
 * learned from one example, then scanned at the till, and a product has one number on the scale.
 */
const { describe, it, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { learnLabel, readLabel } = require(path.join(ELECTRON, 'scale', 'scaleLabels.cjs'));
const { watchPorts, want, seenPorts } = require(path.join(ELECTRON, 'scale', 'scalePorts.cjs'));

/** The 12 first figures with their check digit. */
const label = (digits) => digits + ((10 - ([...digits].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10)) % 10);
const reason = (work) => { try { return work(); } catch (error) { return error.code; } };

describe('the labels', () => {
  it('learns where the number, the weight or the price is from one label', () => {
    expect(learnLabel(label('210001200350'), { number: '12', content: 'weight', amount: '0,350' })).toEqual({ prefix: '21', code: 5, value: 5, content: 'weight', decimals: 3 });
    // 4 figures for the product, one check digit, 5 for the price
    expect(learnLabel(label('220123700450'), { number: 123, content: 'price', amount: '4.50' })).toEqual({ prefix: '22', code: 4, value: 5, content: 'price', decimals: 2 });
    // dinars with their millimes
    expect(learnLabel(label('230001204500'), { number: 12, content: 'price', amount: '4.500' })).toMatchObject({ content: 'price', decimals: 3 });
    expect(learnLabel(label('280123001250'), { number: 1230, content: 'weight', amount: '1.250' })).toMatchObject({ content: 'weight', value: 5 });
  });

  it('says in words what is wrong with the example', () => {
    const good = label('210001200350');
    expect(reason(() => learnLabel('2100012003509', { number: 12, amount: 1 }))).toBe('invalid-label');
    expect(reason(() => learnLabel(label('619123450001'), { number: 12, amount: 1 }))).toBe('not-a-label');
    expect(reason(() => learnLabel(good, { number: '', amount: 1 }))).toBe('no-number');
    expect(reason(() => learnLabel(good, { number: 13, amount: 0.35 }))).toBe('number-not-found');
    expect(reason(() => learnLabel(good, { number: 12, amount: 0.36 }))).toBe('amount-not-found');
    expect(reason(() => learnLabel(good, { number: 12, amount: '' }))).toBe('no-amount');
  });

  it('reads only whole labels of a known prefix', () => {
    const layouts = [{ prefix: '21', code: 5, value: 5, content: 'weight', decimals: 3 }];
    expect(readLabel(label('210001201250'), layouts)).toEqual({ number: '12', kg: 1.25 });
    expect(readLabel(label('220001201250'), layouts)).toBeNull();
    expect(readLabel('2100012012509', layouts)).toBeNull();
    expect(readLabel(label('619123450001'), layouts)).toBeNull();
  });
});

it('the plug: the port asked for, or only a look', () => {
  let ask;
  watchPorts({ on: (name, listener) => { expect(name).toBe('select-serial-port'); ask = listener; } });
  const choose = () => { let picked; ask({ preventDefault() {} }, [{ portId: 'a', portName: 'COM1' }, { portId: 'b', portName: 'COM4', displayName: 'USB Serial' }], null, (id) => { picked = id; }); return picked; };
  want(null);
  expect([choose(), seenPorts()]).toEqual(['', [{ port: 'COM1', label: 'COM1' }, { port: 'COM4', label: 'USB Serial' }]]);
  want('COM4');
  expect(choose()).toBe('b');
  want('COM9');
  expect(choose()).toBe('');
});

describe('at the till', () => {
  const SENDER = { admin: 1, cashier: 2 };
  let main;
  const admin = (channel, ...args) => main.invoke(channel, SENDER.admin, ...args);
  const cashier = (channel, ...args) => main.invoke(channel, SENDER.cashier, ...args);
  const start = async (options) => {
    activeSessions.clear();
    activeSessions.now = () => Date.now();
    main = await createTemplateMain();
    await registerTemplateApp(main, options);
    const ids = { admin: await main.createUser({ username: 'boss', role: 'admin' }), cashier: await main.createUser({ username: 'kim', role: 'cashier' }) };
    for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
    await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, family, category, stock, unit, scale_code) VALUES
      (1, 'Merguez', 12, 6, 'Boucherie', 'Boucherie', 10, 'kg', '12'), (2, 'Cola', 3, 1, 'Boissons', 'Boissons', 9, 'pièce', NULL), (3, 'Safran', 0.5, 0.2, 'Épices', 'Épices', 900, 'g', '14')`);
  };
  afterEach(async () => { await main.close(); });

  it('a scanned label gives the product and its weight; a price becomes a weight', async () => {
    await start();
    expect(await cashier('pos:find-products', label('210001200350'))).toMatchObject({ match: 'name', products: [] });
    expect(await admin('scale:label-add', label('210001200350'), { number: '12', content: 'weight', amount: '0.350' })).toMatchObject({ ok: true, product: 'Merguez' });
    expect(await admin('scale:label-add', label('220001200420'), { number: '12', content: 'price', amount: '4.20' })).toMatchObject({ ok: true });
    expect(await cashier('pos:find-products', label('210001201250'))).toMatchObject({ match: 'barcode', products: [{ id: '1' }], quantity: 1.25 });
    expect(await cashier('pos:find-products', label('220001200420'))).toMatchObject({ products: [{ id: '1' }], quantity: 0.35 });
    expect(await cashier('pos:find-products', label('210001400025'))).toMatchObject({ products: [{ id: '3' }], quantity: 25 });
    expect(await cashier('pos:find-products', label('210009900350'))).toEqual({ match: 'label', products: [], number: '99' });
    // A product's own barcode comes first, even one that looks like a label.
    await main.db.runQuery('UPDATE products SET barcode = ? WHERE id = 2', [label('210001201250')]);
    expect(await cashier('pos:find-products', label('210001201250'))).toMatchObject({ products: [{ id: '2' }] });
    await admin('scale:label-remove', '21');
    expect((await cashier('scale:setup')).labels.map((one) => one.prefix)).toEqual(['22']);
  });

  it('keeps how the scale talks, only for who may change the settings', async () => {
    await start();
    await admin('scale:device-save', { port: 'COM4', label: 'USB Serial', baud: 4800, bits: 7, parity: 'even', ask: '\x05' });
    expect((await cashier('scale:setup')).device).toEqual({ port: 'COM4', label: 'USB Serial', baud: 4800, bits: 7, parity: 'even', ask: '\x05' });
    await expect(cashier('scale:device-save', null)).rejects.toThrow(/refusé/);
    await admin('scale:device-save', null);
    expect((await cashier('scale:setup')).device).toBeNull();
  });

  it('two products never share a number, and a form without the field keeps it', async () => {
    await start();
    const rice = { name: 'Riz', price: 4, family: 'Épicerie', unit: 'kg', stock: 5 };
    await expect(main.quietly(() => admin('add-product', { ...rice, scale_code: '0012' }))).rejects.toThrow('Le numéro 12 est déjà celui de « Merguez »');
    const { id } = await main.quietly(() => admin('add-product', { ...rice, scale_code: '0015' }));
    const codeOf = async () => (await main.db.getRow('SELECT scale_code FROM products WHERE id = ?', [id])).scale_code;
    expect(await codeOf()).toBe('15');
    await main.quietly(() => admin('update-product', id, { ...rice, price: 5 }));
    expect(await codeOf()).toBe('15');
    await main.quietly(() => admin('update-product', id, { ...rice, scale_code: '' }));
    expect(await codeOf()).toBeNull();
  });

  it('nothing of it without the module', async () => {
    await start({ licensedModules: ['pos-core'] });
    await main.db.runQuery("INSERT INTO settings (key, value) VALUES ('scale', ?)", [JSON.stringify({ labels: [{ prefix: '21', code: 5, value: 5, content: 'weight', decimals: 3 }] })]);
    expect(await cashier('pos:find-products', label('210001200350'))).toMatchObject({ match: 'name', products: [] });
    await expect(admin('scale:setup')).rejects.toThrow();
  });
});
