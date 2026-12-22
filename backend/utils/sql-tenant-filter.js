/**
 * Tenant filter for Metabase NATIVE (SQL) cards, by parsing, not by regex surgery.
 *
 * The old code inserted `WHERE "tenantId" = '…'` after the first `FROM <table> [alias]` it
 * matched with a regex. That read GROUP / ORDER / LIMIT / WHERE / JOIN as table aliases
 * (invalid SQL: the «Kitchen Load by Hour» card), filtered only the first FROM (a subquery
 * or a second FROM stayed unfiltered) and skipped any SQL that mentioned "tenantid"
 * (TENANT_ISOLATION_REPORT.md §3.3).
 *
 * Here the SQL is tokenised (strings, quoted identifiers, comments, dollar quotes and
 * Metabase {{tags}} / [[optional]] blocks are opaque), every table reference after FROM
 * (including comma lists) and JOIN is found at any depth — subqueries, CTE bodies,
 * UNION branches — and each reference to a tenant table is replaced by a derived table:
 *
 *   fact_sales f   →   (SELECT * FROM fact_sales WHERE "tenantId" = 'T' AND "tenantId" = {{tenant}} /*cpos:tenant*\/) f
 *   fact_sales     →   (SELECT * FROM fact_sales WHERE "tenantId" = 'T' …) AS fact_sales
 *
 * so the rest of the query (GROUP BY, ORDER BY, LIMIT, aliases, joins) is untouched. The
 * literal is the baked tenant; `{{tenant}}` is a required Metabase text variable (default =
 * the same tenant) that the dashboard's LOCKED `tenant` parameter maps to: with any other
 * value, the AND gives no rows.
 *
 * Fail closed: a table that is neither a tenant table, a known shared table (no tenantId
 * column, e.g. dim_time) nor a CTE name, a table function, more than one statement, or a
 * statement that is not SELECT/WITH throws. `analyzeNativeSql` is also the verifier used
 * after provisioning: every tenant-table reference must be wrapped for the expected tenant.
 */

const TENANT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MARKER = '/*cpos:tenant*/';

// Words that end a table factor: never an alias.
const RESERVED = new Set(`
  all and any array as asc between both by case cast check collate column constraint create cross
  current_date current_time current_timestamp default desc distinct do else end except exists false
  fetch filter for foreign from full grant group having ilike in inner intersect into is isnull join
  lateral leading left like limit natural not notnull null offset on only or order outer over
  primary references returning right select similar some symmetric table tablesample then to
  trailing true union unique using values verbose when where window with
`.trim().split(/\s+/));

// FROM inside these functions' parentheses is not a table FROM.
const FROM_ARG_FUNCTIONS = new Set(['extract', 'substring', 'trim', 'overlay', 'position']);
// Set-returning functions that read no table.
const ALLOWED_TABLE_FUNCTIONS = new Set(['generate_series', 'unnest']);

function tokenize(sql) {
  const tokens = [];
  let i = 0;
  const n = sql.length;
  const push = (type, start, end) => tokens.push({ type, text: sql.slice(start, end), start, end });
  while (i < n) {
    const c = sql[i];
    const two = sql.slice(i, i + 2);
    if (/\s/.test(c)) { let j = i + 1; while (j < n && /\s/.test(sql[j])) j++; push('ws', i, j); i = j; continue; }
    if (two === '--') { let j = sql.indexOf('\n', i); if (j < 0) j = n; push('comment', i, j); i = j; continue; }
    if (two === '/*') { let j = sql.indexOf('*/', i + 2); if (j < 0) throw new Error('unterminated comment'); push('comment', i, j + 2); i = j + 2; continue; }
    if (two === '{{') { const j = sql.indexOf('}}', i + 2); if (j < 0) throw new Error('unterminated {{tag}}'); push('mbtag', i, j + 2); i = j + 2; continue; }
    if (two === '[[' || two === ']]') { push('mbopt', i, i + 2); i += 2; continue; }
    if (c === "'") {
      let j = i + 1;
      for (;;) { if (j >= n) throw new Error('unterminated string'); if (sql[j] === "'") { if (sql[j + 1] === "'") { j += 2; continue; } break; } j++; }
      push('string', i, j + 1); i = j + 1; continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (;;) { if (j >= n) throw new Error('unterminated quoted identifier'); if (sql[j] === '"') { if (sql[j + 1] === '"') { j += 2; continue; } break; } j++; }
      push('qident', i, j + 1); i = j + 1; continue;
    }
    if (c === '$') {
      const m = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (m) { const close = sql.indexOf(m[0], i + m[0].length); if (close < 0) throw new Error('unterminated dollar quote'); push('string', i, close + m[0].length); i = close + m[0].length; continue; }
    }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_$]/.test(sql[j])) j++; push('ident', i, j); i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i + 1; while (j < n && /[0-9.eE]/.test(sql[j])) j++; push('number', i, j); i = j; continue; }
    push('punct', i, i + 1); i += 1;
  }
  return tokens;
}

