/**
 * Deleting a client.
 *
 * 1. softDeleteClient (DELETE /api/clients/:id, the admin types the client's name): in ONE
 *    database transaction
 *      - the client is marked deleted (deletedAt, deletedById) and purgeAfter is set to now +
 *        CLIENT_RETENTION_DAYS (default 30);
 *      - every licence is REVOKED (not deleted: the POS sees a revoked licence online), with
 *        a history row naming the actor;
 *      - the client's portal account is deactivated and its token version bumped (every
 *        session and token ends now); its open invitation and verification links are used up;
 *      - BI assignments are revoked.
 *    The client disappears from lists and searches; a staff member may restore it before
 *    purgeAfter (licences stay revoked: re-issue them).
 * 2. purgeDueClients / purgeClient (hourly job, server.js): after purgeAfter, everything of
 *    the client is removed, idempotently (a second run finds nothing and changes nothing):
 *      - Metabase: the client's dashboards and their cards, then its per-client collection
 *        (archived). When Metabase is configured but fails, the purge stops there and is
 *        retried at the next run (nothing else is removed before Metabase is clean);
 *      - warehouse first (one transaction), then
 *      - files: generated POS folders (inside GENERATED_POS_PATH), uploaded ZIPs, wizard
 *        previews and legacy CSVs (inside BI_STORAGE_DIR), analytics snapshots;
 *      - (warehouse: every Dim/Fact row with tenantId = the client, in ONE transaction;
 *        dim_time is shared and has no tenant);
 *      - main database: notifications, assignments, dashboards, BI requests/events/uploads/
 *        jobs/logs, analysis requests, licences (and their histories), one-time tokens,
 *        revoked-token rows, the portal user (permissions, POS configurations; orders keep
 *        their rows, unlinked) and the client itself, in ONE transaction.
 *    The audit log is kept (append-only; it holds ids, not client data).
 */
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { resolveInside, posBaseDir, realBase } = require('../utils/safePath');
const { safeRemove } = require('../utils/safeRemove');

const prisma = new PrismaClient();

const retentionDays = () => {
  const n = Number(process.env.CLIENT_RETENTION_DAYS);
  return Number.isFinite(n) && n >= 0 ? n : 30;
};

class DeletionError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

async function softDeleteClient(clientId, { actor, confirmName }) {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || client.deletedAt) throw new DeletionError(404, 'NOT_FOUND', 'Client not found');
  if (String(confirmName || '').trim() !== client.name.trim()) {
    throw new DeletionError(400, 'CONFIRM_NAME_MISMATCH', `Type the client's name exactly ("${client.name}") to confirm.`);
  }
  const now = new Date();
  const purgeAfter = new Date(now.getTime() + retentionDays() * 864e5);
  const actorLabel = actor ? `${actor.username} [${actor.role}] ${actor.id}` : 'system';
  const summary = await prisma.$transaction(async (tx) => {
    const licences = await tx.license.findMany({ where: { clientId }, select: { id: true, status: true } });
    for (const l of licences) {
      if (l.status !== 'REVOKED') {
        await tx.license.update({ where: { id: l.id }, data: { status: 'REVOKED', revokedAt: now, isActive: false } });
        await tx.licenseActivationHistory.create({ data: { licenseId: l.id, action: 'REVOKE', fromStatus: l.status, toStatus: 'REVOKED', performedBy: actorLabel, details: { reason: 'client deleted' } } });
      }
    }
    let accountDisabled = false;
    if (client.userId) {
      await tx.user.update({ where: { id: client.userId }, data: { isActive: false, tokenVersion: { increment: 1 } } });
      accountDisabled = true;
    }
    await tx.authToken.updateMany({ where: { usedAt: null, OR: [{ clientId }, ...(client.userId ? [{ userId: client.userId }] : [])] }, data: { usedAt: now } });
    await tx.biDashboardAssignment.updateMany({ where: { clientId }, data: { status: 'REVOKED' } });
    await tx.client.update({ where: { id: clientId }, data: { deletedAt: now, deletedById: actor ? actor.id : null, purgeAfter } });
    return { licencesRevoked: licences.filter((l) => l.status !== 'REVOKED').length, accountDisabled };
  });
  return { clientId, deletedAt: now, purgeAfter, ...summary };
}

