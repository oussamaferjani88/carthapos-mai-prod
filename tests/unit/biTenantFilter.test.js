/**
 * Tenant filter of the BI copy-and-fill step (backend/utils/metabase-client.js
 * bakeTenantFilter / verifyTenantFilter, backend/utils/sql-tenant-filter.js).
 *
 * TENANT_ISOLATION_REPORT.md §3.3: the old native-SQL bake took GROUP / ORDER / LIMIT /
 * WHERE / JOIN for table aliases (invalid SQL, the «Kitchen Load by Hour» card), filtered
 * only the first FROM (a subquery or a UNION branch stayed unfiltered), skipped any SQL
 * mentioning "tenantid", and an MBQL bake with no tenant became `= null` (IS NULL rows).
 */

const { describe, it, expect } = require('@jest/globals');
const path = require('path');

const BACKEND = path.join(__dirname, '..', '..', 'backend');
const mb = require(path.join(BACKEND, 'utils', 'metabase-client.js'));
const { analyzeNativeSql } = require(path.join(BACKEND, 'utils', 'sql-tenant-filter.js'));

const T = 'cmtenantA0001';
const ctx = {
  tableTenantField: { 123: 9001, 142: 9002, 147: 9003, 160: 9004 },
  sharedTableIds: new Set([17]),
  tenantTables: new Set(['fact_sales', 'fact_kitchen_orders', 'fact_inventory', 'dim_products', 'fact_sale_items', 'dim_customers']),
  sharedTables: new Set(['dim_time']),
};
const native = (sql) => ({ database: 2, type: 'native', native: { query: sql, 'template-tags': {} } });
const bakeSql = (sql) => mb.bakeTenantFilter(native(sql), null, T, ctx).native.query;
/** Every reference to a tenant table in `sql` is wrapped for T. */
const allWrapped = (sql) => analyzeNativeSql(sql).refs
  .filter((r) => ctx.tenantTables.has(r.base))
  .every((r) => r.wrapped && r.wrappedTenant === T);

// [name, input SQL, fragments the output must still contain]
const NATIVE_CASES = [
  ['«Kitchen Load by Hour» (GROUP BY after FROM)', 'SELECT\r\n    status,\r\n    COUNT(*) AS total_orders\r\nFROM public.fact_kitchen_orders\r\nGROUP BY status\r\nORDER BY total_orders DESC;', ['GROUP BY status', 'ORDER BY total_orders DESC;', 'AS fact_kitchen_orders']],
  ['«Inventory Value» (trailing semicolon)', 'SELECT\r\n    SUM(stock * price) AS inventory_value\r\nFROM public.fact_inventory;', ['AS fact_inventory;']],
  ['ORDER BY right after the table', 'SELECT SUM(total) FROM fact_sales ORDER BY 1', ['AS fact_sales ORDER BY 1']],
  ['LIMIT right after the table', 'SELECT total FROM fact_sales LIMIT 5', ['AS fact_sales LIMIT 5']],
  ['an existing WHERE', 'SELECT * FROM fact_sales WHERE total > 0', ['AS fact_sales WHERE total > 0']],
  ['an alias', 'SELECT f.total FROM fact_sales f WHERE f.total > 0', [') f WHERE f.total > 0']],
  ['AS alias, quoted', 'SELECT "fs".total FROM "fact_sales" AS "fs"', [') AS "fs"']],
  ['JOIN … ON, LEFT JOIN to a tenant table, shared dim_time', 'SELECT s.total, t.date FROM fact_sales s JOIN dim_time t ON t.id = s."dimTimeId" LEFT JOIN dim_products p ON p.id = s."dimProductId"', ['JOIN dim_time t ON', ') p ON p.id']],
  ['comma join', 'SELECT * FROM fact_sales s, fact_inventory i', [') s,', ') i']],
  ['subquery in FROM', 'SELECT AVG(x.total) FROM (SELECT total FROM fact_sales) x', [') x']],
  ['scalar subquery in SELECT (the old bake left the outer FROM unfiltered)', 'SELECT (SELECT COUNT(*) FROM fact_inventory) AS n, SUM(total) FROM fact_sales', ['AS n, SUM(total) FROM (SELECT * FROM fact_sales']],
  ['CTE', 'WITH s AS (SELECT * FROM fact_sales) SELECT SUM(total) FROM s', ['FROM s']],
  ['two CTEs, one reading the other', 'WITH a AS (SELECT * FROM fact_sales), b AS (SELECT total FROM a) SELECT SUM(total) FROM b', ['FROM a)', 'FROM b']],
  ['UNION ALL', 'SELECT total FROM fact_sales UNION ALL SELECT price FROM fact_inventory', ['UNION ALL']],
  ['"tenantId" in the SQL (the old bake skipped it: every tenant)', 'SELECT "tenantId", SUM(total) FROM fact_sales GROUP BY "tenantId"', ['GROUP BY "tenantId"']],
  ['EXTRACT(… FROM …) is not a table', 'SELECT EXTRACT(HOUR FROM s."createdAt") AS h, COUNT(*) FROM fact_sales s GROUP BY 1', ['EXTRACT(HOUR FROM s."createdAt")']],
  ['FROM in a string and a comment', "SELECT 'FROM x' AS label -- FROM y\nFROM fact_sales", ["'FROM x'", '-- FROM y']],
  ['IS DISTINCT FROM', 'SELECT COUNT(*) FROM fact_sales WHERE "paymentMethod" IS DISTINCT FROM \'cash\'', ["IS DISTINCT FROM 'cash'"]],
];

