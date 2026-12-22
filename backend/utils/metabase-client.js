/**
 * Thin Metabase REST API client.
 *
 * Discovers collections and dashboards directly from Metabase so the backend
 * never hardcodes businessType -> dashboardId mappings. Session-based auth
 * (POST /api/session) using METABASE_USER / METABASE_PASSWORD. Degrades
 * gracefully (returns empty lists) when Metabase is not configured.
 */

const crypto = require('crypto');

const BASE_URL = process.env.METABASE_BASE_URL || 'http://localhost:3000';
const MB_USER = process.env.METABASE_USER || '';
const MB_PASSWORD = process.env.METABASE_PASSWORD || '';

let sessionToken = null;
let tokenExpiresAt = 0;

function isConfigured() {
  return !!(MB_USER && MB_PASSWORD);
}

async function request(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Metabase-Session'] = token;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });

  if (!res.ok) {
    const err = new Error(`Metabase API ${method} ${path} failed: ${res.status} ${res.statusText}`);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text; // a few settings come back as plain text (site-locale: fr)
  }
}

/** Any authenticated Metabase API call (used by scripts/sync-bi-masters.js). */
async function apiRequest(path, { method = 'GET', body = null } = {}) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  return request(path, { method, body, token: await getSession() });
}

async function getSession() {
  if (sessionToken && Date.now() < tokenExpiresAt) return sessionToken;
  const data = await request('/api/session', {
    method: 'POST',
    body: { username: MB_USER, password: MB_PASSWORD },
  });
  sessionToken = data.id || null;
  // Metabase sessions are long-lived; refresh after 12h to be safe.
  tokenExpiresAt = Date.now() + 12 * 60 * 60 * 1000;
  return sessionToken;
}

/**
 * List all collections. Returns [{ id, name, archived, ... }] filtered to
 * non-archived collections only.
 */
async function listCollections() {
  if (!isConfigured()) return [];
  const token = await getSession();
  const data = await request('/api/collection', { token });
  const items = Array.isArray(data) ? data : [];
  return items
    .filter((c) => c && !c.archived)
    .map((c) => ({ id: c.id, name: c.name, personal_owner_id: c.personal_owner_id || null, archived: !!c.archived }));
}

/**
 * List dashboards inside a collection. With directOnly=false it recurses into
 * nested sub-collections; Metabase returns typed items and only
 * model === 'dashboard' is kept (Questions/cards, Documentation and nested
 * collections are excluded). Dashboards found deeper in the tree are labelled
 * with their path so the admin UI can disambiguate same-named dashboards.
 * With directOnly=true only dashboards directly in the given collection are
 * returned (used to pick a master from a business-type collection).
 */
async function listDashboards(collectionId, _depth = 0, directOnly = false) {
  if (!isConfigured() || _depth > 10) return [];
  const token = await getSession();

  let items = [];
  try {
    const data = await request(`/api/collection/${collectionId}/items`, { token });
    items = Array.isArray(data) ? data : (data && data.data) || [];
  } catch (err) {
    return [];
  }

  const results = [];
  const pathNames = [];

  for (const item of items) {
    if (!item) continue;
    if (item.model === 'dashboard') {
      results.push({
        id: item.id,
        name: item.name,
        description: item.description || null,
        model: item.model,
        collectionName: item.collection?.name || pathNames.join('/') || null,
      });
    } else if (item.model === 'collection' && !directOnly) {
      const nested = await listDashboards(item.id, _depth + 1);
      for (const d of nested) {
        results.push({ ...d, collectionName: `${item.name}${d.collectionName ? '/' + d.collectionName : ''}` });
      }
    }
  }
  return results;
}

/**
 * Move a dashboard into a target collection.
 * PUT /api/dashboard/:id accepts a collection_id payload on Metabase 0.52.x.
 */
