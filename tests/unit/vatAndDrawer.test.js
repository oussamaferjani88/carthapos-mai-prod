/**
 * Step 1 of the POS audit fixes (VAT, receipt, drawer), main-process side:
 *  - the client's VAT rate (app-config theme.taxRate, the editor's "TVA") becomes the
 *    shop's default rate once (sales/defaultVat.cjs), and new products get it;
 *  - add-sale accepts the template Sales page's corrected arithmetic (TTC VAT included,
 *    HT VAT added, discount off the VAT-inclusive gross: the designed checkout's own);
 *  - opening the drawer sends the ESC/POS pulse to a network receipt printer
 *    (sales/drawerKick.cjs) and logs the event only when it opened.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const net = require('net');
const path = require('path');

const { createTemplateMain, registerTemplateApp, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { configuredVatRate, ensureDefaultVatRate, vatRateIdForNewProduct } = require(path.join(ELECTRON, 'sales', 'defaultVat.cjs'));
const { KICK, kickNetworkDrawer, openDrawer } = require(path.join(ELECTRON, 'sales', 'drawerKick.cjs'));

let main;
const SENDER = { admin: 1 };
const db = () => ({ get: (sql, params) => main.db.getRow(sql, params), run: (sql, params) => main.db.runQuery(sql, params) });
const row = (sql, params) => main.db.getRow(sql, params);
const all = (sql, params) => main.db.getData(sql, params);

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  // Start from a database the seed has not touched, whatever config the test run sees.
  await main.db.runQuery("DELETE FROM settings WHERE key IN ('defaultVatSeeded', 'defaultVatRateId')");
  await main.db.runQuery('DELETE FROM vat_rates');
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

describe('configuredVatRate', () => {
  it('reads theme.taxRate (where the generator writes it); 0 is a rate; junk is none', () => {
    expect(configuredVatRate({ theme: { taxRate: 19 } })).toBe(19);
    expect(configuredVatRate({ theme: { taxRate: '7' } })).toBe(7);
    expect(configuredVatRate({ theme: { taxRate: 0 } })).toBe(0);
    expect(configuredVatRate({ taxRate: 13 })).toBe(13);
    expect(configuredVatRate({ theme: {} })).toBeNull();
    expect(configuredVatRate({ theme: { taxRate: 'abc' } })).toBeNull();
    expect(configuredVatRate({ theme: { taxRate: 150 } })).toBeNull();
    expect(configuredVatRate(null)).toBeNull();
  });
});

describe('ensureDefaultVatRate', () => {
  it('a fresh shop: creates "TVA 19 %", gives it to the products without a rate, remembers it, runs once', async () => {
    await main.db.runQuery("INSERT INTO products (id, name, price, vat_rate_id) VALUES (1, 'Café', 2.5, NULL), (2, 'Eau', 1, NULL)");
    expect(await ensureDefaultVatRate(db(), { theme: { taxRate: 19 } })).toBe('created');
    const rates = await all('SELECT id, name, rate, is_active FROM vat_rates');
    expect(rates).toEqual([{ id: expect.any(Number), name: 'TVA 19 %', rate: 19, is_active: 1 }]);
    expect(await all('SELECT vat_rate_id FROM products ORDER BY id')).toEqual([{ vat_rate_id: rates[0].id }, { vat_rate_id: rates[0].id }]);
    expect((await row("SELECT value FROM settings WHERE key = 'defaultVatRateId'")).value).toBe(String(rates[0].id));
    expect(await ensureDefaultVatRate(db(), { theme: { taxRate: 7 } })).toBe('already');
    expect(await all('SELECT rate FROM vat_rates')).toEqual([{ rate: 19 }]);
  });

  it('a shop that already sold: products keep their (missing) rate, so no price changes under an update', async () => {
    await main.db.runQuery("INSERT INTO products (id, name, price, vat_rate_id) VALUES (1, 'Café', 2.5, NULL)");
    await main.db.runQuery("INSERT INTO sales (total, payment_method) VALUES (2.5, 'cash')");
    expect(await ensureDefaultVatRate(db(), { theme: { taxRate: 19 } })).toBe('created');
    expect(await row('SELECT vat_rate_id FROM products WHERE id = 1')).toEqual({ vat_rate_id: null });
  });

  it('a shop with its own rates keeps them; the matching one becomes the default', async () => {
    await main.db.runQuery("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (5, 'Réduit', 7, 1), (6, 'Normal', 19, 1)");
    expect(await ensureDefaultVatRate(db(), { theme: { taxRate: 19 } })).toBe('kept-existing');
    expect(await all('SELECT id FROM vat_rates ORDER BY id')).toEqual([{ id: 5 }, { id: 6 }]);
    expect((await row("SELECT value FROM settings WHERE key = 'defaultVatRateId'")).value).toBe('6');
  });

  it('0 % creates nothing; no rate in the config (before activation) waits for the next start', async () => {
    expect(await ensureDefaultVatRate(db(), { theme: {} })).toBe('no-rate');
    expect(await row("SELECT value FROM settings WHERE key = 'defaultVatSeeded'")).toBeUndefined();
    expect(await ensureDefaultVatRate(db(), { theme: { taxRate: 0 } })).toBe('zero');
    expect(await all('SELECT id FROM vat_rates')).toEqual([]);
    expect((await row("SELECT value FROM settings WHERE key = 'defaultVatSeeded'")).value).toBe('1');
  });
});

describe('new products', () => {
  it('vatRateIdForNewProduct: the caller\'s rate, null = no VAT, nothing sent = the active default', async () => {
    await ensureDefaultVatRate(db(), { theme: { taxRate: 19 } });
    const id = (await row('SELECT id FROM vat_rates')).id;
    expect(await vatRateIdForNewProduct(db(), undefined)).toBe(id);
    expect(await vatRateIdForNewProduct(db(), null)).toBeNull();
    expect(await vatRateIdForNewProduct(db(), '42')).toBe(42);
    await main.db.runQuery('UPDATE vat_rates SET is_active = 0');
    expect(await vatRateIdForNewProduct(db(), undefined)).toBeNull();
  });

  it('add-product: an import (no VAT field) gets the default; the form\'s "no VAT" stays none', async () => {
    await registerTemplateApp(main);
    const admin = await main.createUser({ username: 'boss', role: 'admin' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER.admin } }, admin));
    await ensureDefaultVatRate(db(), { theme: { taxRate: 19 } });
    const rateId = (await row('SELECT id FROM vat_rates')).id;
    const perms = { canCreate: true, canUpdate: true, canDelete: true };
    await main.invoke('add-product', SENDER.admin, { name: 'Importé', price: 3, family: 'Divers' }, perms);
    await main.invoke('add-product', SENDER.admin, { name: 'Exonéré', price: 3, family: 'Divers', vat_rate_id: null }, perms);
    expect(await all('SELECT name, vat_rate_id FROM products ORDER BY id')).toEqual([
      { name: 'Importé', vat_rate_id: rateId },
      { name: 'Exonéré', vat_rate_id: null },
    ]);
  });
});

describe('add-sale: the Sales page\'s corrected VAT', () => {
  beforeEach(async () => {
    await registerTemplateApp(main);
    const cashier = await main.createUser({ username: 'kim', role: 'cashier' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: 2 } }, cashier));
    await main.db.runQuery("INSERT INTO vat_rates (id, name, rate, is_active) VALUES (1, 'TVA 19', 19, 1), (2, 'TVA 7', 7, 1)");
    await main.db.runQuery(`INSERT INTO products (id, name, price, stock, vat_rate_id, price_type, manage_stock) VALUES
      (1, 'Café', 2.5, 10, 1, 'ttc', 1), (2, 'Thé', 2, 10, 2, 'ht', 1)`);
  });

  it('TTC only: VAT is inside the price, the total is the prices less the discount', async () => {
    // 2 × 2.50 TTC 19 %, 0.50 off: total 4.50, of which VAT 0.80 × 4.5/5 = 0.72.
    const sale = await main.invoke('add-sale', 2, {
      items: [{ id: 1, quantity: 2, price: 2.5, vat_rate: 19, vat_amount: 0.8 }],
      subtotal: 5, discount: 0.5, tax: 0.72, total: 4.5, payment_method: 'cash',
    });
    expect(await row('SELECT total, tax FROM sales WHERE id = ?', [sale.id])).toEqual({ total: 4.5, tax: 0.72 });
  });

  it('TTC + HT with a 10 % discount: the designed checkout\'s figure is accepted', async () => {
    // Café 2 × 2.50 TTC (VAT 0.80 inside) + Thé 2.00 HT (+0.14) = 7.14; 10 % = 0.71; total 6.43.
    const sale = await main.invoke('add-sale', 2, {
      items: [{ id: 1, quantity: 2, price: 2.5, vat_rate: 19, vat_amount: 0.8 }, { id: 2, quantity: 1, price: 2, vat_rate: 7, vat_amount: 0.14 }],
      subtotal: 7, discount: 0.71, tax: 0.85, total: 6.43, payment_method: 'card',
    });
    expect(await row('SELECT total FROM sales WHERE id = ?', [sale.id])).toEqual({ total: 6.43 });
  });

  it('VAT added on top of a TTC price (the old overcharge) is still refused when it matches no rule', async () => {
    const outcome = await main.invoke('add-sale', 2, {
      items: [{ id: 1, quantity: 2, price: 2.5 }], subtotal: 5, discount: 0, tax: 95, total: 100, payment_method: 'cash',
    }).then(() => 'accepted', (error) => error.message);
    expect(outcome).toMatch('Vente refusée');
  });
});

describe('cash drawer', () => {
  it('openDrawer: network printer → pulse; USB/Windows → the driver; none → says so; a failure is reported', async () => {
    const kicks = [];
    const kick = async (target) => { kicks.push(target); };
    const printer = (fields) => async () => ({ connection_type: 'usb', ip_address: null, port: '9100', ...fields });
    expect(await openDrawer(printer({ connection_type: 'network_ip', ip_address: '192.168.1.50' }), kick)).toEqual({ success: true, method: 'network', message: 'Tiroir ouvert' });
    expect(kicks).toEqual([{ host: '192.168.1.50', port: '9100' }]);
    expect((await openDrawer(printer({}), kick)).method).toBe('driver');
    expect(await openDrawer(async () => undefined, kick)).toEqual(expect.objectContaining({ success: true, method: 'none' }));
    expect(await openDrawer(printer({ connection_type: 'ethernet' }), kick)).toEqual(expect.objectContaining({ success: false }));
    const failing = async () => { throw new Error('injoignable'); };
    expect(await openDrawer(printer({ connection_type: 'ethernet', ip_address: '10.0.0.9' }), failing)).toEqual({ success: false, method: 'network', message: 'injoignable' });
  });

  it('kickNetworkDrawer sends ESC p 0 25 250 over TCP', async () => {
    const received = [];
    const server = net.createServer((socket) => socket.on('data', (chunk) => received.push(...chunk)));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      await kickNetworkDrawer({ host: '127.0.0.1', port: server.address().port });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(Buffer.from(received)).toEqual(KICK);
      expect([...KICK]).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('kickNetworkDrawer rejects when nothing answers', async () => {
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    await new Promise((resolve) => server.close(resolve));
    await expect(kickNetworkDrawer({ host: '127.0.0.1', port, timeoutMs: 2000 })).rejects.toThrow();
  });

  it('hardware:openCashDrawer logs the opening only when the drawer opened', async () => {
    await registerTemplateApp(main);
    const admin = await main.createUser({ username: 'boss', role: 'admin' });
    await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER.admin } }, admin));
    const closed = net.createServer();
    await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const { port } = closed.address();
    await new Promise((resolve) => closed.close(resolve));
    await main.db.runQuery("INSERT INTO printer_configs (name, printer_type, connection_type, ip_address, port, is_default, is_enabled) VALUES ('Caisse', 'receipt', 'network_ip', '127.0.0.1', ?, 1, 1)", [String(port)]);
    const failed = await main.invoke('hardware:openCashDrawer', SENDER.admin);
    expect(failed.success).toBe(false);
    expect((await row("SELECT COUNT(*) AS n FROM cash_drawer_events WHERE action = 'drawer_open'")).n).toBe(0);
    await main.db.runQuery("UPDATE printer_configs SET connection_type = 'windows'");
    const viaDriver = await main.invoke('hardware:openCashDrawer', SENDER.admin);
    expect(viaDriver).toEqual(expect.objectContaining({ success: true, method: 'driver' }));
    expect((await row("SELECT COUNT(*) AS n FROM cash_drawer_events WHERE action = 'drawer_open'")).n).toBe(1);
  });
});
