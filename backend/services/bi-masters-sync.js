/**
 * Create or update the master BI dashboards in Metabase from their definitions in code
 * (bi-masters/dashboards.js), then point each business type's catalogue entry
 * (bi_dashboard_templates.metabaseDashboardId) at its master.
 *
 * Layout in Metabase (what provisioning expects, services/bi-provisioning.js):
 *   CarthaPOS Templates / <business collection> / <master dashboard>
 *   CarthaPOS Templates / <business collection> / Cartes du modèle / <master cards>
 * Client copies are made later by provisioning, under "<business collection> / client's dashboard".
 *
 * Idempotent. A master is recognised by the marker `[cpos-master:<type>]` in its description;
 * `[cpos-spec:<hash>]` records the definition it was built from, so an unchanged master is left
 * alone. A changed one keeps its id: its cards are replaced (the old ones archived). Client copies
 * are independent deep copies and are never touched. A dashboard without the marker (such as an
 * older hand-made master) is never modified.
 *
 * Fails closed: every card is first run through the tenant filter that provisioning applies;
 * a card the filter refuses stops the sync before anything is written.
 */
const crypto = require('crypto');
const mb = require('../utils/metabase-client');
const { filterNativeSql } = require('../utils/sql-tenant-filter');
const { BUSINESS_COLLECTIONS } = require('./bi-provisioning');
const { DASHBOARDS } = require('../bi-masters/dashboards');
const { GRID_WIDTH, layoutSection } = require('../bi-masters/grid');

const ROOT_COLLECTION = 'CarthaPOS Templates';
const CARDS_COLLECTION = 'Cartes du modèle';
const SPEC_FORMAT = 1; // bump to rebuild every master after a change to this file's layout code

const masterMarker = (type) => `[cpos-master:${type}]`;
const specMarker = (hash) => `[cpos-spec:${hash}]`;

function specHash(spec) {
  return crypto.createHash('sha256').update(JSON.stringify({ SPEC_FORMAT, spec })).digest('hex').slice(0, 12);
}

/** The tenant filter provisioning will apply must accept every card (checked with a dummy tenant). */
function assertCardsFilterable(spec, ctx) {
  const problems = [];
  for (const s of spec.sections) {
    for (const c of s.cards) {
      try { filterNativeSql(c.sql, 'tenant-check', ctx, { withVariable: true }); } catch (e) { problems.push(`${c.key}: ${e.message}`); }
    }
  }
  if (problems.length) throw new Error(`cards the tenant filter refuses:\n  ${problems.join('\n  ')}`);
}

function visualizationSettings(c) {
  const v = {};
  const columnSettings = {};
  for (const col of c.money || []) columnSettings[JSON.stringify(['name', col])] = { decimals: 2 };
  // A rate already computed in percent (69.1): shown "69,1 %", not multiplied again.
  for (const col of c.percent || []) columnSettings[JSON.stringify(['name', col])] = { suffix: ' %', decimals: 1 };
  if (Object.keys(columnSettings).length) v.column_settings = columnSettings;
  if (['line', 'bar', 'row', 'area'].includes(c.display)) {
    v['graph.dimensions'] = c.dimensions;
    v['graph.metrics'] = c.metrics;
    if (c.stacked) v['stackable.stack_type'] = 'stacked';
  } else if (c.display === 'pie') {
    v['pie.dimension'] = c.dimensions[0];
    v['pie.metric'] = c.metrics[0];
  }
  return v;
}

/** Section headings and cards placed left to right on the 24-column grid. */
function layout(spec) {
  const items = [];
  let row = 0;
  for (const s of spec.sections) {
    items.push({ heading: s.title, row, col: 0, width: GRID_WIDTH, height: 1 });
    row += 1;
    const { placed, height } = layoutSection(s.cards, (c) => c);
    for (const { item, ...spot } of placed) items.push({ card: item, ...spot, row: row + spot.row });
    row += height;
  }
  return items;
}