const unquote = (t) => (t.type === 'qident' ? t.text.slice(1, -1).replace(/""/g, '"') : t.text.toLowerCase());
const isKw = (t, kw) => t && t.type === 'ident' && t.text.toLowerCase() === kw;
const isP = (t, p) => t && t.type === 'punct' && t.text === p;

/**
 * Find every table reference. Returns { refs, problems, ctes } where each ref is
 * { name, parts, start, end, aliasText, wrapped, wrappedTenant, hasVariable }.
 */
function analyzeNativeSql(sql) {
  const all = tokenize(sql);
  const sig = all.filter((t) => t.type !== 'ws' && t.type !== 'comment');
  const problems = [];
  const match = (k) => { // index of the ')' matching sig[k] === '('
    let depth = 0;
    for (let j = k; j < sig.length; j++) {
      if (isP(sig[j], '(')) depth++;
      else if (isP(sig[j], ')')) { depth--; if (depth === 0) return j; }
    }
    throw new Error('unbalanced parentheses');
  };

  // Statement shape: one SELECT / WITH statement (a trailing ';' is fine).
  const first = sig.find((t) => t.type !== 'mbopt');
  if (!first || !(isKw(first, 'select') || isKw(first, 'with') || isP(first, '('))) problems.push('not a SELECT/WITH statement');
  const semi = sig.findIndex((t) => isP(t, ';'));
  if (semi >= 0 && sig.slice(semi + 1).length > 0) problems.push('more than one statement');

  // CTE names.
  const ctes = new Set();
  for (let k = 0; k < sig.length; k++) {
    if (!isKw(sig[k], 'with')) continue;
    let j = k + 1;
    if (isKw(sig[j], 'recursive')) j++;
    for (;;) {
      if (!sig[j] || (sig[j].type !== 'ident' && sig[j].type !== 'qident')) break;
      ctes.add(unquote(sig[j]));
      j++;
      if (isP(sig[j], '(')) j = match(j) + 1;
      if (!isKw(sig[j], 'as')) break;
      j++;
      if (isKw(sig[j], 'not')) j++;
      if (isKw(sig[j], 'materialized')) j++;
      if (!isP(sig[j], '(')) break;
      j = match(j) + 1;
      if (isP(sig[j], ',')) { j++; continue; }
      break;
    }
  }

  // Paren context: is a FROM at position k inside EXTRACT(… FROM …) and similar?
  const fromIsArgument = (k) => {
    let depth = 0;
    for (let j = k - 1; j >= 0; j--) {
      if (isP(sig[j], ')')) depth++;
      else if (isP(sig[j], '(')) {
        if (depth === 0) return !!(sig[j - 1] && sig[j - 1].type === 'ident' && FROM_ARG_FUNCTIONS.has(sig[j - 1].text.toLowerCase()));
        depth--;
      }
    }
    return false;
  };

  const refs = new Map();
  const parseAlias = (j) => {
    let aliasStart = null;
    if (isKw(sig[j], 'as')) { aliasStart = j; j++; if (sig[j] && (sig[j].type === 'ident' || sig[j].type === 'qident')) j++; else problems.push('AS without alias'); }
    else if (sig[j] && ((sig[j].type === 'ident' && !RESERVED.has(sig[j].text.toLowerCase())) || sig[j].type === 'qident')) { aliasStart = j; j++; }
    if (aliasStart != null && isP(sig[j], '(')) j = match(j) + 1; // column alias list
    return { next: j, aliasStart };
  };
  const parseFactor = (j) => {
    while (isKw(sig[j], 'lateral') || isKw(sig[j], 'only')) j++;
    if (isP(sig[j], '(')) { const m = match(j); return parseAlias(m + 1).next; }
    if (!sig[j] || (sig[j].type !== 'ident' && sig[j].type !== 'qident')) {
      problems.push(`unparsed table reference near "${sig[j] ? sig[j].text : 'end of query'}"`);
      return j + 1;
    }
    const startTok = j;
    const parts = [unquote(sig[j])];
    j++;
    while (isP(sig[j], '.') && sig[j + 1] && (sig[j + 1].type === 'ident' || sig[j + 1].type === 'qident')) { parts.push(unquote(sig[j + 1])); j += 2; }
    const endTok = j - 1;
    if (isP(sig[j], '(')) {
      const fn = parts[parts.length - 1];
      if (!ALLOWED_TABLE_FUNCTIONS.has(fn)) problems.push(`table function "${parts.join('.')}" is not allowed`);
      return parseAlias(match(j) + 1).next;
    }
    const { next, aliasStart } = parseAlias(j);
    const start = sig[startTok].start;
    const end = sig[endTok].end;
    // Already wrapped by us? The text after the name is the wrapper's WHERE … marker ).
    const after = sql.slice(end);
    const w = after.match(/^\s+WHERE\s+"tenantId"\s*=\s*'([^']*)'(\s+AND\s+"tenantId"\s*=\s*\{\{\s*tenant\s*\}\})?\s*\/\*cpos:tenant\*\/\s*\)/);
    const before = sql.slice(0, start);
    const wrapped = !!w && /\(\s*SELECT\s+\*\s+FROM\s+$/i.test(before);
    refs.set(startTok, {
      name: parts.join('.'),
      base: parts[parts.length - 1],
      parts,
      start,
      end,
      rawName: sql.slice(start, end),
      hasAlias: aliasStart != null,
      wrapped,
      wrappedTenant: wrapped ? w[1] : null,
      hasVariable: wrapped ? !!w[2] : false,
    });
    return next;
  };

  for (let k = 0; k < sig.length; k++) {
    if (isKw(sig[k], 'from') && !fromIsArgument(k) && !(isKw(sig[k - 1], 'distinct') && isKw(sig[k - 2], 'is'))) {
      let j = parseFactor(k + 1);
      while (isP(sig[j], ',')) j = parseFactor(j + 1);
    } else if (isKw(sig[k], 'join')) {
      parseFactor(k + 1);
    }
  }
  return { refs: [...refs.values()], problems, ctes };
}

