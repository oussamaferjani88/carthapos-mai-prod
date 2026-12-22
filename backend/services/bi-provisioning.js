/**
 * BI dashboard provisioning service.
 *
 * Turns a business-type master dashboard into a client-specific Metabase
 * dashboard bound to one tenant, organized under the business-type collection:
 *   1. Resolves the business-type collection (admin-selected, or the collection
 *      that contains the master dashboard, or the registry name mapping).
 *   2. Ensures the fixed "client's dashboard" collection INSIDE the business-type
 *      collection, then a per-client sub-collection "{client}_{type}_{business} (<clientId>)".
 *   3. Deep-copies the master into it (independent cards), versioned _v2/_v3/... per row.
 *      Cards of modules the client's licence does not have are taken off the copy
 *      (bi-masters/cardModules.js): no supplier purchases without the suppliers module.
 *   4. Bakes the tenant filter into every card, fail-closed (metabase-client
 *      bakeTenantFilter: MBQL clause; native SQL parsed, every tenant table wrapped).
 *   5. Adds the dashboard parameter `tenant`, maps it to every card and LOCKS it for signed
 *      embedding (its value comes only from the backend-signed token).
 *   6. Re-reads the copy from Metabase and VERIFIES every card, mapping and setting. Any
 *      problem: the copy made by this run is deleted, the error says why.
 *
 * The tenant is always the BiDashboard row's clientId. Re-provisioning the same row reuses
 * its copy (saved id, or the row marker in the copy's description) and re-verifies it.
 * The master's queries are never modified; its public link is revoked and its embedding
 * disabled, because it shows every tenant's rows (TENANT_ISOLATION_REPORT.md §5).
 */

const metabaseClient = require('../utils/metabase-client');
const { assertTenant } = require('../utils/sql-tenant-filter');
const moduleCatalog = require('../utils/moduleCatalog');
const { dashcardsForModules } = require('../bi-masters/cardModules');

// Fallback name mapping businessType → Metabase business-type collection name.
// Only used when the master dashboard does not exist in Metabase yet (so its
// containing collection cannot be discovered) — used to locate the namespace
// for the admin flow and to give clear errors.
const BUSINESS_COLLECTIONS = {
  restaurant: 'Restaurant',
  'fast-food': 'Fast-food',
  cafe: 'Cafe',
  bakery: 'Boulangerie',
  retail: 'Retail',
  pharmacy: 'Pharmacy',
  beauty: 'Beauty',
  salon: 'Salon',
  hotel: 'Hotel',
};

/**
 * Resolve the business-type Metabase collection for a template.
 *
 * Priority:
 *   1. admin-selected businessCollectionId (from the admin UI),
 *   2. the collection that directly contains the registered master dashboard
 *      (self-healing: business collection == master's home),
 *   3. the registry name mapping (BUSINESS_COLLECTIONS) — only when the master
 *      does not exist in Metabase yet.
 *
 * Returns null when no business collection can be resolved.
 */
async function resolveBusinessCollection({ businessCollectionId, masterId, businessType }) {
  if (businessCollectionId != null) {
    const coll = await metabaseClient.getCollection(Number(businessCollectionId));
    return { collectionId: coll.id, collectionName: coll.name, source: 'admin' };
  }
  if (masterId != null) {
    try {
      const master = await metabaseClient.getDashboard(Number(masterId));
      if (master && master.collection_id != null) {
        const coll = await metabaseClient.getCollection(master.collection_id);
        return { collectionId: coll.id, collectionName: coll.name, source: 'master' };
      }
    } catch (err) {
      // master does not exist (placeholder) — fall through to name mapping.
    }
  }
  const fallbackName = BUSINESS_COLLECTIONS[businessType];
  if (fallbackName) {
    const coll = await metabaseClient.findCollectionByName(fallbackName, null);
    if (coll) return { collectionId: coll.id, collectionName: coll.name, source: 'name' };
  }
  return null;
}

/**
 * Resolve the canonical business/client name used for the collection name.
 * Priority: linked request businessName → CarthaPOS client name → clientId.
 * Never invents a new identifier.
 */
async function resolveBusinessName(prisma, dashboard) {
  if (dashboard.request && dashboard.request.businessName) {
    return dashboard.request.businessName;
  }
  if (dashboard.client && dashboard.client.name) {
    return dashboard.client.name;
  }
  return dashboard.clientId;
}