function headingDashcard(id, item) {
  return {
    id, card_id: null, row: item.row, col: item.col, size_x: item.width, size_y: item.height,
    parameter_mappings: [], series: [],
    visualization_settings: {
      virtual_card: { name: null, display: 'heading', visualization_settings: {}, dataset_query: {}, archived: false },
      text: item.heading,
      'dashcard.background': false,
    },
  };
}

async function findCollectionAnywhere(name) {
  const all = await mb.apiRequest('/api/collection');
  return (all || []).find((c) => !c.archived && c.name === name && !c.personal_owner_id) ||
    (all || []).find((c) => !c.archived && c.name === name) || null;
}

async function warehouseDatabaseId() {
  if (process.env.METABASE_DATABASE_ID) return Number(process.env.METABASE_DATABASE_ID);
  const res = await mb.apiRequest('/api/database');
  const dbs = (res && res.data) || res || [];
  const wanted = (() => {
    try { return new URL(process.env.WAREHOUSE_DATABASE_URL).pathname.replace(/^\//, ''); } catch { return null; }
  })();
  const found = dbs.find((d) => d.engine === 'postgres' && wanted && d.details && d.details.dbname === wanted) ||
    dbs.find((d) => d.engine === 'postgres' && /ware/i.test(d.name));
  if (!found) throw new Error('No Metabase database points at the warehouse (set METABASE_DATABASE_ID).');
  return found.id;
}

/**
 * Sync one business type's master. Returns { type, dashboardId, status } with status
 * 'created' | 'updated' | 'unchanged' (or 'would-create' / 'would-update' on a dry run).
 */
async function syncMaster(type, { databaseId, rootCollectionId, ctx, force = false, dryRun = false }) {
  const spec = DASHBOARDS[type];
  if (!spec) throw new Error(`no dashboard definition for "${type}"`);
  const collectionName = BUSINESS_COLLECTIONS[type];
  if (!collectionName) throw new Error(`no Metabase collection name for "${type}" (bi-provisioning BUSINESS_COLLECTIONS)`);
  assertCardsFilterable(spec, ctx);

  const hash = specHash(spec);
  const description = `${spec.description}\n\n${masterMarker(type)} ${specMarker(hash)}`;
  const typeCollection = dryRun
    ? await findCollectionAnywhere(collectionName)
    : await mb.ensureCollection(collectionName, rootCollectionId);
  const existing = typeCollection
    ? (await mb.listDashboards(typeCollection.id, 0, true)).find((d) => d && d.description && d.description.includes(masterMarker(type)))
    : null;

  if (existing && existing.description.includes(specMarker(hash)) && !force) {
    return { type, dashboardId: existing.id, status: 'unchanged' };
  }
  if (dryRun) return { type, dashboardId: existing ? existing.id : null, status: existing ? 'would-update' : 'would-create' };

  const cardsCollection = await mb.ensureCollection(CARDS_COLLECTION, typeCollection.id);
  const dashboard = existing
    ? await mb.getDashboard(existing.id)
    : await mb.apiRequest('/api/dashboard', { method: 'POST', body: { name: spec.name, description, collection_id: typeCollection.id } });
  const oldCardIds = (dashboard.dashcards || []).map((dc) => dc.card_id).filter((id) => id != null);

  const dashcards = [];
  let tempId = -1;
  for (const item of layout(spec)) {
    if (item.heading) { dashcards.push(headingDashcard(tempId--, item)); continue; }
    const c = item.card;
    const created = await mb.apiRequest('/api/card', {
      method: 'POST',
      body: {
        name: c.name,
        display: c.display,
        collection_id: cardsCollection.id,
        dataset_query: { type: 'native', database: databaseId, native: { query: c.sql, 'template-tags': {} } },
        visualization_settings: visualizationSettings(c),
      },
    });
    dashcards.push({
      id: tempId--, card_id: created.id, row: item.row, col: item.col, size_x: item.width, size_y: item.height,
      parameter_mappings: [], series: [], visualization_settings: {},
    });
  }
  await mb.apiRequest(`/api/dashboard/${dashboard.id}`, {
    method: 'PUT',
    body: { name: spec.name, description, collection_id: typeCollection.id, dashcards },
  });
  for (const id of oldCardIds) {
    try { await mb.apiRequest(`/api/card/${id}`, { method: 'PUT', body: { archived: true } }); } catch (e) { /* already gone */ }
  }
  return { type, dashboardId: dashboard.id, status: existing ? 'updated' : 'created' };
}

/**
 * Sync every master (or the given types) and record their ids in the catalogue.
 * @param {object} opts { prisma, types?, force?, dryRun? }
 */
/**
 * French display for every dashboard (Metabase instance settings, which embeds use too):
 * "40 696,60", "13/12/2026", 24-hour times. Only what differs is written.
 */
const FRENCH_FORMATTING = {
  'type/Number': { number_separators: ', ' },
  'type/Temporal': { date_style: 'D/M/YYYY', date_separator: '/', time_style: 'HH:mm' },
};
async function ensureFrenchFormatting({ dryRun = false } = {}) {
  const locale = await mb.apiRequest('/api/setting/site-locale');
  const current = (await mb.apiRequest('/api/setting/custom-formatting')) || {};
  const wanted = { ...current, ...FRENCH_FORMATTING };
  const changes = [];
  if (locale !== 'fr') changes.push('site-locale');
  if (JSON.stringify(current) !== JSON.stringify(wanted)) changes.push('custom-formatting');
  if (!dryRun) {
    if (changes.includes('site-locale')) await mb.apiRequest('/api/setting/site-locale', { method: 'PUT', body: { value: 'fr' } });
    if (changes.includes('custom-formatting')) await mb.apiRequest('/api/setting/custom-formatting', { method: 'PUT', body: { value: wanted } });
  }
  return changes;
}

/**
 * The warehouse context once Metabase knows every table the cards read: its schema sync runs
 * in the background, so a table added by an update appears some seconds later. After
 * `waitMs` it is returned as it is, and assertCardsFilterable names what is missing.
 */
async function contextWithTables(databaseId, types, waitMs) {
  const needed = new Set(types.flatMap((type) => (DASHBOARDS[type] ? DASHBOARDS[type].sections : []))
    .flatMap((s) => s.cards).flatMap((c) => c.sql.match(/\b(?:fact|dim)_[a-z_]+/g) || []));
  const until = Date.now() + waitMs;
  for (;;) {
    const ctx = await mb.warehouseContext(databaseId);
    if ([...needed].every((t) => ctx.tenantTables.has(t) || ctx.sharedTables.has(t)) || Date.now() >= until) return ctx;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function syncMasters({ prisma, types = Object.keys(DASHBOARDS), force = false, dryRun = false } = {}) {
  if (!mb.isConfigured()) throw new Error('Metabase is not configured (METABASE_USER / METABASE_PASSWORD).');
  const formatting = await ensureFrenchFormatting({ dryRun });
  const databaseId = await warehouseDatabaseId();
  if (!dryRun) await mb.apiRequest(`/api/database/${databaseId}/sync_schema`, { method: 'POST' });

  // Which warehouse tables are tenant tables: the same rule provisioning uses (tables with a tenantId field).
  const ctx = await contextWithTables(databaseId, types, dryRun ? 0 : 90000);
  let root = await findCollectionAnywhere(ROOT_COLLECTION);
  if (!root && !dryRun) root = await mb.createCollection(ROOT_COLLECTION, null);

  const results = [];
  for (const type of types) {
    const r = await syncMaster(type, { databaseId, rootCollectionId: root && root.id, ctx, force, dryRun });
    if (!dryRun && prisma && r.dashboardId != null) {
      const updated = await prisma.biDashboardTemplate.updateMany({ where: { businessType: type }, data: { metabaseDashboardId: r.dashboardId } });
      r.catalogue = updated.count ? 'linked' : 'no catalogue entry';
    }
    results.push(r);
  }
  return { databaseId, formatting, results };
}

module.exports = { syncMasters, ensureFrenchFormatting, FRENCH_FORMATTING, syncMaster, layout, visualizationSettings, specHash, assertCardsFilterable, ROOT_COLLECTION };