async function moveDashboard(dashboardId, collectionId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/dashboard/${dashboardId}`, {
    method: 'PUT',
    body: { collection_id: collectionId },
    token,
  });
  if (!data || !data.id) throw new Error(`Failed to move Metabase dashboard ${dashboardId}`);
  return data;
}

/**
 * Public links are never created any more (TENANT_ISOLATION_REPORT.md §5): they need no
 * sign-in and never expire. Clients see dashboards through signed embedding
 * (services/bi-embed.js). This deactivates a dashboard's existing public link, if any;
 * a 404 (no link, or sharing already disabled) is fine.
 */
async function revokePublicLink(dashboardId) {
  if (!isConfigured()) return false;
  const token = await getSession();
  try {
    await request(`/api/dashboard/${dashboardId}/public_link`, { method: 'DELETE', token });
    return true;
  } catch (err) {
    if (err.status === 404 || err.status === 400) return false;
    throw err;
  }
}

/**
 * Instance settings the BI service relies on: public sharing OFF, signed (static)
 * embedding ON. Idempotent. The embedding secret itself is set on the Metabase service
 * (MB_EMBEDDING_SECRET_KEY) and given to the backend as METABASE_EMBEDDING_SECRET_KEY.
 * On 0.52 the static-embedding toggle is `enable-embedding-static`; older versions only
 * have `enable-embedding`.
 */
async function ensureEmbeddingSettings() {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  await request('/api/setting/enable-public-sharing', { method: 'PUT', body: { value: false }, token });
  try {
    await request('/api/setting/enable-embedding-static', { method: 'PUT', body: { value: true }, token });
  } catch (err) {
    await request('/api/setting/enable-embedding', { method: 'PUT', body: { value: true }, token });
  }
}

/**
 * Publish one client dashboard for signed embedding, with the given parameters locked
 * (their values then come only from the signed token).
 */
async function enableSignedEmbedding(dashboardId, lockedSlugs) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const embeddingParams = Object.fromEntries((lockedSlugs || []).map((slug) => [slug, 'locked']));
  return request(`/api/dashboard/${dashboardId}`, {
    method: 'PUT',
    body: { enable_embedding: true, embedding_params: embeddingParams },
    token,
  });
}

/** A master template (or anything not a verified client copy) is never embeddable. */
async function disableEmbedding(dashboardId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  return request(`/api/dashboard/${dashboardId}`, { method: 'PUT', body: { enable_embedding: false }, token });
}

// ─── Provisioning helpers ──────────────────────────────────────

/**
 * Fetch a single collection by id.
 * GET /api/collection/:id returns the full collection object including
 * `location` (path of parent ids) and `parent_id`.
 */
async function getCollection(collectionId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/collection/${collectionId}`, { token });
  if (!data || data.archived) throw new Error(`Metabase collection ${collectionId} not found or archived`);
  return data;
}

/**
 * Find a collection by name, optionally constrained to a specific parent.
 * parentId null/undefined matches top-level collections (location '/');
 * otherwise matches collections whose location ends with `/{parentId}/`.
 * Returns null when no match exists (never creates).
 */
async function findCollectionByName(name, parentId = null) {
  if (!isConfigured()) return null;
  const token = await getSession();
  const data = await request('/api/collection', { token });
  const items = Array.isArray(data) ? data : [];
  const parentPath = parentId != null ? `/${parentId}/` : null;
  for (const c of items) {
    if (!c || c.archived) continue;
    if (c.name !== name) continue;
    const location = c.location || (c.parent_id == null ? '/' : `/${c.parent_id}/`);
    if (parentId == null) {
      if (location === '/' || location === '' || location === null || location === undefined) return c;
    } else if (location === parentPath || location === `/${parentId}` || location.endsWith(parentPath)) {
      return c;
    }
  }
  return null;
}

/**
 * Create a collection. parentId null creates a top-level collection.
 */
async function createCollection(name, parentId = null) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const body = { name };
  if (parentId != null) body.parent_id = parentId;
  const data = await request('/api/collection', { method: 'POST', body, token });
  return data;
}

