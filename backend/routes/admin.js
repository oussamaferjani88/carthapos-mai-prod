/**
 * Admin back-office reads. Access: security/routeRules.js.
 *   GET /api/admin/audit-log  (staff: audit.view)  the append-only audit log, filtered
 *   GET /api/admin/stats      (staff: dashboard.view) the dashboard's real numbers
 */
const express = require('express');
const { PrismaClient } = require('@prisma/client');

const router = express.Router();
const prisma = new PrismaClient();

// GET /api/admin/audit-log?actor=&action=&result=&targetId=&from=&to=&page=&pageSize=
router.get('/audit-log', async (req, res) => {
  try {
    const q = req.query;
    const where = {};
    if (q.actor) {
      const a = String(q.actor);
      where.OR = [{ actorId: a }, { actorUsername: { contains: a, mode: 'insensitive' } }];
    }
    if (q.action) where.action = { startsWith: String(q.action) };
    if (q.result) where.result = String(q.result).toUpperCase();
    if (q.targetId) where.targetId = String(q.targetId);
    if (q.from || q.to) {
      where.at = {};
      if (q.from && !Number.isNaN(Date.parse(q.from))) where.at.gte = new Date(q.from);
      if (q.to && !Number.isNaN(Date.parse(q.to))) where.at.lte = new Date(q.to);
    }
    const pageSize = Math.min(Math.max(parseInt(q.pageSize, 10) || 50, 1), 200);
    const page = Math.max(parseInt(q.page, 10) || 1, 1);
    const [total, rows, actions] = await Promise.all([
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.findMany({ where, orderBy: { at: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.adminAuditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
    ]);
    return res.json({ total, page, pageSize, rows, actions: actions.map((a) => a.action) });
  } catch (error) {
    console.error('Error reading the audit log:', error);
    return res.status(500).json({ error: 'Failed to read the audit log' });
  }
});

// GET /api/admin/stats — every number on the admin dashboard comes from here (no invented
// values). Generations are the audited POST /api/pos/generate calls.
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const weekAgo = new Date(Date.now() - 7 * 864e5);
    const in30 = new Date(Date.now() + 30 * 864e5);
    const hasDeletedAt = !!(prisma.client.fields && prisma.client.fields.deletedAt);
    const liveClient = hasDeletedAt ? { deletedAt: null } : {};
    const [clients, licencesByStatus, expiringSoon, generationsMonth, generationsFailedMonth, buildsFailed, biByStatus, errorsWeek, deniedWeek] = await Promise.all([
      prisma.client.count({ where: liveClient }),
      prisma.license.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.license.count({ where: { expirationDate: { gte: now, lte: in30 }, status: { in: ['ISSUED', 'ACTIVATED', 'ACTIVE', 'RENEWED'] } } }),
      prisma.adminAuditLog.count({ where: { action: 'pos.generate', result: 'SUCCESS', at: { gte: monthStart } } }),
      prisma.adminAuditLog.count({ where: { action: 'pos.generate', result: 'FAILURE', at: { gte: monthStart } } }),
      prisma.license.count({ where: { buildStatus: 'failed' } }),
      prisma.biRequest.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.adminAuditLog.count({ where: { result: 'FAILURE', at: { gte: weekAgo } } }),
      prisma.adminAuditLog.count({ where: { result: 'DENIED', at: { gte: weekAgo } } }),
    ]);
    const byStatus = Object.fromEntries(licencesByStatus.map((r) => [r.status, r._count._all]));
    const activeLicences = ['ISSUED', 'ACTIVATED', 'ACTIVE', 'RENEWED'].reduce((n, k) => n + (byStatus[k] || 0), 0);
    return res.json({
      clients,
      licences: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), active: activeLicences, byStatus, expiringIn30Days: expiringSoon },
      generations: { thisMonth: generationsMonth, failedThisMonth: generationsFailedMonth, failedBuilds: buildsFailed },
      biOrders: Object.fromEntries(biByStatus.map((r) => [r.status, r._count._all])),
      errors: { last7Days: errorsWeek, refusedLast7Days: deniedWeek },
      at: now.toISOString(),
    });
  } catch (error) {
    console.error('Error computing admin stats:', error);
    return res.status(500).json({ error: 'Failed to compute statistics' });
  }
});

module.exports = router;
