/**
 * M6: the designed Stock page's IPC (pos-template/src/electron/handlers/ipc-pos-stock-handlers.cjs),
 * registered through the access guard as electron-modular.cjs does, on the template's
 * real schema. Lecture / Écriture on inventory; quantities move through the template's
 * own stock logic (stock/stockLevel.cjs, shared with stock:adjust) under the session
 * user's name; no price is ever taken from the renderer.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, registerTemplateApp, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));

let main;
const SENDER = { admin: 1, cashier: 2, reader: 3, clerk: 4, nobody: 99 };
const ids = {};

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  await registerTemplateApp(main);
  ids.admin = await main.createUser({ username: 'boss', role: 'admin' });
  ids.cashier = await main.createUser({ username: 'kim', role: 'cashier' }); // defaults: no inventory
  ids.reader = await main.createUser({ username: 'lea', role: 'cashier', modules: [moduleRow('inventory')] }); // Lecture only
  ids.clerk = await main.createUser({ username: 'sam', role: 'cashier', modules: [moduleRow('inventory', { read: 1, create: 1, update: 1 })] });
  for (const who of Object.keys(ids)) await main.quietly(() => sessions.startSession(main.db, { sender: { id: SENDER[who] } }, ids[who]));
  await main.db.runQuery(`INSERT INTO products (id, name, price, cost_price, category, stock, min_stock, manage_stock) VALUES
    (1, 'Café', 2.5, 0.8, 'Boissons', 10, 3, 1),
    (2, 'Thé', 2, 0.5, 'Boissons', 1, 0, 1)`);
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const outcome = (channel, sender, ...args) => main.invoke(channel, sender, ...args).then((value) => value, (error) => ({ thrown: error.message }));
const row = (sql, params) => main.db.getRow(sql, params);
const stockOf = async (id) => (await row('SELECT stock FROM products WHERE id = ?', [id])).stock;

describe('access', () => {
  const WRITES = ['pos:stock-adjust', 'pos:stock-restock', 'pos:stock-set-threshold'];
  it('no session: every channel refused', async () => {
    for (const channel of ['pos:stock-list', ...WRITES]) {
      expect([channel, (await outcome(channel, SENDER.nobody, {})).thrown]).toEqual([channel, expect.stringContaining('Non authentifié')]);
    }
  });
  it('a cashier without inventory: refused, even the list', async () => {
    for (const channel of ['pos:stock-list', ...WRITES]) {
      expect([channel, (await outcome(channel, SENDER.cashier, {})).thrown]).toEqual([channel, expect.stringContaining('Accès refusé: permission « inventory »')]);
    }
  });
  it('inventory Lecture reads but cannot change', async () => {
    expect(await main.invoke('pos:stock-list', SENDER.reader)).toHaveLength(2);
    for (const channel of WRITES) {
      expect([channel, (await outcome(channel, SENDER.reader, { productId: 1, delta: 1, threshold: 2 })).thrown]).toEqual([channel, expect.stringContaining('(Écriture) requise')]);
    }
    expect(await stockOf(1)).toBe(10);
  });
});

describe('pos:stock-list', () => {
  it('live quantities, thresholds, cents', async () => {
    const list = await main.invoke('pos:stock-list', SENDER.clerk);
    expect(list[0]).toEqual({ id: '1', name: 'Café', category: 'Boissons', stock: 10, threshold: 3, priceCents: 250, costCents: 80, manageStock: true, barcode: null });
  });
});

describe('changes', () => {
  it('adjust: +5 then −3, each a stock movement under the session user\'s name; a renderer author is ignored', async () => {
    expect(await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 1, delta: 5, user_id: ids.admin })).toEqual({ ok: true, product: expect.objectContaining({ stock: 15 }) });
    await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 1, delta: -3, reason: 'casse' });
    expect(await stockOf(1)).toBe(12);
    const moves = await main.db.getData('SELECT movement_type, quantity, stock_before, stock_after, reason, user_name FROM stock_movements ORDER BY id');
    expect(moves).toEqual([
      { movement_type: 'in', quantity: 5, stock_before: 10, stock_after: 15, reason: 'Ajustement (page Stock)', user_name: 'sam' },
      { movement_type: 'out', quantity: 3, stock_before: 15, stock_after: 12, reason: 'casse', user_name: 'sam' },
    ]);
  });

  it('adjust refusals: below zero, a fraction, zero, an unknown product; nothing moves', async () => {
    expect((await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 2, delta: -2 })).code).toBe('below-zero');
    expect((await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 1, delta: 1.5 })).code).toBe('invalid-quantity');
    expect((await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 1, delta: 0 })).code).toBe('invalid-quantity');
    expect((await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 77, delta: 1 })).code).toBe('unknown-product');
    expect((await row('SELECT COUNT(*) AS n FROM stock_movements')).n).toBe(0);
  });

  it('restock: up to 4 × the threshold; refused without a threshold; a full shelf is a no-op', async () => {
    expect(await main.invoke('pos:stock-restock', SENDER.clerk, { productId: 1 })).toEqual({ ok: true, product: expect.objectContaining({ stock: 12 }) });
    expect(await main.db.getRow("SELECT movement_type, quantity, user_name FROM stock_movements")).toEqual({ movement_type: 'in', quantity: 2, user_name: 'sam' });
    expect((await main.invoke('pos:stock-restock', SENDER.clerk, { productId: 2 })).code).toBe('no-threshold');
    expect(await main.invoke('pos:stock-restock', SENDER.clerk, { productId: 1 })).toEqual(expect.objectContaining({ ok: true, noChange: true }));
  });

  it('threshold: set, audited under the session user; refused when invalid', async () => {
    expect(await main.invoke('pos:stock-set-threshold', SENDER.clerk, { productId: 2, threshold: 4 })).toEqual({ ok: true, product: expect.objectContaining({ threshold: 4 }) });
    expect(await row("SELECT user_id, user_name, old_value, new_value FROM audit_logs WHERE action_type = 'PRODUCT_THRESHOLD'")).toEqual({ user_id: ids.clerk, user_name: 'sam', old_value: '0', new_value: '4' });
    expect((await main.invoke('pos:stock-set-threshold', SENDER.clerk, { productId: 2, threshold: -1 })).code).toBe('invalid-quantity');
    expect((await main.invoke('pos:stock-set-threshold', SENDER.clerk, { productId: 2, threshold: 2.5 })).code).toBe('invalid-quantity');
    // then the restock works
    expect((await main.invoke('pos:stock-restock', SENDER.clerk, { productId: 2 })).product.stock).toBe(16);
  });

  it('no channel takes a price: the price is untouched whatever is sent', async () => {
    await main.invoke('pos:stock-adjust', SENDER.clerk, { productId: 1, delta: 1, price: 0.01, priceCents: 1 });
    await main.invoke('pos:stock-set-threshold', SENDER.clerk, { productId: 1, threshold: 5, price: 0.01 });
    expect(await row('SELECT price, cost_price FROM products WHERE id = 1')).toEqual({ price: 2.5, cost_price: 0.8 });
  });

  it('stock:adjust (the template\'s own channel) moves stock through the same function', async () => {
    expect(await main.invoke('stock:adjust', SENDER.clerk, { product_id: 1, new_stock: 7, reason: 'inventaire' })).toEqual(expect.objectContaining({ stock_before: 10, stock_after: 7, movement_type: 'out' }));
    expect(await main.invoke('stock:adjust', SENDER.clerk, { product_id: 1, new_stock: 7 })).toEqual({ id: null, noChange: true });
  });
});