describe('native SQL cards: tenant filter by parsing', () => {
  it.each(NATIVE_CASES)('%s', (_name, sql, fragments) => {
    const out = bakeSql(sql);
    expect(allWrapped(out)).toBe(true);
    for (const f of fragments) expect(out).toContain(f);
    expect(out).not.toMatch(/\b(GROUP|ORDER|LIMIT)\s+WHERE\b/i);
    expect(out).not.toMatch(/WHERE\s+WHERE/i);
    expect(mb.verifyTenantFilter(mb.bakeTenantFilter(native(sql), null, T, ctx), T, ctx)).toEqual([]);
  });

  it('adds the required {{tenant}} variable whose default is the tenant', () => {
    const q = mb.bakeTenantFilter(native('SELECT 1 FROM fact_sales'), null, T, ctx);
    expect(q.native.query).toContain('"tenantId" = {{tenant}}');
    expect(q.native['template-tags'].tenant).toMatchObject({ type: 'text', required: true, default: T });
  });

  it('is idempotent: baking a baked card changes nothing', () => {
    const once = mb.bakeTenantFilter(native(NATIVE_CASES[0][1]), null, T, ctx);
    expect(mb.bakeTenantFilter(once, null, T, ctx)).toBe(once);
  });

  it('refuses a card baked for another tenant', () => {
    const forB = mb.bakeTenantFilter(native('SELECT 1 FROM fact_sales'), null, 'cmtenantB0002', ctx);
    expect(() => mb.bakeTenantFilter(forB, null, T, ctx)).toThrow(/another tenant/);
  });

  it.each([
    ['an unknown table', 'SELECT * FROM secrets'],
    ['two statements', 'SELECT 1 FROM fact_sales; DELETE FROM fact_sales'],
    ['a table function', 'SELECT * FROM dblink(\'x\')'],
    ['a non-SELECT statement', 'DELETE FROM fact_sales'],
  ])('fails closed on %s', (_n, sql) => {
    expect(() => bakeSql(sql)).toThrow();
  });

  it('verify reports a card whose filter was removed or edited', () => {
    const baked = mb.bakeTenantFilter(native('SELECT SUM(total) FROM fact_sales GROUP BY 1'), null, T, ctx);
    const removed = { ...baked, native: { ...baked.native, query: 'SELECT SUM(total) FROM fact_sales GROUP BY 1' } };
    expect(mb.verifyTenantFilter(removed, T, ctx).join(' ')).toMatch(/not tenant-filtered/);
    const otherTenant = { ...baked, native: { ...baked.native, query: baked.native.query.replace(`'${T}'`, "'cmtenantB0002'") } };
    expect(mb.verifyTenantFilter(otherTenant, T, ctx).join(' ')).toMatch(/another tenant/);
    const subqueryAdded = { ...baked, native: { ...baked.native, query: `${baked.native.query} UNION ALL SELECT SUM(total) FROM fact_sales` } };
    expect(mb.verifyTenantFilter(subqueryAdded, T, ctx).length).toBeGreaterThan(0);
  });
});

describe('MBQL cards', () => {
  const mbql = (query) => ({ database: 2, type: 'query', query });

  it('adds the tenant clause, AND-ed with an existing filter', () => {
    const q = mb.bakeTenantFilter(mbql({ 'source-table': 142, aggregation: [['count']], filter: ['=', ['field', 1331, null], 1] }), null, T, ctx);
    expect(q.query.filter).toEqual(['and', ['=', ['field', 1331, null], 1], ['=', ['field', 9002, { 'base-type': 'type/Text' }], T]]);
    expect(mb.verifyTenantFilter(q, T, ctx)).toEqual([]);
  });

  it('filters joined tenant tables on their join alias, and inside source-query', () => {
    const q = mb.bakeTenantFilter(mbql({
      'source-query': { 'source-table': 123, joins: [{ 'source-table': 160, alias: 'P', condition: ['=', 1, 1] }] },
    }), null, T, ctx);
    const inner = q.query['source-query'];
    expect(JSON.stringify(inner.filter)).toContain('"join-alias":"P"');
    expect(JSON.stringify(inner.filter)).toContain('9001');
    expect(mb.verifyTenantFilter(q, T, ctx)).toEqual([]);
  });

  it('a shared table (dim_time) needs no filter; an unknown table is refused', () => {
    expect(() => mb.bakeTenantFilter(mbql({ 'source-table': 17 }), null, T, ctx)).not.toThrow();
    expect(() => mb.bakeTenantFilter(mbql({ 'source-table': 999 }), null, T, ctx)).toThrow();
  });

  it('verify rejects a tenant clause hidden under OR', () => {
    const q = mbql({ 'source-table': 123, filter: ['or', ['=', ['field', 9001, { 'base-type': 'type/Text' }], T], ['=', 1, 1]] });
    expect(mb.verifyTenantFilter(q, T, ctx).length).toBeGreaterThan(0);
  });
});

describe('a missing, empty or invalid tenant never becomes `= null`', () => {
  it.each([[undefined], [null], [''], ['   '], ["x' OR '1'='1"]])('tenant %p: bake throws', (tenant) => {
    expect(() => mb.bakeTenantFilter({ type: 'query', query: { 'source-table': 123 } }, 9001, tenant, ctx)).toThrow(/tenant/);
    expect(() => mb.bakeTenantFilter(native('SELECT 1 FROM fact_sales'), null, tenant, ctx)).toThrow(/tenant/);
  });
});
