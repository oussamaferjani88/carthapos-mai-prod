/**
 * THE access rule of every API route, in one place (deny by default: see routeGuard.js).
 *
 * Kinds:
 *   public(why)               anyone, no session (each has its reason)
 *   signedIn(why)             any active signed-in user; the handler only shows its own data
 *   staff(permission)         SUPER_ADMIN, or ADMIN / MANAGER / BI_SPECIALIST holding the permission
 *   staffOrOwner(perm, why)   staff with the permission (req.accessScope='all'), or a CLIENT
 *                             that owns a client (req.accessScope='own': the handler restricts
 *                             to that client's rows; another client's id answers 404)
 *   userAdmin()               SUPER_ADMIN or ADMIN (user management; limits in routes/users.js)
 *   superAdmin(why)           SUPER_ADMIN only
 *   bi(why)                   BI mounts: biAuthenticate + per-route BI roles and ownership
 *                             (middleware/bi-auth.js, covered by bi-route-tests.cjs)
 * A CLIENT is never staff: it passes only public, signedIn and staffOrOwner rules.
 */
const public_ = (why) => ({ kind: 'public', why });
const signedIn = (why) => ({ kind: 'signedIn', why });
const staff = (permission) => ({ kind: 'staff', permission });
const staffOrOwner = (permission, why) => ({ kind: 'staffOrOwner', permission, why });
const userAdmin = () => ({ kind: 'userAdmin' });
const superAdmin = (why) => ({ kind: 'superAdmin', why });
const bi = (why) => ({ kind: 'bi', why });

const LEGACY = superAdmin('legacy module API: no caller in admin, portal or POS (the POS is offline); rows are not tenant-scoped');