/**
 * Resolve the structured identity of a client dashboard:
 *   clientName   — resolved CarthaPOS client name (client.name → clientId)
 *   businessName — resolved business/business name (request.businessName → client.name → clientId)
 *   businessType — the dashboard business type
 */
async function resolveClientDashboardIdentity(prisma, dashboard) {
  const clientName = (dashboard.client && dashboard.client.name) || dashboard.clientId;
  let businessName;
  if (dashboard.upload && dashboard.upload.businessName) {
    // The business name detected from the exported ZIP metadata.json is the
    // most authoritative (what the client actually named their business).
    businessName = dashboard.upload.businessName;
  } else if (dashboard.request && dashboard.request.businessName) {
    businessName = dashboard.request.businessName;
  } else if (dashboard.client && dashboard.client.name) {
    businessName = dashboard.client.name;
  } else {
    businessName = dashboard.clientId;
  }
  return {
    clientName,
    businessName,
    businessType: dashboard.businessType || 'unknown',
  };
}

/**
 * Build the display name for a client's Metabase dashboard + collection:
 *   "{clientName}_{businessType}_{businessName}"
 * e.g. "Wess Tekbes_restaurant_Wess Tekbes".
 */
function buildClientDashboardName(identity) {
  const {
    clientName = '',
    businessType = '',
    businessName = '',
  } = identity || {};
  return [clientName, businessType, businessName]
    .map((part) => String(part).trim())
    .filter(Boolean)
    .join('_');
}