/**
 * Find a collection by name (and parent), creating it only if missing.
 * Idempotent: never creates a duplicate (no "name 2").
 */
async function ensureCollection(name, parentId = null) {
  const existing = await findCollectionByName(name, parentId);
  if (existing) return existing;
  const created = await createCollection(name, parentId);
  if (!created || !created.id) throw new Error(`Failed to create Metabase collection "${name}"`);
  return created;
}

/**
 * Fetch a single dashboard by id, including its dashcards with card queries.
 */
async function getDashboard(dashboardId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/dashboard/${dashboardId}`, { token });
  if (!data || data.archived) throw new Error(`Metabase dashboard ${dashboardId} not found or archived`);
  return data;
}

/**
 * Deep-copy a dashboard into a target collection.
 * is_deep_copy:true creates fully independent cards (new card ids) placed in
 * the target collection — verified on v0.52.4. Returns the new dashboard.
 */
async function duplicateDashboard(dashboardId, { name, collectionId }) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/dashboard/${dashboardId}/copy`, {
    method: 'POST',
    body: { name, collection_id: collectionId, is_deep_copy: true },
    token,
  });
  if (!data || !data.id) throw new Error(`Failed to deep-copy Metabase dashboard ${dashboardId}`);
  return data;
}

/**
 * Copy a single card (saved question) into a target collection.
 * POST /api/card/:id/copy accepts an optional { name, collection_id } body.
 * Used to duplicate a nested source question (card__NN) per client so each
 * tenant gets their own independent, tenant-filtered copy instead of all
 * clients sharing one unfiltered question. Returns the new card.
 */
async function duplicateCard(cardId, { name, collectionId }) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const body = {};
  if (name) body.name = name;
  if (collectionId != null) body.collection_id = Number(collectionId);
  const data = await request(`/api/card/${cardId}/copy`, {
    method: 'POST',
    body,
    token,
  });
  if (!data || !data.id) throw new Error(`Failed to copy Metabase card ${cardId}`);
  return data;
}

/**
 * Find a dashboard by name inside a collection (direct children only).
 * Used for idempotent provisioning: retry reuses the previously created copy.
 */
async function findDashboardByName(collectionId, name) {
  if (!isConfigured()) return null;
  const token = await getSession();
  const data = await request(`/api/collection/${collectionId}/items`, { token });
  const items = Array.isArray(data) ? data : (data && data.data) || [];
  for (const item of items) {
    if (item && item.model === 'dashboard' && item.name === name && !item.archived) {
      return item;
    }
  }
  return null;
}

/**
 * Fetch a single card (includes its dataset_query).
 */
async function getCard(cardId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/card/${cardId}`, { token });
  if (!data || data.archived) throw new Error(`Metabase card ${cardId} not found or archived`);
  return data;
}

/**
 * Update a card's dataset_query. Used to bake the tenant filter into each
 * copied card so the client dashboard only ever queries that tenant's rows.
 */
async function updateCardDatasetQuery(cardId, datasetQuery) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/card/${cardId}`, {
    method: 'PUT',
    body: { dataset_query: datasetQuery },
    token,
  });
  return data;
}

/**
 * Move a card (saved question/chart) into a target collection so each client's
 * dashboard and its charts live together inside that client's own collection.
 */
