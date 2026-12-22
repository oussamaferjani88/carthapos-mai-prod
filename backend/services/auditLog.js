/**
 * Append-only admin audit log (admin_audit_logs; a database trigger refuses UPDATE/DELETE).
 *
 * Two ways in:
 *  - AUDITED_ROUTES below: every request to one of these routes is recorded when its
 *    response is sent, with the real actor (from the verified session), the target id (from
 *    the URL, or one the handler sets in res.locals.auditTargetId), the HTTP status and the
 *    result: SUCCESS (2xx), DENIED (401/403, including refusals by the route guard),
 *    FAILURE (anything else). One map, so a reviewer sees what is audited.
 *  - record(req, entry) for events that are not a route (login failures and lockouts,
 *    password changes): routes/auth.js.
 * Recording never breaks a request: errors are logged and swallowed.
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const AUDITED_ROUTES = {
  // clients
  'POST /api/clients': ['client.create', 'client'],
  'PUT /api/clients/:id': ['client.update', 'client'],
  'DELETE /api/clients/:id': ['client.delete', 'client'],
  'POST /api/clients/:id/invite': ['client.invite', 'client'],
  'POST /api/clients/:id/restore': ['client.restore', 'client'],
  // sales and commissions
  'POST /api/sales': ['sale.record', 'sale'],
  'POST /api/sales/:id/cancel': ['sale.cancel', 'sale'],
  'PUT /api/sales/commission-rate': ['commission.rate', 'setting'],
  'PUT /api/sales/affiliates/:id/rate': ['commission.rate', 'user'],
  'POST /api/sales/commissions/:id/paid': ['commission.paid', 'commission'],
  'POST /api/sales/commissions/:id/unpaid': ['commission.unpaid', 'commission'],
  // licences
  'POST /api/licenses': ['licence.issue', 'licence'],
  'POST /api/licenses/admin-create': ['licence.issue', 'licence'],
  'PUT /api/licenses/:id': ['licence.update', 'licence'],
  'PUT /api/licenses/:id/configuration': ['licence.configuration', 'licence'],
  'PATCH /api/licenses/:id/toggle': ['licence.toggle', 'licence'],
  'DELETE /api/licenses/:id': ['licence.delete', 'licence'],
  'POST /api/licenses/:id/regenerate': ['licence.reissue', 'licence'],
  'POST /api/licenses/:id/deactivate': ['licence.deactivate', 'licence'],
  'POST /api/licenses/:id/suspend': ['licence.suspend', 'licence'],
  'POST /api/licenses/:id/resume': ['licence.resume', 'licence'],
  'POST /api/licenses/:id/revoke': ['licence.revoke', 'licence'],
  'POST /api/licenses/:id/renew': ['licence.renew', 'licence'],
  'POST /api/licenses/:id/extend': ['licence.extend', 'licence'],
  'POST /api/licenses/:id/transfer': ['licence.transfer', 'licence'],
  'POST /api/licenses/:id/reset-binding': ['licence.reset-binding', 'licence'],
  'POST /api/licenses/:id/replace': ['licence.reissue', 'licence'],
  'PUT /api/licenses/:id/modules': ['licence.modules', 'licence'],
  'POST /api/licenses/:id/modules/:moduleId': ['licence.modules', 'licence'],
  'DELETE /api/licenses/:id/modules/:moduleId': ['licence.modules', 'licence'],
  'PATCH /api/licenses/:id/modules/:moduleId/toggle': ['licence.modules', 'licence'],
  // users and permissions
  'POST /api/users': ['user.create', 'user'],
  'PUT /api/users/:id': ['user.update', 'user'],
  'PUT /api/users/:id/permissions': ['user.permissions', 'user'],
  'DELETE /api/users/:id': ['user.delete', 'user'],
  // POS files and generation
  'POST /api/pos/generate': ['pos.generate', 'licence'],
  'POST /api/pos/build': ['pos.build', 'licence'],
  'DELETE /api/pos/cleanup/:licenseId': ['pos.cleanup', 'licence'],
  'GET /api/pos/download': ['pos.download', 'licence'],
  'POST /api/usb/write-license': ['usb.write-license', 'licence'],
  // BI
  'POST /api/bi/dashboards/:id/publish': ['bi.publish', 'bi-dashboard'],
  'POST /api/bi/dashboard/:id/publish': ['bi.publish', 'bi-dashboard'],
};

const resultOf = (status) => (status >= 200 && status < 300 ? 'SUCCESS' : status === 401 || status === 403 ? 'DENIED' : 'FAILURE');
const ipOf = (req) => String(req.ip || (req.socket && req.socket.remoteAddress) || '').slice(0, 64);

async function write(row) {
  try {
    await prisma.adminAuditLog.create({ data: row });
  } catch (err) {
    console.error(`[AUDIT] could not record ${row.action}: ${err.message}`);
  }
}

/** Record one event (not a route). The actor is the signed-in user when there is one. */
async function record(req, { action, targetType = null, targetId = null, result = 'SUCCESS', status = null, details = null, actor = null }) {
  const a = actor || req.user || null;
  await write({
    actorId: a ? a.id : null,
    actorUsername: a ? a.username : null,
    actorRole: a ? a.role : null,
    action,
    targetType,
    targetId: targetId ? String(targetId).slice(0, 120) : null,
    result,
    status,
    ip: ipOf(req),
    details: details || undefined,
  });
}

/**
 * Middleware (before the route guard): records the audited routes when the response ends.
 * The route guard sets req.routeEntry / req.routeParams for the route Express dispatches to.
 */
function auditMiddleware(req, res, next) {
  // A created record has no id in the URL: take it from the JSON answer.
  const json = res.json.bind(res);
  res.json = (body) => {
    try {
      const id = body && (body.id || (body.data && body.data.id));
      if (id && !res.locals.auditTargetId) res.locals.auditTargetId = String(id);
    } catch { /* not an object */ }
    return json(body);
  };
  res.on('finish', () => {
    const entry = req.routeEntry;
    if (!entry) return;
    const spec = AUDITED_ROUTES[`${entry.method} ${entry.path}`];
    if (!spec) return;
    const params = req.routeParams || {};
    const targetId = params.id || params.licenseId || req.query.licenseId || (req.body && req.body.licenseId) || res.locals.auditTargetId || null;
    const details = { path: String(req.originalUrl || '').split('?')[0].slice(0, 200) };
    if (res.locals.auditDetails) Object.assign(details, res.locals.auditDetails);
    if (req.body && typeof req.body === 'object') {
      for (const k of ['role', 'isActive', 'modules', 'reason', 'days', 'expirationDate', 'name', 'email', 'username']) {
        if (req.body[k] !== undefined) details[k] = req.body[k];
      }
    }
    record(req, { action: spec[0], targetType: spec[1], targetId, result: resultOf(res.statusCode), status: res.statusCode, details });
  });
  next();
}

/** "username [ROLE] id": the actor string written to licence histories. */
function actorLabel(user) {
  if (!user) return 'unknown';
  return `${user.username} [${user.role}] ${user.id}`;
}

module.exports = { record, auditMiddleware, actorLabel, AUDITED_ROUTES, prisma };
