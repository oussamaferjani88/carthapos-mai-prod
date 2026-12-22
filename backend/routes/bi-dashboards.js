const express = require('express');
const router = express.Router();
const { requireBiAdmin, ownsClient, scopedClientId, notFound } = require('../middleware/bi-auth');
const { PrismaClient } = require('@prisma/client');
const metabaseClient = require('../utils/metabase-client');
const { provisionClientDashboard } = require('../services/bi-provisioning');

const prisma = new PrismaClient();

const {
  REQUEST_STATUS,
  EVENT_TYPES,
} = require('../utils/bi-status');
const { recordEvent, guardTransition } = require('../utils/bi-workflow');

const METABASE_BASE_URL = process.env.METABASE_BASE_URL || 'http://localhost:3000';
const { signDashboardEmbed } = require('../services/bi-embed');

/** Admins see any dashboard; a client only its own, and only once PUBLISHED. */
function clientMayView(req, dashboard) {
  if (req.bi.isAdmin) return true;
  return ownsClient(req, dashboard.clientId) && dashboard.status === 'PUBLISHED';
}

// Shared "provision and persist" step used by both /:id/provision and
// /:id/publish. Looks up the BiDashboard (with tenant/template context), resolves
// the registered BiDashboardTemplate for its businessType, deep-copies the
// master Metabase dashboard into the client collection via provisionClientDashboard,
// and persists the resulting per-client Metabase dashboard id onto the BiDashboard.
// Throws with a .status property so callers can map to an HTTP error.
async function provisionAndPersistDashboard(prisma, dashboardId, overrides = {}) {
  const dashboard = await prisma.biDashboard.findUnique({
    where: { id: dashboardId },
    include: {
      client: { select: { id: true, name: true } },
      request: { select: { id: true, businessName: true, businessType: true, status: true, licenseId: true } },
      upload: { select: { businessName: true } },
    },
  });
  if (!dashboard) {
    const err = new Error('Dashboard not found');
    err.status = 404;
    throw err;
  }
  if (!dashboard.businessType) {
    const err = new Error('Dashboard has no businessType — cannot resolve a template.');
    err.status = 400;
    throw err;
  }
  const template = await prisma.biDashboardTemplate.findUnique({
    where: { businessType: dashboard.businessType },
  });
  if (!template || template.metabaseDashboardId == null) {
    const err = new Error(`No registered Metabase master template for businessType "${dashboard.businessType}".`);
    err.status = 409;
    throw err;
  }
  // An admin-chosen master must not be a client's copy (it carries that client's filter).
  const masterDashboardId = overrides.masterDashboardId != null ? Number(overrides.masterDashboardId) : null;
  if (masterDashboardId != null && await prisma.biDashboard.findFirst({ where: { metabaseDashboardId: masterDashboardId }, select: { id: true } })) {
    const err = new Error(`Metabase dashboard ${masterDashboardId} is a client copy, not a master template.`);
    err.status = 400;
    throw err;
  }
  let result;
  try {
    // The tenant is always this row's clientId: provisionClientDashboard takes no override.
    result = await provisionClientDashboard({
      prisma,
      dashboard,
      template,
      masterDashboardId,
      businessCollectionId: overrides.businessCollectionId != null ? Number(overrides.businessCollectionId) : null,
      businessName: overrides.businessName || null,
    });
  } catch (err) {
    if (err.provisioningFailed) await recordProvisioningFailure(prisma, dashboard, err);
    throw err;
  }
  // Persist the generated client Metabase dashboard id. The row keeps its own, client-facing
  // name ("Tableau de bord — Restaurant"): the Metabase copy's name is internal
  // ("<client>_<type>_<business>", used to version copies) and is not shown to the client.
  const updated = await prisma.biDashboard.update({
    where: { id: dashboard.id },
    data: {
      metabaseDashboardId: result.metabaseDashboardId,
      templateUsed: dashboard.businessType,
      generatedAt: dashboard.generatedAt || new Date(),
    },
  });
  if (dashboard.request && dashboard.request.status === REQUEST_STATUS.PROVISIONING_FAILED) {
    await prisma.biRequest.updateMany({ where: { id: dashboard.request.id, status: REQUEST_STATUS.PROVISIONING_FAILED }, data: { status: REQUEST_STATUS.READY_FOR_REVIEW } });
  }
  return { dashboard: updated, provisioning: result };
}