function assertTenant(tenantId) {
  if (typeof tenantId !== 'string' || !TENANT_ID_RE.test(tenantId)) {
    throw new Error(`Refusing to bake a tenant filter for an empty or invalid tenant id (${JSON.stringify(tenantId)}).`);
  }
}

/**
 * Classify each reference: tenant table / shared table / CTE / unknown.
 * ctx: { tenantTables: Set<lowercase name>, sharedTables: Set<lowercase name> }
 */
function classify(ref, analysis, ctx) {
  const base = ref.base.toLowerCase();
  if (ref.parts.length === 1 && analysis.ctes.has(ref.base)) return 'cte';
  if (ctx.tenantTables.has(base)) return 'tenant';
  if (ctx.sharedTables.has(base)) return 'shared';
  return 'unknown';
}

function requireCtx(ctx) {
  if (!ctx || !(ctx.tenantTables instanceof Set) || !(ctx.sharedTables instanceof Set)) {
    throw new Error('Native SQL tenant filtering needs the warehouse table classification (tenantTables / sharedTables).');
  }
}

/**
 * Wrap every tenant-table reference. Returns the new SQL. Throws (fail closed) when the
 * query can't be proven filtered: unknown table, table function, several statements, a
 * reference already wrapped for ANOTHER tenant.
 */
function filterNativeSql(sql, tenantId, ctx, { withVariable = true } = {}) {
  assertTenant(tenantId);
  requireCtx(ctx);
  const analysis = analyzeNativeSql(sql);
  if (analysis.problems.length) throw new Error(`Cannot tenant-filter this SQL: ${analysis.problems.join('; ')}`);
  const edits = [];
  for (const ref of analysis.refs) {
    const kind = classify(ref, analysis, ctx);
    if (kind === 'unknown') throw new Error(`Cannot tenant-filter this SQL: unknown table "${ref.name}"`);
    if (kind !== 'tenant') continue;
    if (ref.wrapped) {
      if (ref.wrappedTenant !== tenantId) throw new Error(`SQL is already filtered for another tenant (${ref.wrappedTenant})`);
      continue;
    }
    const variable = withVariable ? ' AND "tenantId" = {{tenant}}' : '';
    const alias = ref.hasAlias ? '' : ` AS ${ref.rawName.split('.').pop()}`;
    edits.push({ start: ref.start, end: ref.end, text: `(SELECT * FROM ${ref.rawName} WHERE "tenantId" = '${tenantId}'${variable} ${MARKER})${alias}` });
  }
  let out = sql;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** Verify: every tenant-table reference is wrapped for `tenantId`. Returns problems[]. */
function verifyNativeSql(sql, tenantId, ctx, { requireVariable = true } = {}) {
  const problems = [];
  try { assertTenant(tenantId); requireCtx(ctx); } catch (e) { return [e.message]; }
  let analysis;
  try { analysis = analyzeNativeSql(sql); } catch (e) { return [`unparseable SQL: ${e.message}`]; }
  problems.push(...analysis.problems);
  for (const ref of analysis.refs) {
    const kind = classify(ref, analysis, ctx);
    if (kind === 'unknown') problems.push(`unknown table "${ref.name}"`);
    if (kind !== 'tenant') continue;
    if (!ref.wrapped) problems.push(`table "${ref.name}" is not tenant-filtered`);
    else if (ref.wrappedTenant !== tenantId) problems.push(`table "${ref.name}" is filtered for another tenant`);
    else if (requireVariable && !ref.hasVariable) problems.push(`table "${ref.name}" lacks the locked {{tenant}} variable`);
  }
  return problems;
}

module.exports = { tokenize, analyzeNativeSql, filterNativeSql, verifyNativeSql, assertTenant, TENANT_ID_RE, MARKER };
