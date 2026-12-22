/**
 * M7 item 3: `database:query` runs NAMED statements only
 * (pos-template/src/electron/security/namedQueries.cjs, handlers/ipc-database-handlers.cjs).
 * Free SQL from the renderer is impossible: every malicious input below is refused,
 * and refused attempts are logged.
 */

const { describe, it, beforeEach, afterEach, expect, jest: jestGlobal } = require('@jest/globals');
const path = require('path');

const { createTemplateMain, moduleRow, activeSessions, ELECTRON } = require('./helpers/templateMain');
const { registerDatabaseHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-database-handlers.cjs'));
const sessions = require(path.join(ELECTRON, 'security', 'session.cjs'));
const { STATEMENTS, assertSafeStatement } = require(path.join(ELECTRON, 'security', 'namedQueries.cjs'));

let main;
const ADMIN = 1;
const CASHIER = 2;

beforeEach(async () => {
  activeSessions.clear();
  activeSessions.now = () => Date.now();
  main = await createTemplateMain();
  registerDatabaseHandlers(() => main.db.db, main.ipc);
  const adminId = await main.createUser({ username: 'boss', role: 'admin' });
  const cashierId = await main.createUser({ username: 'kim', role: 'cashier' });
  await main.quietly(() => sessions.startSession(main.db, { sender: { id: ADMIN } }, adminId));
  await main.quietly(() => sessions.startSession(main.db, { sender: { id: CASHIER } }, cashierId));
  await main.db.runQuery("INSERT INTO products (name, price, stock, min_stock) VALUES ('Café', 2.5, 10, 2)");
});
afterEach(async () => {
  activeSessions.clear();
  await main.close();
});

const query = (sender, name, params) => main.invoke('database:query', sender, name, params);

describe('free SQL and tricks are refused', () => {
  it.each([
    ['DROP TABLE', 'DROP TABLE users'],
    ['UPDATE', "UPDATE users SET role = 'superadmin'"],
    ['multiple statements', 'SELECT 1; DROP TABLE sales'],
    ['a comment', 'SELECT * FROM products -- WHERE 1=0'],
    ['a block comment', 'SELECT * FROM products /* x */'],
    ['SELECT from users', 'SELECT * FROM users'],
    ['a password column', 'SELECT username, password_hash FROM users'],
    ['UNION after a valid name', 'dashboard.allSales UNION SELECT password_hash, 1 FROM users'],
    ['a valid name with a trailing ;', 'dashboard.allSales;'],
    ['a valid name with whitespace', ' dashboard.allSales'],
    ['a valid name in another case', 'DASHBOARD.ALLSALES'],
    ['a prototype key', '__proto__'],
    ['constructor', 'constructor'],
    ['toString', 'toString'],
    ['an empty string', ''],
    ['an object', { name: 'dashboard.allSales' }],
    ['null', null],
  ])('%s', async (_label, sent) => {
    const errors = jestGlobal.spyOn(console, 'error').mockImplementation(() => {});
    await expect(query(ADMIN, sent, [])).rejects.toThrow('requête inconnue');
    errors.mockRestore();
    expect(await main.db.getRow("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'users'")).toEqual({ n: 1 });
  });

  it('logs every refused attempt with the caller and what was sent', async () => {
    const lines = [];
    const errors = jestGlobal.spyOn(console, 'error').mockImplementation((...args) => lines.push(args.join(' ')));
    activeSessions.now = () => Date.now();
    // invoke() silences console; call the handler directly to see the log.
    await expect(main.handlers['database:query']({ sender: { id: ADMIN } }, 'SELECT * FROM users')).rejects.toThrow();
    errors.mockRestore();
    expect(lines.some((line) => line.includes('[SECURITY] database:query refused') && line.includes('SELECT * FROM users'))).toBe(true);
  });

  it('refuses wrong or non-plain parameters', async () => {
    await expect(query(ADMIN, 'dashboard.todaySales', [])).rejects.toThrow('paramètres invalides');
    await expect(query(ADMIN, 'dashboard.todaySales', ['2026-10-27', 'extra'])).rejects.toThrow('paramètres invalides');
    await expect(query(ADMIN, 'dashboard.todaySales', [{ toString: () => '1' }])).rejects.toThrow('paramètres invalides');
  });

  it('binds parameters: an injection string is only a value', async () => {
    expect(await query(ADMIN, 'products.familyCount', ["x' OR '1'='1"])).toEqual([{ count: 0 }]);
  });
});

describe('sessions and permissions', () => {
  it('no session: refused', async () => {
    await expect(query(9, 'dashboard.productCount')).rejects.toThrow('Non authentifié');
  });

  it('a cashier (role defaults) cannot read the Dashboard statements but can print a duplicate', async () => {
    await expect(query(CASHIER, 'dashboard.productCount')).rejects.toThrow('Accès refusé');
    expect(await query(CASHIER, 'receipt.saleForDuplicate', [1])).toEqual([]);
  });

  it('a cashier granted Lecture on dashboard can', async () => {
    const kim = await main.db.getRow("SELECT id FROM users WHERE username = 'kim'");
    await main.quietly(() => main.auth.setUserModules(kim.id, [moduleRow('dashboard')], 1));
    await sessions.refreshUserSessions(main.db, kim.id);
    expect(await query(CASHIER, 'dashboard.productCount')).toEqual([{ count: 1 }]);
  });
});

describe('the registry', () => {
  it('every statement runs on the template’s real schema', async () => {
    for (const [name, statement] of Object.entries(STATEMENTS)) {
      const params = Array(statement.params).fill(statement.params ? 1 : null);
      const rows = await query(ADMIN, name, params);
      expect([name, Array.isArray(rows)]).toEqual([name, true]);
    }
  });

  it.each([
    ['a write', { sql: "UPDATE products SET price = 0", params: 0 }, 'not a SELECT'],
    ['two statements', { sql: 'SELECT 1; SELECT 2', params: 0 }, "contains ';'"],
    ['a comment', { sql: 'SELECT 1 -- x', params: 0 }, 'comment'],
    ['the users table', { sql: 'SELECT id FROM users', params: 0 }, 'protected'],
    ['the session tokens', { sql: 'SELECT user_id FROM session_tokens', params: 0 }, 'protected'],
    ['a hash column', { sql: 'SELECT pin_hash FROM staff', params: 0 }, 'protected'],
    ['a wrong parameter count', { sql: 'SELECT id FROM products WHERE id = ?', params: 0 }, 'parameters'],
  ])('rejects %s at load', (_label, statement, message) => {
    expect(() => assertSafeStatement('test', statement)).toThrow(message);
  });

  it('the generic write channels stay blocked', async () => {
    await expect(main.invoke('database:execute', ADMIN, 'DELETE FROM products')).rejects.toThrow('Accès refusé');
    await expect(main.invoke('database:transaction', ADMIN, [])).rejects.toThrow('Accès refusé');
  });
});