// A copy that could not be verified was deleted by provisionClientDashboard. Unlink it from
// the row, mark the linked request PROVISIONING_FAILED and notify the admins.
async function recordProvisioningFailure(prisma, dashboard, err) {
  try {
    await prisma.biDashboard.update({ where: { id: dashboard.id }, data: { metabaseDashboardId: null } });
    if (dashboard.requestId) {
      await prisma.biRequest.updateMany({
        where: { id: dashboard.requestId, status: { notIn: [REQUEST_STATUS.COMPLETED, REQUEST_STATUS.CANCELLED, REQUEST_STATUS.REJECTED] } },
        data: { status: REQUEST_STATUS.PROVISIONING_FAILED },
      });
      await recordEvent({
        requestId: dashboard.requestId,
        type: EVENT_TYPES.DASHBOARD_PROVISION_FAILED,
        message: String(err.message).slice(0, 1000),
        metadata: { dashboardId: dashboard.id, problems: (err.problems || []).slice(0, 50) },
        performedByRole: 'system',
      });
    } else {
      await prisma.biNotification.create({
        data: {
          clientId: null,
          dashboardId: dashboard.id,
          type: 'DASHBOARD_PROVISION_FAILED',
          category: 'DASHBOARD',
          title: 'Provisionnement refusé',
          message: `La copie du tableau de bord "${dashboard.name}" n’a pas pu être vérifiée (filtre client) ; elle a été supprimée. ${String(err.message).slice(0, 300)}`,
          role: 'ADMIN',
        },
      });
    }
  } catch (e) {
    console.error('[DASHBOARDS] Could not record the provisioning failure:', e.message);
  }
}