// Matches "{baseName}" (v1, no suffix) or "{baseName}_v{2..}": returns the
// version number for a name that starts with the base, else 0 (not a match).
function versionOfDashboardName(name, baseName) {
  if (!name) return 0;
  if (name === baseName) return 1;
  const re = new RegExp(`^${escapeRegExp(baseName)}_v(\\d+)$`);
  const m = name.match(re);
  if (!m) return 0;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n >= 2 ? n : 0;
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Given the dashboards already present in a client's collection, compute the
 * versioned dashboard name to use for a fresh copy:
 *   baseName            → first occurrence
 *   baseName_v2/_v3/... → subsequent occurrences (highest existing + 1)
 *   excludedIds         → dashboards already owned by this BiDashboard row are
 *                         ignored so re-provisioning the same row stays idempotent.
 */
function resolveVersionedDashboardName(existingDashboards, baseName, excludedIds) {
  const excluded = new Set((excludedIds || []).map((id) => String(id)));
  let maxVersion = 0;
  for (const d of existingDashboards) {
    if (excluded.has(String(d.id))) continue;
    const v = versionOfDashboardName(d.name, baseName);
    if (v > maxVersion) maxVersion = v;
  }
  return maxVersion >= 1 ? `${baseName}_v${maxVersion + 1}` : baseName;
}

/**
 * The modules of the client's till: those of the dashboard's licence (or its request's), else
 * of the client's valid licences together. Without any licence, the business type's usual ones.
 */
async function clientModules(prisma, dashboard) {
  const licenseId = dashboard.licenseId || (dashboard.request && dashboard.request.licenseId) || null;
  const licenses = await prisma.license.findMany({
    where: licenseId ? { id: licenseId } : { clientId: dashboard.clientId, status: { notIn: ['REVOKED', 'REPLACED'] } },
    select: { modules: { where: { isEnabled: true }, select: { module: { select: { name: true } } } } },
  });
  const names = licenses.flatMap((l) => l.modules.map((m) => moduleCatalog.normalizeModuleId(m.module.name))).filter(Boolean);
  return names.length ? [...new Set(names)] : moduleCatalog.sectorPreset(dashboard.businessType);
}

/** A dashcard as Metabase's update wants it back. */
const dashcardBody = (dc, parameterMappings = dc.parameter_mappings || []) => ({
  id: dc.id,
  card_id: dc.card_id,
  dashboard_tab_id: dc.dashboard_tab_id,
  row: dc.row,
  col: dc.col,
  size_x: dc.size_x,
  size_y: dc.size_y,
  series: (dc.series || []).map((s) => ({ id: s.id })),
  visualization_settings: dc.visualization_settings || {},
  parameter_mappings: parameterMappings,
});

// The dashboard parameter that carries the tenant into every card, LOCKED in signed
// embedding (services/bi-embed.js signs its value).
const TENANT_PARAMETER = { id: 'cpos_tenant', name: 'Tenant', slug: 'tenant', type: 'string/=', sectionId: 'string' };

// One provisioning at a time per BiDashboard row (double click, concurrent publish).
const inFlight = new Map();

class ProvisioningVerificationError extends Error {
  constructor(problems) {
    super(`Tenant restriction could not be verified on the client copy: ${problems.slice(0, 8).join('; ')}${problems.length > 8 ? ` (+${problems.length - 8} more)` : ''}`);
    this.name = 'ProvisioningVerificationError';
    this.problems = problems;
    this.status = 422;
    this.provisioningFailed = true;
  }
}

const markerFor = (dashboardRowId) => `[cpos:biDashboard=${dashboardRowId}]`;

/**
 * Provision a client-specific Metabase dashboard from the registered template, and VERIFY
 * it before returning. Fail closed: if any card or the tenant parameter cannot be proven
 * restricted to this client, a copy made by this run is deleted (dashboard, its cards,
 * nested copies, the empty per-client collection) and a reused copy is un-embedded; the
 * error has `provisioningFailed = true`.
 *
 * The tenant is ALWAYS the BiDashboard row's own clientId (never a request field).
 * Idempotent per row: the copy saved on the row, or one carrying the row's marker in its
 * description (a crash between copy and save), is reused and re-verified.
 */
async function provisionClientDashboard(opts) {
  const key = opts && opts.dashboard && opts.dashboard.id;
  if (key && inFlight.has(key)) {
    const err = new Error('Provisioning is already running for this dashboard.');
    err.status = 409;
    throw err;
  }
  const run = provisionClientDashboardUnlocked(opts);
  if (key) inFlight.set(key, run);
  try {
    return await run;
  } finally {
    if (key) inFlight.delete(key);
  }
}

async function provisionClientDashboardUnlocked({
  prisma,
  dashboard,
  template,
  masterDashboardId,
  businessCollectionId,
  businessName,
}) {
  if (!metabaseClient.isConfigured()) {
    throw new Error('Metabase is not configured (METABASE_USER/METABASE_PASSWORD missing).');
  }
  if (!template || template.metabaseDashboardId == null) {
    throw new Error(`No Metabase master template registered for businessType "${dashboard.businessType}".`);
  }
  const tenant = dashboard.clientId;
  assertTenant(tenant);

  const masterId = Number(masterDashboardId != null ? masterDashboardId : template.metabaseDashboardId);
  const identity = await resolveClientDashboardIdentity(prisma, dashboard);
  if (businessName) identity.businessName = businessName;
  const baseName = buildClientDashboardName(identity);
  const marker = markerFor(dashboard.id);

  // 1. Master template must exist; it is never embeddable or publicly shared.
  let master;
  try {
    master = await metabaseClient.getDashboard(masterId);
  } catch (err) {
    throw new Error(
      `No master dashboard template is configured for this business type. ` +
        `Master Metabase dashboard ${masterId} not found for "${template.businessType}".`
    );
  }
  await metabaseClient.ensureEmbeddingSettings();
  await metabaseClient.revokePublicLink(master.id);
  if (master.enable_embedding) await metabaseClient.disableEmbedding(master.id);

  // 2. Collections: business type → "client's dashboard" → this client's own collection.
  //    The client id is part of the name, so two clients with the same names never share.
  const businessCollection = await resolveBusinessCollection({
    businessCollectionId,
    masterId: master.id,
    businessType: template.businessType,
  });
  if (!businessCollection) {
    throw new Error(
      `No master dashboard template is configured for this business type. ` +
        `Could not resolve the business-type Metabase collection for "${template.businessType}".`
    );
  }
  const CLIENT_COLLECTION_NAME = "client's dashboard";
  const clientCollection = await metabaseClient.ensureCollection(CLIENT_COLLECTION_NAME, businessCollection.collectionId);
  const perClientCollection = await metabaseClient.ensureCollection(`${baseName} (${tenant})`, clientCollection.id);
  const containerCollectionId = perClientCollection.id;

  // 3. Reuse this row's copy (saved id, or the row's marker), else deep-copy the master.
  const dashboardsInCollection = await metabaseClient.listDashboards(containerCollectionId, 0, true);
  let provisioned = null;
  let reused = false;
  if (dashboard.metabaseDashboardId != null) {
    try {
      const existing = await metabaseClient.getDashboard(Number(dashboard.metabaseDashboardId));
      if (existing && String(existing.collection_id) === String(containerCollectionId)) { provisioned = existing; reused = true; }
    } catch (err) {
      // Stale reference (archived/deleted) — fall through.
    }
  }
  if (!provisioned) {
    const byMarker = dashboardsInCollection.find((d) => d && d.description && d.description.includes(marker));
    if (byMarker) { provisioned = await metabaseClient.getDashboard(byMarker.id); reused = true; }
  }
  const createdCardIds = [];
  if (!provisioned) {
    const dashboardName = resolveVersionedDashboardName(dashboardsInCollection, baseName, []);
    const created = await metabaseClient.duplicateDashboard(master.id, { name: dashboardName, collectionId: containerCollectionId });
    await metabaseClient.updateDashboard(created.id, { description: `${master.description ? `${master.description}\n\n` : ''}${marker}` });
    provisioned = await metabaseClient.getDashboard(created.id);
    for (const dc of provisioned.dashcards || []) {
      if (dc.card && dc.card.id != null) createdCardIds.push(dc.card.id);
      for (const s of dc.series || []) if (s && s.id != null) createdCardIds.push(s.id);
    }
  }

  const nestedCardMemo = new Map();
  try {
    // The cards of modules this client does not have leave the copy before anything else.
    const modules = await clientModules(prisma, dashboard);
    const { dashcards: shown, dropped } = dashcardsForModules(provisioned.dashcards || [], modules);
    if (dropped.length) {
      await metabaseClient.updateDashboard(provisioned.id, { dashcards: shown.map((dc) => dashcardBody(dc)) });
      for (const dc of dropped) await metabaseClient.deleteCard(dc.card.id);
      provisioned = await metabaseClient.getDashboard(provisioned.id);
    }

    // 4. Bake every card (dashcard cards and multi-series cards).
    const databaseId = firstCardDatabase(provisioned) || firstCardDatabase(master) || Number(process.env.METABASE_DATABASE_ID);
    const ctx = await metabaseClient.warehouseContext(databaseId);
    let cardCount = 0;
    const cardsToBake = [];
    for (const dc of provisioned.dashcards || []) {
      if (dc.card && dc.card.id != null) cardsToBake.push(dc.card.id);
      for (const s of dc.series || []) if (s && s.id != null) cardsToBake.push(s.id);
    }
    for (const cardId of cardsToBake) {
      const card = await metabaseClient.getCard(cardId);
      if (String(card.collection_id) !== String(containerCollectionId)) {
        await metabaseClient.moveCardToCollection(cardId, containerCollectionId);
      }
      const dq = card.dataset_query;
      const nestedId = nestedSourceCardId(dq);
      let baked;
      if (nestedId != null) {
        const perClientCardId = await ensureNestedCard({ originalCardId: nestedId, tenant, ctx, containerCollectionId, memo: nestedCardMemo, depth: 0 });
        baked = JSON.parse(JSON.stringify(dq));
        baked.query['source-table'] = `card__${perClientCardId}`;
      } else {
        baked = metabaseClient.bakeTenantFilter(dq, null, tenant, ctx);
      }
      if (JSON.stringify(baked) !== JSON.stringify(dq)) {
        await metabaseClient.updateCardDatasetQuery(cardId, baked);
        cardCount += 1;
      }
    }

    // 5. The tenant dashboard parameter, mapped to every card, locked for signed embedding.
    const fresh = await metabaseClient.getDashboard(provisioned.id);
    const parameters = (fresh.parameters || []).filter((p) => p.slug !== TENANT_PARAMETER.slug && p.id !== TENANT_PARAMETER.id);
    parameters.push({ ...TENANT_PARAMETER });
    const dashcards = [];
    for (const dc of fresh.dashcards || []) {
      const mappings = (dc.parameter_mappings || []).filter((m) => m.parameter_id !== TENANT_PARAMETER.id);
      const cardIds = [];
      if (dc.card && dc.card.id != null) cardIds.push(dc.card.id);
      for (const s of dc.series || []) if (s && s.id != null) cardIds.push(s.id);
      for (const cid of cardIds) {
        const card = await metabaseClient.getCard(cid);
        const target = tenantTarget(card.dataset_query, ctx);
        if (target) mappings.push({ parameter_id: TENANT_PARAMETER.id, card_id: cid, target });
      }
      dashcards.push(dashcardBody(dc, mappings));
    }
    await metabaseClient.updateDashboard(provisioned.id, { parameters, dashcards });
    await metabaseClient.enableSignedEmbedding(provisioned.id, [TENANT_PARAMETER.slug]);
    await metabaseClient.revokePublicLink(provisioned.id);

    // 6. Re-read everything from Metabase and verify. Nothing unverified is ever returned.
    const problems = await verifyClientDashboard(provisioned.id, tenant, ctx);
    if (problems.length) throw new ProvisioningVerificationError(problems);

    const final = await metabaseClient.getDashboard(provisioned.id);
    return {
      metabaseDashboardId: final.id,
      collectionId: containerCollectionId,
      collectionName: perClientCollection.name,
      businessCollectionId: businessCollection.collectionId,
      businessCollectionName: businessCollection.collectionName,
      cardCount,
      reused,
      verified: true,
      businessName: baseName,
      dashboardName: final.name,
      clientName: identity.clientName,
      businessType: identity.businessType,
    };
  } catch (err) {
    // Fail closed: never leave an unverified copy reachable.
    if (!reused) {
      await cleanupCopy(provisioned.id, [...createdCardIds, ...nestedCardMemo.values()], containerCollectionId);
    } else {
      try { await metabaseClient.disableEmbedding(provisioned.id); } catch (e) { /* best effort */ }
      for (const id of nestedCardMemo.values()) { try { await metabaseClient.deleteCard(id); } catch (e) { /* best effort */ } }
    }
    err.provisioningFailed = true;
    throw err;
  }
}

async function cleanupCopy(dashboardId, cardIds, collectionId) {
  try { await metabaseClient.deleteDashboard(dashboardId); } catch (e) { console.error(`[PROVISION] cleanup: dashboard ${dashboardId}: ${e.message}`); }
  for (const id of new Set(cardIds)) {
    try { await metabaseClient.deleteCard(id); } catch (e) { console.error(`[PROVISION] cleanup: card ${id}: ${e.message}`); }
  }
  try { await metabaseClient.archiveCollectionIfEmpty(collectionId); } catch (e) { /* best effort */ }
}

/** The parameter-mapping target that carries the tenant into one card, or null if the card reads no tenant table. */
function tenantTarget(dq, ctx) {
  if (!dq) return null;
  if (dq.type === 'native') return ['variable', ['template-tag', metabaseClient.TENANT_TAG]];
  if (dq.type !== 'query' || !dq.query) return null;
  let q = dq.query;
  while (q['source-query']) q = q['source-query'];
  const st = q['source-table'];
  if (typeof st === 'string') return ['dimension', ['field', 'tenantId', { 'base-type': 'type/Text' }]];
  const fid = ctx.tableTenantField[st];
  return fid != null ? ['dimension', ['field', fid, { 'base-type': 'type/Text' }]] : null;
}

/**
 * Re-read a client copy from Metabase and list every reason it is not provably restricted
 * to `tenant`: a card query (MBQL or native, including nested source questions) without
 * the tenant filter, a card not mapped to the locked tenant parameter, the parameter
 * missing or not locked, embedding off, or a public link. [] = verified.
 */
async function verifyClientDashboard(dashboardId, tenant, ctx) {
  const problems = [];
  const d = await metabaseClient.getDashboard(dashboardId);
  const param = (d.parameters || []).find((p) => p.slug === TENANT_PARAMETER.slug);
  if (!param) problems.push('no tenant dashboard parameter');
  if (!d.enable_embedding) problems.push('signed embedding is not enabled on the copy');
  if (!d.embedding_params || d.embedding_params[TENANT_PARAMETER.slug] !== 'locked') problems.push('the tenant parameter is not locked');
  if (d.public_uuid) problems.push('the copy has a public link');
  let cards = 0;
  for (const dc of d.dashcards || []) {
    const ids = [];
    if (dc.card && dc.card.id != null) ids.push(dc.card.id);
    for (const s of dc.series || []) if (s && s.id != null) ids.push(s.id);
    for (const cid of ids) {
      cards += 1;
      const card = await metabaseClient.getCard(cid);
      const label = `card ${cid} "${card.name}"`;
      if (String(card.collection_id) !== String(d.collection_id)) problems.push(`${label} is outside the client collection`);
      await verifyCardChain(card, tenant, ctx, problems, label, 0);
      const target = tenantTarget(card.dataset_query, ctx);
      if (target) {
        const mapped = (dc.parameter_mappings || []).some((m) => param && m.parameter_id === param.id && m.card_id === cid && JSON.stringify(m.target) === JSON.stringify(target));
        if (!mapped) problems.push(`${label} is not mapped to the locked tenant parameter`);
      }
    }
  }
  if (cards === 0) problems.push('the copy has no cards');
  return problems;
}

async function verifyCardChain(card, tenant, ctx, problems, label, depth) {
  if (depth > 10) { problems.push(`${label}: nesting too deep`); return; }
  const dq = card.dataset_query;
  const nestedId = nestedSourceCardId(dq);
  if (nestedId != null) {
    const inner = await metabaseClient.getCard(nestedId);
    if (!inner.name || !String(inner.name).includes(`(${tenant})`)) problems.push(`${label}: nested question ${nestedId} is not this client's copy`);
    await verifyCardChain(inner, tenant, ctx, problems, `${label} → card ${nestedId}`, depth + 1);
    return;
  }
  for (const p of metabaseClient.verifyTenantFilter(dq, tenant, ctx)) problems.push(`${label}: ${p}`);
}

/**
 * Return the `database` id referenced by the first query card of a dashboard,
 * used to look up tenantId field ids for filter baking.
 */
function firstCardDatabase(dashboard) {
  for (const dashcard of (dashboard.dashcards || [])) {
    const card = dashcard.card || dashcard;
    const dq = card && card.dataset_query;
    if (dq && dq.database != null) return dq.database;
  }
  return null;
}

/**
 * Is `datasetQuery` a reference to another saved question via the card__NN
 * ("question based on a saved question") pattern? Returns the referenced card
 * id (a number) when the MBQL source-table is the STRING "card__NN", else null.
 */
function nestedSourceCardId(datasetQuery) {
  if (!datasetQuery || datasetQuery.type !== 'query' || !datasetQuery.query) return null;
  const st = datasetQuery.query['source-table'];
  if (typeof st !== 'string') return null;
  const m = st.match(/^card__(\d+)$/);
  return m ? Number(m[1]) : null;
}

/**
 * Duplicate a shared nested source question (card__NN) per tenant and bake the
 * tenant filter into the copy, recursively following any further nesting until
 * a real data card (native SQL or MBQL against an actual table) is reached.
 *
 * The memo (per provisionClientDashboard run) guarantees each shared original
 * card is duplicated at most once per client, so multiple wrapper cards that
 * reference the same card__NN all share the same per-client copy.
 *
 * @param {object} opts.originalCardId  shared nested question id to duplicate
 * @returns {Promise<number>} the per-client (tenant-filtered) copy's card id
 */
async function ensureNestedCard({ originalCardId, tenant, ctx, containerCollectionId, memo, depth }) {
  if (depth > 10) {
    throw new Error(`Nested card nesting too deep while provisioning card ${originalCardId}`);
  }
  if (memo.has(originalCardId)) return memo.get(originalCardId);

  const src = await metabaseClient.getCard(originalCardId);
  const srcQuery = src.dataset_query;
  const innerRef = nestedSourceCardId(srcQuery);

  let bakedQuery;
  if (innerRef != null) {
    const innerCopyId = await ensureNestedCard({ originalCardId: innerRef, tenant, ctx, containerCollectionId, memo, depth: depth + 1 });
    bakedQuery = JSON.parse(JSON.stringify(srcQuery));
    bakedQuery.query['source-table'] = `card__${innerCopyId}`;
  } else {
    // Real data card: fail-closed bake (throws when it cannot be filtered).
    bakedQuery = metabaseClient.bakeTenantFilter(srcQuery, null, tenant, ctx);
  }

  // Copy the shared question into this client's collection (independent card), then
  // persist the (recursively) tenant-baked query onto the copy.
  const copy = await metabaseClient.duplicateCard(originalCardId, {
    collectionId: containerCollectionId,
    name: `${src.name || `question_${originalCardId}`} (${tenant})`,
  });
  memo.set(originalCardId, copy.id);
  if (JSON.stringify(bakedQuery) !== JSON.stringify(srcQuery)) {
    await metabaseClient.updateCardDatasetQuery(copy.id, bakedQuery);
  }
  return copy.id;
}

module.exports = {
  provisionClientDashboard,
  verifyClientDashboard,
  ProvisioningVerificationError,
  TENANT_PARAMETER,
  resolveBusinessName,
  resolveBusinessCollection,
  resolveClientDashboardIdentity,
  buildClientDashboardName,
  resolveVersionedDashboardName,
  versionOfDashboardName,
  BUSINESS_COLLECTIONS,
};