async function restoreClient(clientId) {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || !client.deletedAt) throw new DeletionError(404, 'NOT_FOUND', 'No deleted client with this id');
  if (client.purgeAfter && client.purgeAfter <= new Date()) throw new DeletionError(409, 'ALREADY_PURGING', 'The retention period is over; the client is being purged.');
  await prisma.$transaction(async (tx) => {
    await tx.client.update({ where: { id: clientId }, data: { deletedAt: null, deletedById: null, purgeAfter: null } });
    if (client.userId) await tx.user.update({ where: { id: client.userId }, data: { isActive: true } });
  });
  return { clientId, restored: true, note: 'Licences stay revoked: issue new ones.' };
}

/** Metabase: the client's dashboards (and their cards), then its per-client collection. */
async function purgeMetabase(clientId, dashboards) {
  const mb = require('../utils/metabase-client');
  if (!mb.isConfigured()) return { skipped: 'Metabase is not configured' };
  let dashboardsDeleted = 0;
  let cardsDeleted = 0;
  for (const d of dashboards) {
    if (!d.metabaseDashboardId) continue;
    let dash = null;
    try { dash = await mb.getDashboard(d.metabaseDashboardId); } catch { dash = null; }
    if (!dash) continue;
    const cards = (dash.dashcards || dash.ordered_cards || []).map((x) => x.card_id).filter(Boolean);
    for (const cardId of cards) { await mb.deleteCard(cardId); cardsDeleted += 1; }
    await mb.deleteDashboard(d.metabaseDashboardId);
    dashboardsDeleted += 1;
  }
  let collectionsArchived = 0;
  const collections = await mb.listCollections();
  for (const c of collections || []) {
    if (c && typeof c.name === 'string' && c.name.endsWith(`(${clientId})`)) {
      if (await mb.archiveCollectionIfEmpty(c.id)) collectionsArchived += 1;
    }
  }
  return { dashboardsDeleted, cardsDeleted, collectionsArchived };
}

function removeInside(base, p, report) {
  if (!p) return;
  const inside = resolveInside(base, p);
  if (!inside) return;
  safeRemove(inside, { root: realBase(base), retries: 5 });
  report.push(path.basename(inside));
}

/** Files of the client, each strictly inside its base folder. */
function purgeFiles(clientId, licences, uploads, requests) {
  const removed = [];
  for (const l of licences) removeInside(posBaseDir(), l.buildProjectPath, removed);
  const { BI_STORAGE_ROOT } = require('../utils/bi-storage');
  for (const u of uploads) {
    removeInside(BI_STORAGE_ROOT, u.filePath, removed);
    removeInside(BI_STORAGE_ROOT, path.join(BI_STORAGE_ROOT, 'bi-previews', `${u.id}.json`), removed);
  }
  for (const r of requests) {
    const files = Array.isArray(r.files) ? r.files : [];
    for (const f of files) if (f && f.storedName) removeInside(BI_STORAGE_ROOT, path.join(BI_STORAGE_ROOT, 'bi-requests', path.basename(String(f.storedName))), removed);
  }
  const cacheDir = process.env.BI_ANALYTICS_CACHE_DIR ? path.resolve(process.env.BI_ANALYTICS_CACHE_DIR) : path.join(__dirname, '..', 'analytics-cache');
  if (fs.existsSync(cacheDir)) {
    for (const u of uploads) removeInside(cacheDir, path.join(cacheDir, `${u.id}.json`), removed);
    const meta = path.join(cacheDir, 'meta.json');
    try {
      const m = JSON.parse(fs.readFileSync(meta, 'utf8'));
      if (m && m[clientId]) { delete m[clientId]; fs.writeFileSync(meta, JSON.stringify(m, null, 2)); removed.push('meta.json entry'); }
    } catch { /* no meta */ }
  }
  return removed;
}

/** Warehouse: every Dim/Fact row of the tenant, in one transaction. */
async function purgeWarehouse(clientId) {
  let wh;
  try {
    wh = require('../prisma-warehouse/client');
  } catch (e) {
    return { skipped: `warehouse client unavailable: ${e.message}` };
  }
  const client = wh.warehousePrisma || wh.default || wh;
  const models = ['factKitchenOrderItem', 'factSaleItem', 'factKitchenOrder', 'factAppointment', 'factInventory', 'factSale', 'dimCustomer', 'dimProduct', 'dimSupplier', 'dimClient']; // dim_time is shared (no tenant)
  const counts = {};
  await client.$transaction(async (tx) => {
    for (const m of models) {
      if (!tx[m] || !tx[m].deleteMany) continue;
      const r = await tx[m].deleteMany({ where: { tenantId: clientId } });
      counts[m] = r.count;
    }
  });
  return counts;
}