// ─── GET /api/bi/dashboards — List dashboards ───────────────────
// `assignedOnly=true` makes BiDashboardAssignment the authoritative source of
// ownership: only dashboards with an ACTIVE assignment for the client are
// returned (plan Phase 2 §1). Without it, returns the full version history
// (DRAFT/READY_FOR_REVIEW/PUBLISHED/SUPERSEDED) for admin/legacy use.
router.get('/', async (req, res) => {
  try {
    const { clientId, licenseId, status, assignedOnly, businessType, page = 1, pageSize = 50 } = req.query;
    const parsedPage = Math.max(parseInt(String(page || '1'), 10) || 1, 1);
    const parsedPageSize = Math.min(Math.max(parseInt(String(pageSize || '50'), 10) || 50, 1), 100);
    const take = parsedPageSize;
    const skip = (parsedPage - 1) * take;

    // Identity-forced tenant scoping: an authenticated client is always
    // scoped to their own dashboards, regardless of any clientId parameter.
    // A client is always scoped to itself (its clientId parameter is ignored);
    // an admin may filter by clientId or list everything.
    const scopedId = scopedClientId(req, clientId);

    if (assignedOnly === 'true' && scopedId) {
      const [active, legacyPublished, total] = await Promise.all([
        prisma.biDashboardAssignment.findMany({
          where: { clientId: scopedId, status: 'ACTIVE' },
          include: {
            dashboard: {
              include: { notifications: { take: 1, orderBy: { createdAt: 'desc' } } },
            },
          },
        }),
        // Legacy dashboards published before the assignment model existed:
        // keep them client-visible, but never mix in DRAFT/READY_FOR_REVIEW ones.
        prisma.biDashboard.findMany({
          where: { clientId: scopedId, status: 'PUBLISHED', assignments: { none: {} } },
          include: { notifications: { take: 1, orderBy: { createdAt: 'desc' } } },
        }),
        prisma.biDashboardAssignment.count({ where: { clientId: scopedId, status: 'ACTIVE' } }),
      ]);

      const items = [
        ...active.map((a) => ({
          ...a.dashboard,
          assignment: { status: a.status, version: a.version, assignedAt: a.assignedAt },
        })),
        ...legacyPublished.map((d) => ({
          ...d,
          assignment: { status: 'PUBLISHED', version: d.version, assignedAt: d.assignedAt },
        })),
      ]
        .sort((a, b) => {
          const ta = a.assignment.assignedAt || a.createdAt;
          const tb = b.assignment.assignedAt || b.createdAt;
          return new Date(tb) - new Date(ta);
        })
        .slice(skip, skip + take);

      return res.json({
        success: true,
        data: { items, total: total + legacyPublished.length, page: parsedPage, pageSize: take, totalPages: Math.ceil((total + legacyPublished.length) / take) },
      });
    }

    const where = {};
    if (scopedId) where.clientId = scopedId;
    if (licenseId) where.licenseId = licenseId;
    if (status) where.status = status;
    if (businessType) where.businessType = businessType;
    // A client never sees drafts or dashboards under review, whatever status it asks for.
    if (!req.bi.isAdmin) where.status = 'PUBLISHED';

    const [rows, total] = await Promise.all([
      prisma.biDashboard.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          notifications: { take: 1, orderBy: { createdAt: 'desc' } },
          // The latest assignment says whether a version is the client's current one (ACTIVE)
          // or an older one (SUPERSEDED): the portal's version history labels them so.
          assignments: { take: 1, orderBy: { assignedAt: 'desc' }, select: { status: true, version: true, assignedAt: true } },
        },
      }),
      prisma.biDashboard.count({ where }),
    ]);
    const items = rows.map(({ assignments, ...d }) => ({ ...d, assignment: assignments[0] || null }));

    res.json({
      success: true,
      data: { items, total, page: parsedPage, pageSize: take, totalPages: Math.ceil(total / take) },
    });
  } catch (error) {
    console.error('[DASHBOARDS] List failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ─── GET /api/bi/dashboards/:id — Get single dashboard with template info ───
router.get('/:id', async (req, res) => {
  try {
    const dashboard = await prisma.biDashboard.findUnique({
      where: { id: req.params.id },
      include: {
        notifications: { orderBy: { createdAt: 'desc' }, take: 5 },
        request: {
          select: { id: true, businessName: true, businessType: true, status: true },
        },
        upload: {
          select: { id: true, fileName: true, status: true, totalRows: true, totalFiles: true, createdAt: true },
        },
      },
    });
    // Ownership: a client sees only its own PUBLISHED dashboards; another client's id, a
    // draft and a missing id all give the same 404.
    if (!dashboard || !clientMayView(req, dashboard)) return notFound(res, 'Dashboard not found');

    // Resolve associated template
    let template = null;
    if (dashboard.businessType) {
      template = await prisma.biDashboardTemplate.findUnique({
        where: { businessType: dashboard.businessType },
      });
    }

    // Resolve current assignment (authoritative ownership, Phase 2 §1)
    let assignment = null;
    const active = await prisma.biDashboardAssignment.findFirst({
      where: { dashboardId: dashboard.id, status: 'ACTIVE' },
      select: { status: true, version: true, assignedAt: true },
    });
    if (active) {
      assignment = active;
    } else {
      const latest = await prisma.biDashboardAssignment.findFirst({
        where: { dashboardId: dashboard.id },
        orderBy: { assignedAt: 'desc' },
        select: { status: true, version: true, assignedAt: true },
      });
      assignment = latest;
    }

    // A client gets the catalogue fields of the template only: never the master's Metabase
    // id or the legacy public-embed fields.
    const templateView = !template ? null : req.bi.isAdmin
      ? (({ embedType, embedPublicUuid, ...t }) => t)(template)
      : { id: template.id, name: template.name, businessType: template.businessType, description: template.description };

    res.json({
      success: true,
      data: {
        ...dashboard,
        assignment,
        template: templateView,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── POST /api/bi/dashboards/generate-from-upload — Generate dashboard from completed upload ──
// Wrapper: syncs request status + versioning metadata around the unchanged
// dashboard-creation call. uploadId is immutable once set (refinement #11).

router.post('/generate-from-upload', requireBiAdmin, async (req, res) => {
  try {
    const { uploadId, metabaseDashboardId } = req.body;
    if (!uploadId) {
      return res.status(400).json({ error: 'uploadId is required' });
    }

    const upload = await prisma.biUpload.findUnique({
      where: { id: uploadId },
      include: {
        biRequest: { select: { id: true, status: true, businessName: true, businessType: true, dashboardTemplate: true, message: true } },
      },
    });

    if (!upload) {
      return res.status(404).json({ error: 'Upload not found' });
    }

    if (upload.status !== 'COMPLETED') {
      return res.status(400).json({
        error: `Upload status is "${upload.status}". Only COMPLETED uploads can generate dashboards.`,
      });
    }

    // A linked BI request (if any) must have finished ETL (DATA_REVIEW) before a
    // dashboard can be generated; wizard uploads without a linked request are
    // allowed to generate dashboards directly.
    if (upload.biRequest && upload.biRequest.status !== REQUEST_STATUS.DATA_REVIEW) {
      return res.status(400).json({
        error: `Linked BI request has status "${upload.biRequest.status}". Only DATA_REVIEW requests (post-ETL) can generate dashboards.`,
      });
    }

    // Atomic guard: DATA_REVIEW → GENERATING_DASHBOARD (duplicate-execution
    // protection, refinement #14). Only for request-linked uploads.
    let requestTransitioned = false;
    if (upload.biRequest) {
      requestTransitioned = await guardTransition({
        model: 'biRequest',
        id: upload.biRequest.id,
        allowedStatuses: [REQUEST_STATUS.DATA_REVIEW],
        nextStatus: REQUEST_STATUS.GENERATING_DASHBOARD,
      });
      if (!requestTransitioned) {
        return res.status(409).json({
          error: 'STATE_CONFLICT',
          message: `Dashboard generation is already running for request "${upload.biRequest.id}" (current status: "${upload.biRequest.status}").`,
        });
      }
    }

    const businessType = upload.businessType || upload.biRequest?.businessType;

    // Look up Metabase dashboard template from registry
    const template = await prisma.biDashboardTemplate.findUnique({
      where: { businessType },
    });

    // Versioning (refinement #4): always a new row, version = max(prior) + 1.
    const aggregate = await prisma.biDashboard.aggregate({
      where: { clientId: upload.clientId, businessType },
      _max: { version: true },
    });
    const nextVersion = (aggregate._max.version || 0) + 1;

    // A generated dashboard is a DRAFT and is NOT linked to the shared template.
    // The per-client Metabase copy is created later by the provisioning step
    // (/bi/dashboards/:id/provision), which stamps the copy's id here. Never
    // pre-link the template's id, otherwise every client shares the same
    // Metabase dashboard instead of getting their own copy.
    const resolvedMetabaseId = metabaseDashboardId != null ? Number(metabaseDashboardId) : null;

    const dashboard = await prisma.biDashboard.create({
      data: {
        clientId: upload.clientId,
        uploadId: upload.id,
        requestId: upload.requestId || null,
        businessType,
        version: nextVersion,
        templateUsed: template ? template.businessType : upload.biRequest?.dashboardTemplate || businessType,
        metabaseDashboardId: resolvedMetabaseId,
        generator: 'wizard',
        generatedAt: new Date(),
        name: `Tableau de bord — ${template ? template.name : businessType}`,
        description: template ? (template.description || '') : '',
        status: 'DRAFT',
      },
    });

    if (resolvedMetabaseId) {
      console.log(`[DASHBOARDS] Generated dashboardId=${dashboard.id} (v${nextVersion}) linked to Metabase dashboard ${resolvedMetabaseId}`);
    } else {
      console.log(`[DASHBOARDS] Generated dashboardId=${dashboard.id} (v${nextVersion}) (no Metabase dashboard selected)`);
    }

    // Request → READY_FOR_REVIEW + timeline event + notifications
    if (upload.biRequest) {
      await guardTransition({
        model: 'biRequest',
        id: upload.biRequest.id,
        allowedStatuses: [REQUEST_STATUS.GENERATING_DASHBOARD],
        nextStatus: REQUEST_STATUS.READY_FOR_REVIEW,
      });
      await recordEvent({
        requestId: upload.biRequest.id,
        type: EVENT_TYPES.DASHBOARD_GENERATED,
        metadata: { uploadId: upload.id, dashboardId: dashboard.id, version: nextVersion },
        performedByRole: 'system',
      });
    }

    res.status(201).json({ success: true, data: dashboard });
  } catch (error) {
    console.error('[DASHBOARDS] Generate from upload failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ─── POST /api/bi/dashboards/:id/publish — ONE-ACTION PUBLISH ────
// Validates DRAFT/READY_FOR_REVIEW, sets PUBLISHED, archives prior ACTIVE
// assignments, completes the linked request (plan refinement #5, #14).

router.post('/:id/publish', requireBiAdmin, async (req, res) => {
  try {
    let dashboard = await prisma.biDashboard.findUnique({
      where: { id: req.params.id },
      include: { request: { select: { id: true, clientId: true, status: true } } },
    });
    if (!dashboard) return res.status(404).json({ error: 'Dashboard not found' });

    if (!['DRAFT', 'READY_FOR_REVIEW'].includes(dashboard.status)) {
      return res.status(400).json({
        error: `Cannot publish dashboard with status "${dashboard.status}". Only DRAFT / READY_FOR_REVIEW can be published.`,
      });
    }
    if (dashboard.request && dashboard.request.status === REQUEST_STATUS.PROVISIONING_FAILED) {
      // A retry after a failed verification: back to review once the copy verifies.
      await prisma.biRequest.updateMany({ where: { id: dashboard.request.id, status: REQUEST_STATUS.PROVISIONING_FAILED }, data: { status: REQUEST_STATUS.READY_FOR_REVIEW } });
    }

    // Ensure a real per-client Metabase dashboard exists BEFORE marking this
    // dashboard PUBLISHED. The BI Requests flow only calls /publish (unlike the
    // Import BI wizard, which calls /provision first), so the provisioning must
    // happen here server-side. If the dashboard already has a provisioned
    // metabaseDashboardId, skip provisioning. If provisioning fails we fail
    // loudly and DO NOT publish, rather than storing a PUBLISHED row with no
    // real dashboard behind it.
    // Always (re)provision: an existing copy is reused and RE-VERIFIED, so nothing is
    // published unless its tenant restriction was just checked in Metabase.
    try {
      const provisioned = await provisionAndPersistDashboard(prisma, dashboard.id, {});
      dashboard = { ...provisioned.dashboard, request: dashboard.request };
    } catch (provisionError) {
      return res.status(provisionError.status || 500).json({
        error: `Provisioning failed before publish — dashboard was NOT published. ${provisionError.message}`,
        problems: provisionError.problems || undefined,
      });
    }

    // Atomic guard: only the winning publisher proceeds.
    const published = await prisma.biDashboard.updateMany({
      where: { id: dashboard.id, status: { in: ['DRAFT', 'READY_FOR_REVIEW'] } },
      data: { status: 'PUBLISHED', assignedAt: new Date() },
    });
    if (published.count !== 1) {
      return res.status(409).json({
        error: 'STATE_CONFLICT',
        message: `Dashboard is no longer in a publishable state (current: "${dashboard.status}").`,
      });
    }

    // Archive prior ACTIVE assignments for this client, then assign the new
    // version — atomically so a failure never leaves a client with multiple
    // ACTIVE assignments.
    await prisma.$transaction([
      prisma.biDashboardAssignment.updateMany({
        where: { clientId: dashboard.clientId, status: 'ACTIVE' },
        data: { status: 'SUPERSEDED' },
      }),
      prisma.biDashboardAssignment.create({
        data: {
          clientId: dashboard.clientId,
          dashboardId: dashboard.id,
          version: dashboard.version || 1,
          status: 'ACTIVE',
          assignedAt: new Date(),
        },
      }),
    ]);

    // Complete the linked request (if any): READY_FOR_REVIEW/PUBLISHED → COMPLETED.
    if (dashboard.request) {
      await prisma.biRequest.updateMany({
        where: { id: dashboard.request.id, status: { in: [REQUEST_STATUS.READY_FOR_REVIEW, REQUEST_STATUS.PUBLISHED] } },
        data: { status: REQUEST_STATUS.COMPLETED },
      });
      await recordEvent({
        requestId: dashboard.request.id,
        type: EVENT_TYPES.DASHBOARD_PUBLISHED,
        metadata: { dashboardId: dashboard.id, version: dashboard.version || 1 },
        performedByRole: 'ADMIN',
      });
      await recordEvent({
        requestId: dashboard.request.id,
        type: EVENT_TYPES.REQUEST_COMPLETED,
        metadata: { dashboardId: dashboard.id },
        performedByRole: 'ADMIN',
      });
    } else {
      // Standalone dashboard (no linked request): notify the client directly.
      await prisma.biNotification.create({
        data: {
          clientId: dashboard.clientId,
          dashboardId: dashboard.id,
          type: 'DASHBOARD_READY',
          category: 'DASHBOARD',
          title: 'Votre tableau de bord est disponible',
          message: `Votre tableau de bord "${dashboard.name}" a été publié.`,
          role: 'CLIENT',
        },
      });
    }

    res.json({
      success: true,
      data: {
        ...dashboard,
        status: 'PUBLISHED',
        assignedAt: new Date(),
        assignment: { status: 'ACTIVE', version: dashboard.version || 1 },
      },
      message: 'Dashboard published successfully',
    });
  } catch (error) {
    console.error('[DASHBOARDS] Publish failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ─── POST /api/bi/dashboards — Create dashboard manually ─────────
router.post('/', requireBiAdmin, async (req, res) => {
  try {
    const { clientId, licenseId, uploadId, businessType, name, description, metabaseDashboardId, createdBy } = req.body;

    if (!clientId || !businessType) {
      return res.status(400).json({ error: 'clientId and businessType are required' });
    }

    // Phase 3: Require completed analysis OR completed upload before dashboard creation
    if (uploadId) {
      const upload = await prisma.biUpload.findUnique({ where: { id: uploadId }, select: { status: true } });
      if (upload && upload.status !== 'COMPLETED') {
        const analysis = await prisma.biAnalysisRequest.findFirst({
          where: { uploadId, status: 'COMPLETED' },
        });
        if (!analysis) {
          return res.status(400).json({
            error: 'Dashboard creation requires a completed BI analysis or a COMPLETED upload.',
          });
        }
      }
    }

    // If no name provided, try looking up default from template registry
    if (!name || !description) {
      const template = await prisma.biDashboardTemplate.findUnique({
        where: { businessType },
        select: { name: true, description: true },
      });
      if (template) {
        if (!name) name = template.name;
        if (!description) description = template.description;
      }
    }

    const dashboard = await prisma.biDashboard.create({
      data: {
        clientId,
        licenseId: licenseId || null,
        uploadId: uploadId || null,
        businessType,
        name: name || `Tableau de bord — ${businessType}`,
        description: description || '',
        status: 'DRAFT',
        createdBy: createdBy || null,
      },
    });

    console.log(`[DASHBOARDS] Created dashboardId=${dashboard.id} for clientId=${clientId}`);
    res.status(201).json({ success: true, data: dashboard });
  } catch (error) {
    console.error('[DASHBOARDS] Create failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ─── PATCH /api/bi/dashboards/:id — Update dashboard ────────────
router.patch('/:id', requireBiAdmin, async (req, res) => {
  try {
    const { name, description, status, metabaseDashboardId } = req.body;
    const existing = await prisma.biDashboard.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Dashboard not found' });

    const data = {};
    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;
    if (metabaseDashboardId !== undefined) {
      // Pointing a row at a master template (every tenant's rows) or at another client's copy
      // would show that data to this client. Copies are linked by provisioning only.
      if (metabaseDashboardId != null) {
        const id = Number(metabaseDashboardId);
        const isMaster = await prisma.biDashboardTemplate.findFirst({ where: { metabaseDashboardId: id }, select: { id: true } });
        const otherRow = await prisma.biDashboard.findFirst({ where: { metabaseDashboardId: id, NOT: { clientId: existing.clientId } }, select: { id: true } });
        if (isMaster || otherRow) {
          return res.status(400).json({ error: 'metabaseDashboardId must be this client\'s own provisioned copy; use /provision.' });
        }
        data.metabaseDashboardId = id;
      } else {
        data.metabaseDashboardId = null;
      }
    }
    if (status !== undefined) {
      const validTransitions = {
        'DRAFT': ['IN_PROGRESS'],
        'IN_PROGRESS': ['READY_FOR_REVIEW'],
        'READY_FOR_REVIEW': ['PUBLISHED', 'DRAFT'],
        'PUBLISHED': ['ARCHIVED'],
        'ARCHIVED': ['DRAFT'],
      };
      const allowed = validTransitions[existing.status];
      if (allowed && !allowed.includes(status)) {
        return res.status(400).json({
          error: `Invalid status transition: ${existing.status} → ${status}. Allowed: ${(allowed || []).join(', ') || 'none'}`,
        });
      }
      data.status = status;
    }
    if (status === 'PUBLISHED') data.assignedAt = new Date();

    const updated = await prisma.biDashboard.update({
      where: { id: req.params.id },
      data,
    });

    if (status === 'PUBLISHED' && existing.status !== 'PUBLISHED') {
      try {
        const client = await prisma.client.findUnique({ where: { id: updated.clientId } });
        await prisma.biNotification.create({
          data: {
            clientId: updated.clientId,
            dashboardId: updated.id,
            type: 'DASHBOARD_READY',
            category: 'DASHBOARD',
            title: 'Your BI Dashboard Is Ready',
            message: `Your business dashboard "${updated.name}" has been reviewed and published. View it in your CarthaPOS account.`,
          },
        });
        console.log(`[DASHBOARDS] Notification created for dashboardId=${updated.id}`);
      } catch (notifErr) {
        console.error('[DASHBOARDS] Notification creation failed:', notifErr.message);
      }
    }

    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('[DASHBOARDS] Update failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ─── DELETE /api/bi/dashboards/:id — Delete dashboard ───────────
router.delete('/:id', requireBiAdmin, async (req, res) => {
  try {
    const existing = await prisma.biDashboard.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Dashboard not found' });

    await prisma.biNotification.deleteMany({ where: { dashboardId: req.params.id } });
    await prisma.biDashboard.delete({ where: { id: req.params.id } });

    res.json({ success: true, message: 'Dashboard deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── GET /api/bi/dashboards/:id/metabase-link — Get Metabase link for dashboard ──
router.get('/:id/metabase-link', requireBiAdmin, async (req, res) => {
  try {
    const dashboard = await prisma.biDashboard.findUnique({ where: { id: req.params.id } });
    if (!dashboard) return res.status(404).json({ error: 'Dashboard not found' });

    if (!dashboard.metabaseDashboardId) {
      return res.json({
        success: true,
        data: { linked: false, metabaseUrl: null, metabaseDashboardId: null },
      });
    }

    res.json({
      success: true,
      data: {
        linked: true,
        metabaseDashboardId: dashboard.metabaseDashboardId,
        metabaseUrl: `${METABASE_BASE_URL}/dashboard/${dashboard.metabaseDashboardId}`,
        metabaseBaseUrl: METABASE_BASE_URL,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── GET /api/bi/dashboards/:id/embed — Signed embed URL for a dashboard ──
// Sign-in and ownership first (a client: its own PUBLISHED dashboard; an admin: any client
// copy, for review). The Metabase dashboard id comes from THIS BiDashboard row, never from
// the request, and is never a master template. The tenant parameter is locked to the row's
// own clientId. No public link is ever created or returned; the portal re-requests a token
// before `expiresAt`.
router.get('/:id/embed', async (req, res) => {
  try {
    const dashboard = await prisma.biDashboard.findUnique({ where: { id: req.params.id } });
    if (!dashboard || !clientMayView(req, dashboard)) return notFound(res, 'Dashboard not found');

    const metabaseDashboardId = dashboard.metabaseDashboardId ?? null;
    const isMaster = metabaseDashboardId != null
      && !!(await prisma.biDashboardTemplate.findFirst({ where: { metabaseDashboardId: Number(metabaseDashboardId) }, select: { id: true } }));

    let embedding = { available: false, enabled: false, embedType: 'signed', iframeUrl: null, expiresAt: null, reason: null };
    if (metabaseDashboardId == null) {
      embedding.reason = 'NOT_PROVISIONED';
    } else if (isMaster) {
      // A master template shows every tenant's rows: never embeddable.
      embedding.reason = 'MASTER_TEMPLATE';
    } else {
      try {
        const signed = signDashboardEmbed({ metabaseDashboardId, tenantId: dashboard.clientId });
        embedding = { available: true, enabled: true, embedType: 'signed', iframeUrl: signed.iframeUrl, expiresAt: signed.expiresAt, refreshAfterSeconds: Math.max(30, signed.ttlSeconds - 60), reason: null };
      } catch (err) {
        embedding.reason = err.status === 503 ? 'EMBEDDING_NOT_CONFIGURED' : 'UNAVAILABLE';
      }
    }
    if (req.bi.isAdmin) {
      // Reviewers may open the client copy in Metabase itself (Metabase login required).
      embedding.metabaseDashboardId = metabaseDashboardId;
      embedding.metabaseUrl = metabaseDashboardId != null && !isMaster ? `${METABASE_BASE_URL}/dashboard/${metabaseDashboardId}` : null;
    }

    res.json({
      success: true,
      data: {
        dashboard: {
          id: dashboard.id,
          name: dashboard.name,
          description: dashboard.description,
          status: dashboard.status,
          businessType: dashboard.businessType,
          createdAt: dashboard.createdAt,
          updatedAt: dashboard.updatedAt,
          publishedAt: dashboard.assignedAt,
        },
        embedding,
      },
    });
  } catch (error) {
    console.error('[DASHBOARDS] Embed info failed:', error);
    res.status(500).json({ error: 'Embed info failed' });
  }
});

// ─── POST /api/bi/dashboards/:id/provision — Provision client dashboard ──
// Deep-copies the master dashboard into a per-client collection INSIDE the
// business-type collection, bakes the tenant filter into each copied card, and
// persists the resulting Metabase dashboard id on the BiDashboard.
// Body: { collectionId (business-type collection), metabaseDashboardId (master),
//         tenantId, businessName }. Master/collection fall back to the registered
// template + discovery. Idempotent: re-running reuses the existing instance.
router.post('/:id/provision', requireBiAdmin, async (req, res) => {
  try {
    // req.body.tenantId is ignored: the tenant is always the dashboard row's own clientId.
    const { dashboard: updated, provisioning: result } = await provisionAndPersistDashboard(prisma, req.params.id, {
      masterDashboardId: req.body?.metabaseDashboardId != null ? Number(req.body.metabaseDashboardId) : null,
      businessCollectionId: req.body?.collectionId != null ? Number(req.body.collectionId) : null,
      businessName: req.body?.businessName || null,
    });

    res.json({
      success: true,
      data: {
        dashboard: updated,
        provisioning: result,
      },
      message: result.reused
        ? `Provisioning reused existing client dashboard (Metabase #${result.metabaseDashboardId}).`
        : `Client dashboard created (Metabase #${result.metabaseDashboardId}) with ${result.cardCount} tenant-filtered cards.`,
    });
  } catch (error) {
    console.error('[DASHBOARDS] Provision failed:', error.message);
    const status = error.status || (/template|master|not found|not configured|collection/i.test(error.message) ? 400 : 500);
    res.status(status).json({ error: error.message, problems: error.problems || undefined });
  }
});

module.exports = router;