const RULES = {
  'GET /api/health': public_('health check'),
  // ── auth ──
  'POST /api/auth/register': public_('client sign-up (routes/auth.js)'),
  'POST /api/auth/login': public_('sign-in; rate-limited'),
  'POST /api/auth/logout': public_('sign-out; revokes the token when one is sent'),
  'GET /api/auth/verify-email': public_('the e-mail verification link (one-time token)'),
  'POST /api/auth/verify-email': public_('e-mail verification (one-time token)'),
  'POST /api/auth/resend-verification': public_('same answer for every address; rate-limited'),
  'GET /api/auth/invite': public_('reads an invitation by its one-time token (to prefill the form)'),
  'POST /api/auth/accept-invite': public_('creates the account of an admin-created client from its one-time invitation'),
  'GET /api/auth/me': signedIn('the caller itself'),
  'PUT /api/auth/password': signedIn('the caller changes its own password (current one required)'),
  'POST /api/auth/password-reset/request': public_('same answer for every address; rate-limited; needs a mail transport'),
  'POST /api/auth/password-reset/confirm': public_('one-time reset token; rate-limited'),
  // ── users (staff accounts) ──
  // An ADMIN manages every staff account except a SUPER_ADMIN (limits in routes/users.js).
  'GET /api/users/permissions': userAdmin(),
  'GET /api/users': userAdmin(),
  'GET /api/users/stats': userAdmin(),
  'GET /api/users/:id': userAdmin(),
  'POST /api/users': userAdmin(),
  'PUT /api/users/:id/permissions': userAdmin(),
  'PUT /api/users/:id': userAdmin(),
  'DELETE /api/users/:id': userAdmin(),
  // ── admin back-office: audit log and dashboard numbers ──
  'GET /api/admin/audit-log': staff('audit.view'),
  'GET /api/admin/stats': staff('dashboard.view'),
  // ── clients ──
  'GET /api/clients': staffOrOwner('clients.view', 'a client sees only its own client row'),
  'GET /api/clients/:id': staffOrOwner('clients.view', 'a client sees only its own client row'),
  'POST /api/clients': staff('clients.create'),
  'POST /api/clients/:id/invite': staff('clients.update'),
  'PUT /api/clients/:id': staff('clients.update'),
  'DELETE /api/clients/:id': staff('clients.delete'),
  'POST /api/clients/:id/restore': staff('clients.delete'),
  // ── sales of CarthaPOS, commissions, affiliates ──
  'GET /api/sales': staff('sales.view'),
  'POST /api/sales': staff('sales.manage'),
  'POST /api/sales/:id/cancel': staff('sales.manage'),
  'PUT /api/sales/commission-rate': staff('sales.manage'),
  'PUT /api/sales/affiliates/:id/rate': staff('sales.manage'),
  'POST /api/sales/commissions/:id/paid': staff('sales.manage'),
  'POST /api/sales/commissions/:id/unpaid': staff('sales.manage'),
  'GET /api/affiliate/me': signedIn("the caller's own code and commissions"),
  // ── licences ──
  'POST /api/licenses/activate-by-key': public_('POS runtime: first launch of the generic installer; the activation key is the secret, a key bound to another machine is refused (activationService)'),
  'POST /api/licenses/client-config': public_('POS runtime: the activated POS fetches its latest signed config; answered only for the bound machine fingerprint (activationService)'),
  'GET /api/licenses/active': staff('licenses.view'),
  'GET /api/licenses/expiring': staff('licenses.view'),
  'GET /api/licenses/key/:licenseKey': staff('licenses.view'),
  'GET /api/licenses/client/:clientId': staffOrOwner('licenses.view', 'a client only its own client id'),
  'GET /api/licenses': staffOrOwner('licenses.view', 'a client sees only its own licences'),
  'GET /api/licenses/:id': staffOrOwner('licenses.view', 'a client sees only its own licences'),
  'GET /api/licenses/:id/history': staff('licenses.view'),
  'POST /api/licenses': staffOrOwner('licenses.create', 'a client creates licences only for its own client (clientId forced)'),
  'POST /api/licenses/admin-create': staff('licenses.create'),
  'PUT /api/licenses/:id': staff('licenses.update'),
  'PUT /api/licenses/:id/configuration': staff('licenses.update'),
  'PATCH /api/licenses/:id/toggle': staff('licenses.update'),
  'DELETE /api/licenses/:id': staff('licenses.delete'),
  'POST /api/licenses/:id/generate-file': public_('POS runtime: the re-signed file after online activation; without a staff session it re-signs only the identity already bound (licenseController)'),
  'POST /api/licenses/:id/regenerate': staff('licenses.update'),
  'POST /api/licenses/:id/activate': public_('POS runtime: online activation; binding and transfer limits in licenseService'),
  'POST /api/licenses/:id/deactivate': staff('licenses.update'),
  'POST /api/licenses/:id/validate': public_('POS runtime: online validation'),
  'POST /api/licenses/:id/suspend': staff('licenses.suspend'),
  'POST /api/licenses/:id/resume': staff('licenses.update'),
  'POST /api/licenses/:id/revoke': staff('licenses.revoke'),
  'POST /api/licenses/:id/renew': staff('licenses.update'),
  'POST /api/licenses/:id/extend': staff('licenses.update'),
  'POST /api/licenses/:id/transfer': staff('licenses.update'),
  'POST /api/licenses/:id/reset-binding': staff('licenses.update'),
  'POST /api/licenses/:id/replace': staff('licenses.update'),
  'PUT /api/licenses/:id/modules': staff('licenses.update'),
  'POST /api/licenses/:id/modules/:moduleId': staff('licenses.update'),
  'DELETE /api/licenses/:id/modules/:moduleId': staff('licenses.update'),
  'PATCH /api/licenses/:id/modules/:moduleId/toggle': staff('licenses.update'),
  // ── module catalogue ──
  'GET /api/modules': signedIn('the module catalogue: names and prices, no client data'),
  'GET /api/modules/by-category': signedIn('the module catalogue: names and prices, no client data'),
  'GET /api/modules/catalog': signedIn('the module catalogue: names and prices, no client data'),
  'GET /api/modules/:id': signedIn('the module catalogue: names and prices, no client data'),
  'POST /api/modules': staff('modules.manage'),
  'PUT /api/modules/:id': staff('modules.manage'),
  'DELETE /api/modules/:id': staff('modules.manage'),
  // ── USB (the server's own drives) ──
  'GET /api/usb/drives': staff('usb.view'),
  'POST /api/usb/write-license': staff('usb.write'),
  'GET /api/usb/verify-license/:drivePath(*)': staff('usb.view'),
  // ── POS generation (handlers also check the licence: utils/access.js licenceForRequest) ──
  'POST /api/pos/generate': staffOrOwner('pos.generate', 'a client generates only for its own licence'),
  'GET /api/pos/build-status/:licenseId': staffOrOwner('pos.view', 'a client only for its own licence'),
  'DELETE /api/pos/cleanup/:licenseId': staff('pos.build'),
  'POST /api/pos/build': staff('pos.build'),
  'GET /api/pos/templates': signedIn('template list, no paths'),
  'GET /api/pos/download': staffOrOwner('pos.view', 'a client downloads only its own POS'),
  'GET /api/pos/download-url': staffOrOwner('pos.view', 'a 5-minute signed link to its own POS installer'),
  'GET /api/pos/download/signed': public_('the signed 5-minute single-licence link is the authorisation (services/signedLinks.js)'),
  'GET /api/pos/sectors': signedIn('sector list'),
  'POST /api/direct-convert': staff('pos.generate'),
  'POST /api/quick-test': staff('pos.generate'),
  'POST /api/run-seed': superAdmin('seeds the module catalogue'),
  // ── legacy module routers ──
  'GET /api/takeaway/orders': LEGACY,
  'POST /api/takeaway/orders': LEGACY,
  'PUT /api/takeaway/orders/:id/status': LEGACY,
  'GET /api/takeaway/stats': LEGACY,
  'GET /api/loyalty/customers': LEGACY,
  'POST /api/loyalty/points/add': LEGACY,
  'POST /api/loyalty/points/redeem': LEGACY,
  'GET /api/loyalty/transactions/:customerId': LEGACY,
  'GET /api/loyalty/stats': LEGACY,
  'POST /api/barcode/generate': LEGACY,
  'POST /api/barcode/scan': LEGACY,
  'GET /api/barcode/products': LEGACY,
  'POST /api/barcode/print': LEGACY,
  'GET /api/suppliers': LEGACY,
  'GET /api/suppliers/:id': LEGACY,
  'POST /api/suppliers': LEGACY,
  'PUT /api/suppliers/:id': LEGACY,
  'DELETE /api/suppliers/:id': LEGACY,
  'GET /api/suppliers/:id/orders': LEGACY,
  'POST /api/suppliers/:id/orders': LEGACY,
  'GET /api/menu-management': LEGACY,
  'GET /api/menu-management/categories': LEGACY,
  'POST /api/menu-management/categories': LEGACY,
  'PUT /api/menu-management/categories/:id': LEGACY,
  'DELETE /api/menu-management/categories/:id': LEGACY,
  'GET /api/menu-management/items': LEGACY,
  'GET /api/menu-management/items/:id': LEGACY,
  'POST /api/menu-management/items': LEGACY,
  'PUT /api/menu-management/items/:id': LEGACY,
  'DELETE /api/menu-management/items/:id': LEGACY,
  'POST /api/menu-management/items/:id/toggle-availability': LEGACY,
  'GET /api/quick-service/presets': LEGACY,
  'POST /api/quick-service/presets': LEGACY,
  'PUT /api/quick-service/presets/:id': LEGACY,
  'DELETE /api/quick-service/presets/:id': LEGACY,
  'POST /api/quick-service/presets/:id/use': LEGACY,
  'GET /api/quick-service/popular-items': LEGACY,
  'GET /api/quick-service/stats': LEGACY,
  'POST /api/quick-service/quick-sale': LEGACY,
  'GET /api/payment-advanced/methods': LEGACY,
  'POST /api/payment-advanced/process': LEGACY,
  'GET /api/payment-advanced/transactions': LEGACY,
  'GET /api/payment-advanced/terminals': LEGACY,
  'POST /api/payment-advanced/refund': LEGACY,
  'GET /api/payment-advanced/stats': LEGACY,
  'GET /api/gift-cards': LEGACY,
  'GET /api/gift-cards/:id': LEGACY,
  'POST /api/gift-cards': LEGACY,
  'PUT /api/gift-cards/:id': LEGACY,
  'POST /api/gift-cards/:id/use': LEGACY,
  'POST /api/gift-cards/:id/reload': LEGACY,
  'GET /api/gift-cards/check/:card_number': LEGACY,
  'POST /api/gift-cards/:id/deactivate': LEGACY,
  'GET /api/gift-cards/stats': LEGACY,
  'GET /api/prescriptions': LEGACY,
  'GET /api/prescriptions/:id': LEGACY,
  'POST /api/prescriptions': LEGACY,
  'PUT /api/prescriptions/:id': LEGACY,
  'POST /api/prescriptions/:id/dispense': LEGACY,
  'POST /api/prescriptions/:id/cancel': LEGACY,
  'GET /api/prescriptions/medications/search': LEGACY,
  'GET /api/prescriptions/stats': LEGACY,
  'GET /api/production': LEGACY,
  'GET /api/production/:id': LEGACY,
  'POST /api/production': LEGACY,
  'PUT /api/production/:id': LEGACY,
  'POST /api/production/:id/start': LEGACY,
  'POST /api/production/:id/complete': LEGACY,
  'GET /api/production/recipes': LEGACY,
  'GET /api/production/stats': LEGACY,
  // ── BI: the signed download link (app-level, before the BI mount) ──
  'GET /api/bi-uploads/:id/download': public_('signed 5-minute single-upload link checked in the handler (?dl=); without it the request falls through to the BI route, which signs in'),
};

const MOUNT_RULES = {
  '/api/bi-requests': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi-uploads': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/debug': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/dashboards': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/dashboard': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/dashboard-templates': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/metabase': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/notifications': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/analysis': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/analytics': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/reviews': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/review': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/assignments': bi('biAuthenticate; requireBiAdmin or ownership per route'),
  '/api/bi/stats': bi('biAuthenticate; requireBiAdmin or ownership per route'),
};

function describeRule(r) {
  if (!r) return 'NONE';
  switch (r.kind) {
    case 'public': return `public (${r.why})`;
    case 'signedIn': return `signed in (${r.why})`;
    case 'staff': return `staff: ${r.permission}`;
    case 'staffOrOwner': return `staff: ${r.permission}; client: own (${r.why})`;
    case 'userAdmin': return 'SUPER_ADMIN or ADMIN';
    case 'superAdmin': return `SUPER_ADMIN (${r.why})`;
    case 'bi': return `BI (${r.why})`;
    default: return r.kind;
  }
}

module.exports = { RULES, MOUNT_RULES, describeRule, kinds: { public_, signedIn, staff, staffOrOwner, userAdmin, superAdmin, bi } };