/** Remove everything of one soft-deleted client whose retention is over. Idempotent. */
async function purgeClient(clientId, { now = new Date(), force = false } = {}) {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return { clientId, alreadyPurged: true };
  if (!client.deletedAt) throw new DeletionError(409, 'NOT_DELETED', 'Only a deleted client can be purged');
  if (!force && (!client.purgeAfter || client.purgeAfter > now)) return { clientId, notDue: true, purgeAfter: client.purgeAfter };

  const [licences, dashboards, uploads, requests] = await Promise.all([
    prisma.license.findMany({ where: { clientId }, select: { id: true, buildProjectPath: true } }),
    prisma.biDashboard.findMany({ where: { clientId }, select: { id: true, metabaseDashboardId: true } }),
    prisma.biUpload.findMany({ where: { clientId }, select: { id: true, filePath: true } }),
    prisma.biRequest.findMany({ where: { clientId }, select: { id: true, files: true } }),
  ]);

  const report = { clientId };
  report.metabase = await purgeMetabase(clientId, dashboards); // throws → retried next run
  // Order: each step is idempotent, and a failure stops the run before the database rows
  // that point at what is left are removed (the next run retries).
  report.warehouse = await purgeWarehouse(clientId);
  report.files = purgeFiles(clientId, licences, uploads, requests);

  const licenceIds = licences.map((l) => l.id);
  const uploadIds = uploads.map((u) => u.id);
  const requestIds = requests.map((r) => r.id);
  const dashboardIds = dashboards.map((d) => d.id);
  const userId = client.userId;
  report.db = await prisma.$transaction(async (tx) => {
    const c = {};
    const del = async (name, model, where) => { c[name] = (await tx[model].deleteMany({ where })).count; };
    await del('biNotifications', 'biNotification', { OR: [{ clientId }, { dashboardId: { in: dashboardIds } }, { requestId: { in: requestIds } }] });
    await del('biDashboardAssignments', 'biDashboardAssignment', { OR: [{ clientId }, { dashboardId: { in: dashboardIds } }] });
    await del('biAnalysisRequests', 'biAnalysisRequest', { clientId });
    await del('biDashboards', 'biDashboard', { clientId });
    const jobIds = (await tx.biProcessingJob.findMany({ where: { uploadId: { in: uploadIds } }, select: { id: true } })).map((j) => j.id);
    await del('biProcessingLogs', 'biProcessingLog', { jobId: { in: jobIds } });
    await del('biProcessingJobs', 'biProcessingJob', { id: { in: jobIds } });
    await del('biUploadFiles', 'biUploadFile', { uploadId: { in: uploadIds } });
    await del('biUploads', 'biUpload', { OR: [{ clientId }, { requestId: { in: requestIds } }] });
    await del('biRequestEvents', 'biRequestEvent', { requestId: { in: requestIds } });
    await del('biRequests', 'biRequest', { clientId });
    await del('posConfigurations', 'userPosConfiguration', { OR: [{ licenseId: { in: licenceIds } }, ...(userId ? [{ userId }] : [])] });
    await del('licences', 'license', { id: { in: licenceIds } }); // histories, modules, configuration cascade
    await del('authTokens', 'authToken', { OR: [{ clientId }, ...(userId ? [{ userId }] : []), { email: client.email }] });
    await del('clients', 'client', { id: clientId });
    if (userId) {
      await del('revokedTokens', 'revokedToken', { userId });
      await del('userPermissions', 'userPermission', { userId });
      // What a referred client earned their affiliate stays (referreduserid becomes null).
      await del('referrals', 'referral', { affiliateUserId: userId });
      c.ordersUnlinked = (await tx.order.updateMany({ where: { userId }, data: { userId: null } })).count;
      await del('users', 'user', { id: userId });
    }
    return c;
  }, { timeout: 60000 });
  return report;
}

/** Every deleted client whose retention is over. One failure does not stop the others. */
async function purgeDueClients(now = new Date()) {
  const due = await prisma.client.findMany({ where: { deletedAt: { not: null }, purgeAfter: { lte: now } }, select: { id: true } });
  const reports = [];
  for (const { id } of due) {
    try {
      reports.push(await purgeClient(id, { now }));
    } catch (err) {
      reports.push({ clientId: id, error: err.message });
    }
  }
  return reports;
}

module.exports = { softDeleteClient, restoreClient, purgeClient, purgeDueClients, DeletionError, retentionDays };