async function moveCardToCollection(cardId, collectionId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/card/${cardId}`, {
    method: 'PUT',
    body: { collection_id: collectionId },
    token,
  });
  return data;
}

/**
 * Fetch database metadata and build { tableId: { tenantFieldId } } by locating
 * the field named 'tenantId' (or 'tenantid') in each table.
 */
async function tenantFieldIdByTable(databaseId) {
  if (!isConfigured()) return {};
  const token = await getSession();
  const metadata = await request(`/api/database/${databaseId}/metadata`, { token });
  const tables = (metadata && metadata.tables) || [];
  const map = {};
  for (const t of tables) {
    const fields = (t && t.fields) || [];
    const tenant = fields.find((f) => (f.name || '').toLowerCase() === 'tenantid');
    if (tenant) map[t.id] = tenant.id;
  }
  return map;
}

const { filterNativeSql, verifyNativeSql, assertTenant } = require('./sql-tenant-filter');

const TENANT_TAG = 'tenant';

/** The MBQL tenant clause for one field (optionally on a join alias). */
function tenantClause(fieldId, tenantId, joinAlias) {
  const opts = { 'base-type': 'type/Text' };
  if (joinAlias) opts['join-alias'] = joinAlias;
  return ['=', ['field', fieldId, opts], tenantId];
}

/** Top-level conjuncts of an MBQL filter (an `and` is flattened one level). */
function conjuncts(filter) {
  if (!filter) return [];
  if (Array.isArray(filter) && filter[0] === 'and') return filter.slice(1);
  return [filter];
}

function isTenantClause(clause, fieldId, tenantId, joinAlias) {
  if (!Array.isArray(clause) || clause[0] !== '=' || clause.length !== 3) return false;
  const ref = clause[1];
  if (!Array.isArray(ref) || ref[0] !== 'field' || ref[1] !== fieldId) return false;
  const alias = (ref[2] && ref[2]['join-alias']) || null;
  return alias === (joinAlias || null) && clause[2] === tenantId;
}

/**
 * Add the tenant clause(s) to one MBQL inner query (recursing into source-query).
 * Every table the query reads must be a tenant table (filtered) or a known shared table
 * (no tenantId column, e.g. dim_time); anything else throws.
 */
function bakeMbqlQuery(query, tenantId, ctx, depth = 0) {
  if (depth > 10) throw new Error('MBQL nesting too deep');
  const q = query;
  if (q['source-query']) {
    q['source-query'] = bakeMbqlQuery(q['source-query'], tenantId, ctx, depth + 1);
  } else {
    const st = q['source-table'];
    if (typeof st === 'string') throw new Error(`nested question ${st} must be duplicated per client before baking`);
    const fieldId = ctx.tableTenantField[st];
    if (fieldId == null) {
      if (!ctx.sharedTableIds.has(st)) throw new Error(`table ${st} has no tenantId field and is not a known shared table`);
    } else if (!conjuncts(q.filter).some((c) => isTenantClause(c, fieldId, tenantId))) {
      q.filter = q.filter ? ['and', q.filter, tenantClause(fieldId, tenantId)] : tenantClause(fieldId, tenantId);
    }
  }
  for (const join of q.joins || []) {
    if (join['source-query'] || typeof join['source-table'] !== 'number') throw new Error('joins on a question or a sub-query cannot be tenant-filtered');
    const jf = ctx.tableTenantField[join['source-table']];
    if (jf == null) {
      if (!ctx.sharedTableIds.has(join['source-table'])) throw new Error(`joined table ${join['source-table']} is not a known table`);
      continue;
    }
    if (!join.alias) throw new Error('a join without an alias cannot be tenant-filtered');
    if (!conjuncts(q.filter).some((c) => isTenantClause(c, jf, tenantId, join.alias))) {
      q.filter = q.filter ? ['and', q.filter, tenantClause(jf, tenantId, join.alias)] : tenantClause(jf, tenantId, join.alias);
    }
  }
  return q;
}

function verifyMbqlQuery(query, tenantId, ctx, problems, depth = 0) {
  if (depth > 10) { problems.push('MBQL nesting too deep'); return; }
  if (query['source-query']) {
    verifyMbqlQuery(query['source-query'], tenantId, ctx, problems, depth + 1);
  } else {
    const st = query['source-table'];
    if (typeof st === 'string') { problems.push(`unexpected nested question ${st}`); return; }
    const fieldId = ctx.tableTenantField[st];
    if (fieldId == null) {
      if (!ctx.sharedTableIds.has(st)) problems.push(`table ${st} is neither a tenant table nor a known shared table`);
    } else if (!conjuncts(query.filter).some((c) => isTenantClause(c, fieldId, tenantId))) {
      problems.push(`table ${st} is not filtered on tenantId = ${tenantId}`);
    }
  }
  for (const join of query.joins || []) {
    const jf = ctx.tableTenantField[join['source-table']];
    if (jf == null) {
      if (!ctx.sharedTableIds.has(join['source-table'])) problems.push(`joined table ${join['source-table']} is not a known table`);
    } else if (!conjuncts(query.filter).some((c) => isTenantClause(c, jf, tenantId, join.alias))) {
      problems.push(`joined table ${join['source-table']} is not filtered on tenantId`);
    }
  }
}

/**
 * Bake the tenant filter into a card's dataset_query. FAILS CLOSED: throws when the tenant
 * is missing/empty/invalid (the filter must never become `= null`, which Metabase reads as
 * IS NULL), or when the card cannot be proven filtered.
 *  - MBQL ('query'): `["=", [field tenantId], "<tenant>"]` AND-ed into the filter of the
 *    source table (and of every joined tenant table, and inside source-query).
 *  - Native ('native'): every tenant-table reference becomes a filtered derived table
 *    (utils/sql-tenant-filter.js), plus a required `{{tenant}}` text variable whose
 *    default is the tenant, for the dashboard's locked `tenant` parameter.
 *
 * @param {object} datasetQuery
 * @param {number|null} tenantFieldId  tenantId field of the MBQL source table (the old call
 *                                     shape; ctx.tableTenantField is used when present)
 * @param {string} tenantId
 * @param {object} ctx  { tableTenantField: {tableId: fieldId}, sharedTableIds: Set<tableId>,
 *                        tenantTables: Set<name>, sharedTables: Set<name> } (warehouseContext)
 * Returns the new dataset_query (the same object when nothing changed).
 */
function bakeTenantFilter(datasetQuery, tenantFieldId, tenantId, ctx) {
  assertTenant(tenantId);
  if (!datasetQuery) throw new Error('card has no query');
  const q = JSON.parse(JSON.stringify(datasetQuery));
  if (q.type === 'query' && q.query) {
    const c = ctx || {};
    const tableTenantField = { ...(c.tableTenantField || {}) };
    const st = q.query['source-table'];
    if (tenantFieldId != null && typeof st === 'number' && tableTenantField[st] == null) tableTenantField[st] = tenantFieldId;
    q.query = bakeMbqlQuery(q.query, tenantId, { ...c, tableTenantField, sharedTableIds: c.sharedTableIds || new Set() });
  } else if (q.type === 'native' && q.native && typeof q.native.query === 'string') {
    q.native.query = filterNativeSql(q.native.query, tenantId, ctx, { withVariable: true });
    const tags = { ...(q.native['template-tags'] || {}) };
    const existing = tags[TENANT_TAG];
    if (existing && existing.type !== 'text') throw new Error('the {{tenant}} variable exists with another type');
    tags[TENANT_TAG] = {
      id: (existing && existing.id) || crypto.randomUUID(),
      name: TENANT_TAG,
      'display-name': 'Tenant',
      type: 'text',
      required: true,
      default: tenantId,
    };
    q.native['template-tags'] = tags;
  } else {
    throw new Error(`card query type "${q.type}" cannot be tenant-filtered`);
  }
  return JSON.stringify(q) === JSON.stringify(datasetQuery) ? datasetQuery : q;
}

/** Problems that keep a card's query from being tenant-filtered for `tenantId` ([] = ok). */
function verifyTenantFilter(datasetQuery, tenantId, ctx) {
  const problems = [];
  try { assertTenant(tenantId); } catch (e) { return [e.message]; }
  if (!datasetQuery) return ['card has no query'];
  if (datasetQuery.type === 'query' && datasetQuery.query) {
    verifyMbqlQuery(datasetQuery.query, tenantId, { tableTenantField: {}, sharedTableIds: new Set(), ...ctx }, problems);
  } else if (datasetQuery.type === 'native' && datasetQuery.native) {
    problems.push(...verifyNativeSql(datasetQuery.native.query || '', tenantId, ctx, { requireVariable: true }));
    const tag = (datasetQuery.native['template-tags'] || {})[TENANT_TAG];
    if (!tag || tag.type !== 'text' || tag.required !== true || tag.default !== tenantId) problems.push('the {{tenant}} variable is missing or not locked to the tenant');
  } else {
    problems.push(`query type "${datasetQuery.type}" cannot be verified`);
  }
  return problems;
}

/**
 * Warehouse classification for baking/verifying, from GET /api/database/:id/metadata:
 * tables with a `tenantId` field are tenant tables; tables named in `sharedTableNames`
 * (default: dim_time) are shared; every other table is unknown and refused.
 */
async function warehouseContext(databaseId, sharedTableNames = ['dim_time']) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const metadata = await request(`/api/database/${databaseId}/metadata`, { token });
  const shared = new Set(sharedTableNames.map((n) => n.toLowerCase()));
  const ctx = { tableTenantField: {}, sharedTableIds: new Set(), tenantTables: new Set(), sharedTables: new Set(), tableNames: {} };
  for (const t of (metadata && metadata.tables) || []) {
    const name = String(t.name || '').toLowerCase();
    ctx.tableNames[t.id] = name;
    const tenant = (t.fields || []).find((f) => (f.name || '').toLowerCase() === 'tenantid');
    if (tenant) { ctx.tableTenantField[t.id] = tenant.id; ctx.tenantTables.add(name); }
    else if (shared.has(name)) { ctx.sharedTableIds.add(t.id); ctx.sharedTables.add(name); }
  }
  return ctx;
}

async function updateDashboard(dashboardId, body) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  return request(`/api/dashboard/${dashboardId}`, { method: 'PUT', body, token });
}

/** Archive then delete (Metabase deletes only archived items). Missing is fine. */
async function deleteDashboard(dashboardId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  try { await request(`/api/dashboard/${dashboardId}`, { method: 'PUT', body: { archived: true }, token }); } catch (err) { if (err.status === 404) return; throw err; }
  try { await request(`/api/dashboard/${dashboardId}`, { method: 'DELETE', token }); } catch (err) { if (err.status !== 404) throw err; }
}

async function deleteCard(cardId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  try { await request(`/api/card/${cardId}`, { method: 'PUT', body: { archived: true }, token }); } catch (err) { if (err.status === 404) return; throw err; }
  try { await request(`/api/card/${cardId}`, { method: 'DELETE', token }); } catch (err) { if (err.status !== 404) throw err; }
}

/** Archive a collection when it holds nothing any more. */
async function archiveCollectionIfEmpty(collectionId) {
  if (!isConfigured()) throw new Error('Metabase is not configured');
  const token = await getSession();
  const data = await request(`/api/collection/${collectionId}/items`, { token });
  const items = Array.isArray(data) ? data : (data && data.data) || [];
  if (items.filter((i) => i && !i.archived).length > 0) return false;
  await request(`/api/collection/${collectionId}`, { method: 'PUT', body: { archived: true }, token });
  return true;
}

module.exports = {
  isConfigured,
  apiRequest,
  listCollections,
  listDashboards,
  revokePublicLink,
  ensureEmbeddingSettings,
  enableSignedEmbedding,
  disableEmbedding,
  getSession,
  getCollection,
  findCollectionByName,
  createCollection,
  ensureCollection,
  getDashboard,
  moveDashboard,
  duplicateDashboard,
  duplicateCard,
  findDashboardByName,
  getCard,
  updateCardDatasetQuery,
  moveCardToCollection,
  tenantFieldIdByTable,
  bakeTenantFilter,
  verifyTenantFilter,
  warehouseContext,
  updateDashboard,
  deleteDashboard,
  deleteCard,
  archiveCollectionIfEmpty,
  TENANT_TAG,
};
