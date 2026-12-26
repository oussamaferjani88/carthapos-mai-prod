/**
 * The access rule of EVERY IPC channel of the main process (SHIP_PLAN.md §7, M7 / M7b).
 *
 * `installIpcGuard(ipcMain)` replaces `ipcMain.handle` so that every handler, whatever
 * file registers it, is wrapped by the rule of its channel in ACCESS. A channel with no
 * rule is a startup error ("registered without an access rule"): a new channel cannot be
 * added unprotected; tests/unit/ipcAccessGuard.test.js registers every handler of the
 * app through the guard.
 *
 * Rules:
 *   - public(reason)  no session needed: login, first-run setup, licence and boot only
 *                     (the PUBLIC list below; each says why);
 *   - SESSION         a signed-in session (reads; handlers that make finer checks inside);
 *   - ADMIN           a session whose role is admin or superadmin (settings changes);
 *   - perm([m, a], …) a session allowed action `a` on module `m` (any of the pairs).
 *                     The template's model (src/lib/permissions.js, RBAC_SPEC.md §2-4):
 *                     Écriture on a module = create + update + delete; the till
 *                     (`caisse`) is the `sales` module; `products` is `inventory`;
 *
 * Success behaviour is untouched: an allowed call runs the original handler with the
 * original arguments. A refused call throws a clear French error before the handler.
 *
 * LICENCE MODULES (MODULES_AUDIT.md item 4): a channel listed in CHANNEL_MODULES belongs
 * to a licence module (any of the listed ids). After its session / permission rule, the
 * guard asks the SIGNED licence (security/enabledModules.cjs) and refuses with
 * « Module non inclus dans la licence » when none of them is enabled. The mandatory
 * modules (user management included) are always enabled, so their channels never are.
 */

const { tr } = require('../i18n/index.cjs');
const { requireSession, requirePermission } = require('./session.cjs');
const { isAdminRole } = require('./permissions.cjs');

const ADMIN_ONLY = 'Accès refusé: réservé aux administrateurs';

const public_ = (reason) => Object.freeze({ type: 'public', reason });
const SESSION = Object.freeze({ type: 'session' });
const ADMIN = Object.freeze({ type: 'admin' });
const perm = (...anyOf) => Object.freeze({ type: 'permission', anyOf });

function requireAdmin(event) {
  const session = requireSession(event);
  if (!isAdminRole(session.role)) throw new Error(tr(ADMIN_ONLY));
  return session;
}

/**
 * The channels callable WITHOUT a session. Nothing else is.
 */
const PUBLIC = Object.freeze({
  // Boot (before the login screen)
  'get-app-config': public_('boot: theme, business name and layout of the login screen'),
  'app:language': public_('the language of every screen, licence and login included; only fr, en or ar is saved'),
  'settings:getAll': public_('login and lock screen read the auto-lock settings; without a session only PUBLIC_SETTING_KEYS are returned (ipc-app-handlers.cjs)'),
  'log-error': public_('renderer error log, also before login'),
  // Licence (the licence screen comes before the login)
  'license:enabled-modules': public_('licence: modules of the signed licence'),
  'validate-license': public_('licence screen'),
  'activate-license': public_('licence screen (online activation)'),
  'license:activate-with-key': public_('licence screen of the generic installer: the activation key from the portal (the server binds it to this machine)'),
  'detect-usb-drives': public_('licence screen (licence key on a USB stick)'),
  // Backups: a shop comes back on a new PC before any account exists
  'backup:look-at': public_('setup: choosing a backup on a new PC; signed-in admins only once an account exists (handler)'),
  'backup:restore': public_('setup: restoring it; signed-in admins only once an account exists (handler)'),
  // First-run setup (SetupWizard.jsx)
  'needs-first-time-setup': public_('setup: is the wizard needed'),
  'needs-admin-password-reset': public_('setup: forced admin password reset'),
  'create-admin-user': public_('setup: refused once the first run is done (handler)'),
  'update-admin-password': public_('setup reset flow; signed-in admins only otherwise (handler)'),
  'validate-password': public_('setup: password strength'),
  'validate-password-detailed': public_('setup: password strength'),
  // Login (UserSelectScreen, AuthKeyboard, LockScreen)
  'get-active-users-for-login': public_('login: user cards (name, avatar, role, PIN and lock state; no e-mail, phone or badge)'),
  'get-recent-logins': public_('login: recent users'),
  'authenticate-user': public_('login by password'),
  'authenticate-by-pin': public_('login by PIN'),
  'auth-session-set': public_('resume after restart: needs the token issued at login (session.cjs)'),
  'validate-user-exists': public_('resume after restart: AuthContext checks the stored user is still active before auth-session-set (returns a boolean only)'),
  'auth-session-ping': public_('reports whether a session exists'),
  'auth-session-clear': public_('sign out'),
  logout: public_('sign out'),
});

/** Data-changing channels and the session permission they need. */
const RULES = Object.freeze({
  // Sales and the open ticket (ipc-sales-handlers.cjs)
  'add-sale': perm(['sales', 'create']),
  'complete-pending-sale': perm(['sales', 'update']),
  'cancel-sale': perm(['sales', 'update']),
  'hold-order': perm(['sales', 'create']),
  'restore-held-order': perm(['sales', 'update']),
  'delete-held-order': perm(['sales', 'delete']),
  // Till / register (ipc-cash-register-handlers.cjs; the Z report closes the shift)
  'caisse:open-shift': perm(['sales', 'create']),
  'caisse:close-shift': perm(['sales', 'update']),
  'report:z-report': perm(['sales', 'update']),
  // Cash drawer: opened from the till (Sales.jsx, shortcuts.js); tested from the hardware settings
  'hardware:openCashDrawer': perm(['sales', 'update']),
  'log-cash-drawer-event': perm(['sales', 'update']),
  // Printing (ipc-printing-handlers.cjs)
  'print:receipt': perm(['sales', 'read']),
  'print:kitchen-order': perm(['kitchen', 'read']),
  'hardware:testCashDrawer': perm(['settings', 'update']),
  // Stock (ipc-stock-handlers.cjs)
  'stock:adjust': perm(['inventory', 'update']),
  'stock:add-movement': perm(['inventory', 'create']),
  // Products and families (ipc-database-handlers.cjs)
  'add-product': perm(['inventory', 'create']),
  'update-product': perm(['inventory', 'update']),
  'delete-product': perm(['inventory', 'delete']),
  'update-product-family': perm(['inventory', 'update']),
  'add-family': perm(['inventory', 'create']),
  'delete-family': perm(['inventory', 'delete']),
  // Customers (ipc-customer-handlers.cjs)
  'add-customer': perm(['customers', 'create'], ['appointments', 'create'], ['tables', 'create']),
  'update-customer': perm(['customers', 'update']),
  'delete-customer': perm(['customers', 'delete']),
  'toggle-customer-active': perm(['customers', 'update']),
  // Tables, zones, reservations (Tables.jsx). The till also frees / occupies a table (Sales.jsx).
  'add-table': perm(['tables', 'create']),
  'bulk-add-tables': perm(['tables', 'create']),
  'update-table': perm(['tables', 'update']),
  'update-table-status': perm(['tables', 'update'], ['sales', 'update']),
  'delete-table': perm(['tables', 'delete']),
  'add-zone': perm(['tables', 'create']),
  'update-zone': perm(['tables', 'update']),
  'delete-zone': perm(['tables', 'delete']),
  'add-reservation': perm(['tables', 'create']),
  'update-reservation': perm(['tables', 'update']),
  'delete-reservation': perm(['tables', 'delete']),
  // Kitchen (Kitchen.jsx; the till sends and cancels a sale's orders)
  'add-kitchen-order': perm(['kitchen', 'create'], ['sales', 'create']),
  'update-kitchen-order-status': perm(['kitchen', 'update']),
  'kitchen:batch-status': perm(['kitchen', 'update']),
  'kitchen:cancel-order': perm(['kitchen', 'update']),
  'kitchen:cancel-sale-orders': perm(['kitchen', 'update'], ['sales', 'update']),
  'kitchen:auto-promote-priorities': perm(['kitchen', 'update']),
  'kitchen:delete-order': perm(['kitchen', 'delete']),
  'add-kitchen-department': perm(['kitchen', 'create']),
  'update-kitchen-department': perm(['kitchen', 'update']),
  'delete-kitchen-department': perm(['kitchen', 'delete']),
  // Suppliers (Suppliers.jsx; Inventory.jsx creates one from the product form)
  'add-supplier': perm(['suppliers', 'create'], ['inventory', 'create']),
  'update-supplier': perm(['suppliers', 'update'], ['inventory', 'update']),
  'update-supplier-status': perm(['suppliers', 'update'], ['inventory', 'update']),
  'delete-supplier': perm(['suppliers', 'delete'], ['inventory', 'delete']),
  // Appointments and services (Appointments.jsx, Services.jsx)
  'add-appointment': perm(['appointments', 'create']),
  'update-appointment': perm(['appointments', 'update']),
  'update-appointment-status': perm(['appointments', 'update']),
  'add-service': perm(['services', 'create']),
  'update-service': perm(['services', 'update']),
  'delete-service': perm(['services', 'delete']),
  // BI export (Reports.jsx): a full data export is Écriture on the reports
  'bi:export': perm(['reports', 'create']),
  // The designed Sales page (ipc-pos-sales-handlers.cjs, M5): reads need Lecture, the
  // catalogue also for a stock clerk; parking and paying need sales Écriture.
  'pos:catalog': perm(['sales', 'read'], ['inventory', 'read']),
  'pos:product-images': perm(['sales', 'read'], ['inventory', 'read']),
  'pos:find-products': perm(['sales', 'read'], ['inventory', 'read']),
  'pos:register': perm(['sales', 'read']),
  'pos:held-tickets': perm(['sales', 'read']),
  'pos:hold-ticket': perm(['sales', 'create']),
  'pos:appointment-ticket': perm(['sales', 'create']),
  'pos:recall-ticket': perm(['sales', 'update']),
  'pos:table-order': perm(['sales', 'update']),
  'pos:checkout': perm(['sales', 'create']),
  // The ticket's customer and the loyalty programme (ipc-pos-loyalty-handlers.cjs)
  'pos:sale-customers': perm(['sales', 'read'], ['appointments', 'read'], ['tables', 'create'], ['tables', 'update']),
  'pos:loyalty': perm(['loyalty', 'read'], ['sales', 'read'], ['customers', 'read']),
  'pos:loyalty-save': perm(['loyalty', 'update']),
  'pos:loyalty-reward-save': perm(['loyalty', 'update']),
  'pos:loyalty-reward-delete': perm(['loyalty', 'delete']),
  'pos:loyalty-adjust': perm(['loyalty', 'update']),
  'pos:loyalty-history': perm(['loyalty', 'read'], ['customers', 'read']),
  // Promotions are prices: they go with the products. The till only checks a code.
  'pos:promotions': perm(['inventory', 'read']),
  'pos:promotion-save': perm(['inventory', 'update']),
  'pos:promotion-delete': perm(['inventory', 'delete']),
  'pos:coupon': perm(['sales', 'create']),
  // Recipes and production (production/recipes.cjs)
  'production:list': perm(['production', 'read']),
  'production:recipe-save': perm(['production', 'update']),
  'production:recipe-delete': perm(['production', 'update']),
  'production:ingredient-save': perm(['production', 'update']),
  'production:make': perm(['production', 'create']),
  'production:cancel': perm(['production', 'update']),
  'production:loss': perm(['production', 'create']),
  // Batch numbers and expiry dates (stock/batches.cjs)
  'pos:batches': perm(['inventory', 'read']),
  'pos:batch-save': perm(['inventory', 'update']),
  'pos:batch-remove': perm(['inventory', 'update']),
  'pos:batch-trace': perm(['inventory', 'read']),
  'pos:batch-warning': perm(['inventory', 'update']),
  // The shop's scale and its labels (scale/scaleLabels.cjs)
  'scale:setup': perm(['sales', 'read'], ['settings', 'read']),
  'scale:label-add': perm(['settings', 'update']),
  'scale:label-remove': perm(['settings', 'update']),
  'scale:device-save': perm(['settings', 'update']),
  'scale:want': perm(['sales', 'read'], ['settings', 'read']),
  'scale:ports': perm(['settings', 'read']),
  // Giving money back changes past takings: sales Écriture, reading the tickets included.
  'pos:refund-search': perm(['sales', 'update']),
  'pos:refund-sale': perm(['sales', 'update']),
  'pos:refund': perm(['sales', 'update']),
  // Supplements and set menus are products; takeaway orders are sales.
  'pos:options-setup': perm(['inventory', 'read']),
  'pos:options-save': perm(['inventory', 'update']),
  'pos:options-delete': perm(['inventory', 'delete']),
  'pos:menu-save': perm(['inventory', 'create']),
  'pos:menu-on-sale': perm(['inventory', 'update']),
  'pos:takeaway-orders': perm(['sales', 'read']),
  'pos:takeaway-handover': perm(['sales', 'update']),
  // The designed Stock page (ipc-pos-stock-handlers.cjs, M6): Lecture / Écriture on inventory.
  'pos:stock-list': perm(['inventory', 'read']),
  'pos:stock-adjust': perm(['inventory', 'update']),
  'pos:stock-restock': perm(['inventory', 'update']),
  'pos:stock-set-threshold': perm(['inventory', 'update']),
  // Supplier deliveries and payments, counting the shop (same file)
  'pos:purchases': perm(['suppliers', 'read'], ['inventory', 'read']),
  'pos:supplier-accounts': perm(['suppliers', 'read'], ['inventory', 'read']),
  'pos:purchase-receive': perm(['inventory', 'update']),
  'pos:purchase-cancel': perm(['inventory', 'update']),
  'pos:supplier-pay': perm(['suppliers', 'update']),
  'pos:count-current': perm(['inventory', 'read']),
  'pos:count-history': perm(['inventory', 'read']),
  'pos:count-start': perm(['inventory', 'update']),
  'pos:count-set': perm(['inventory', 'update']),
  'pos:count-cancel': perm(['inventory', 'update']),
  'pos:count-close': perm(['inventory', 'update']),
  // Sizes and colours; a product list (updating what exists also asks for `update`: the handler)
  'pos:variants-save': perm(['inventory', 'update']),
  'pos:catalogue-import': perm(['inventory', 'create']),
  'pos:kitchen-families': perm(['inventory', 'read']),
  'pos:kitchen-families-save': perm(['inventory', 'update']),
  // Dashboard reads (the handlers check it too: ipc-dashboard-handlers.cjs)
  'dashboard:kpis': perm(['dashboard', 'read']),
  'dashboard:revenue-series': perm(['dashboard', 'read']),
  'dashboard:intraday': perm(['dashboard', 'read']),
  'dashboard:best-sellers': perm(['dashboard', 'read']),
  'dashboard:recent-transactions': perm(['dashboard', 'read']),
  'dashboard:inventory': perm(['dashboard', 'read']),
  'dashboard:register': perm(['dashboard', 'read']),
});

/**
 * Reads that need the module's Lecture (M6 security follow-up b), not only a session.
 * Where another screen needs the same read, its module is an alternative (the till's
 * customer picker reads the customers, Settings reads the VAT rates...).
 */
const READ_RULES = Object.freeze({
  'caisse:get-active-shift': perm(['sales', 'read']),
  'caisse:get-shift-history': perm(['sales', 'read']),
  'caisse:get-shift-detail': perm(['sales', 'read']),
  'caisse:get-sales-totals-for-shift': perm(['sales', 'read']),
  'get-sales': perm(['sales', 'read']),
  'get-sale-details': perm(['sales', 'read']),
  'get-held-orders': perm(['sales', 'read']),
  'get-sales-history': perm(['sales', 'read']),
  'get-sale-items': perm(['sales', 'read']),
  'get-sales-data': perm(['sales', 'read'], ['reports', 'read']),
  'get-products': perm(['sales', 'read'], ['inventory', 'read'], ['barcode', 'read']),
  'get-families': perm(['sales', 'read'], ['inventory', 'read']),
  'get-vat-rates': perm(['sales', 'read'], ['inventory', 'read'], ['settings', 'read']),
  'stock:get-movements': perm(['inventory', 'read']),
  'stock:get-summary': perm(['inventory', 'read']),
  'stock:get-product-movements': perm(['inventory', 'read']),
  'stock:most-consumed': perm(['inventory', 'read']),
  'stock:least-consumed': perm(['inventory', 'read']),
  'stock:never-sold': perm(['inventory', 'read']),
  'stock:alerts': perm(['inventory', 'read']),
  'stock:inventory-value': perm(['inventory', 'read']),
  'get-customers': perm(['customers', 'read'], ['sales', 'read'], ['appointments', 'read'], ['loyalty', 'read']),
  'get-customer': perm(['customers', 'read'], ['sales', 'read']),
  'get-customer-purchases': perm(['customers', 'read']),
  'get-customer-stats': perm(['customers', 'read']),
  'get-customer-favorite-products': perm(['customers', 'read']),
  'get-customer-activity': perm(['customers', 'read']),
  'find-customer-duplicates': perm(['customers', 'read']),
  'report:dashboard': perm(['reports', 'read']),
  'report:sales-by-period': perm(['reports', 'read']),
  'report:categories': perm(['reports', 'read']),
  'report:top-products': perm(['reports', 'read']),
  'report:transactions': perm(['reports', 'read']),
  'report:payment-methods': perm(['reports', 'read']),
  'report:cash-shifts': perm(['reports', 'read']),
  'report:customers': perm(['reports', 'read']),
  'report:cashiers': perm(['reports', 'read']),
  'report:revenue-trends': perm(['reports', 'read']),
  'report:hourly-heatmap': perm(['reports', 'read']),
  'report:x-report': perm(['reports', 'read']),
  'report:z-report-history': perm(['reports', 'read']),
  'report:z-report-detail': perm(['reports', 'read']),
});

/** Settings changes: admins only (the Settings, Hardware, Receipt designer and VAT pages). */
const ADMIN_CHANNELS = Object.freeze([
  'settings:set',
  'settings:delete',
  'settings:import',
  'settings:export',
  'save-receipt-config',
  'add-vat-rate',
  'update-vat-rate',
  'delete-vat-rate',
  // Backups: a file holds the whole shop (handlers/ipc-backup-handlers.cjs)
  'backup:status', 'backup:save', 'backup:choose-folder', 'backup:forget-folder', 'backup:clear-notice',
]);

/**
 * Signed-in only. Reads, and handlers that make their own finer check inside
 * (user management: userRules.cjs; database:query: named queries; hardware: admin).
 */
const SESSION_CHANNELS = Object.freeze([
  // App and settings reads
  'get-db-path', 'settings:get', 'get-receipt-config', 'notifications:show', 'shell:showItemInFolder',
  // Users (handlers check the user-management rules; get-users returns fewer fields without it)
  'session:access', 'get-users', 'get-all-users', 'add-user', 'update-user', 'delete-user',
  'change-password', 'admin-reset-password', 'set-user-pin', 'update-user-avatar',
  'get-user-modules', 'set-user-modules', 'check-user-permission',
  'get-security-settings', 'update-security-settings', 'get-audit-logs', 'log-audit-event',
  'get-cash-drawer-history', 'get-user-sessions',
  // Till
     
  // Customers
     
    
  // Catalogue, tables, VAT, kitchen departments; database:query runs named queries only,
  // database:execute and database:transaction always refuse
   'get-tables', 'table-analytics', 'get-reservations', 'get-zones', 
   'get-kitchen-departments', 'database:query', 'database:execute', 'database:transaction',
  // Hardware (writes check the admin role inside)
  'hardware:getPrinters', 'hardware:getPrinter', 'hardware:addPrinter', 'hardware:updatePrinter',
  'hardware:deletePrinter', 'hardware:setDefaultPrinter', 'hardware:testPrinterConnection',
  'hardware:testPrinterPrint', 'hardware:scanNetworkPrinters',
  'hardware:detectWindowsPrinters', 'hardware:getDepartmentRoutes', 'hardware:updateDepartmentRoute',
  'hardware:getCashDrawerStatus',
  'hardware:getCashDrawerHistory',
  'hardware:getNotificationSettings',
  'hardware:sendNotification', 'hardware:getKioskSettings', 'hardware:toggleKioskMode',
  'hardware:getKeyboardSettings', 'hardware:getDashboardStatus',
  // Kitchen reads
  'get-kitchen-orders', 'get-active-kitchen-orders', 'get-kitchen-order', 'kitchen:get-dashboard',
  'kitchen:get-department-stats', 'kitchen:get-employee-stats', 'kitchen:get-product-analytics',
  'kitchen:get-queue-position', 'kitchen:get-history', 'kitchen:get-recent', 'kitchen:get-sla-summary',
  // Reports
     
     
     
   
  // Sales reads
       
  // Appointments, services, stock, suppliers reads
  'get-appointments', 'get-services',
     
     
  'get-suppliers',
]);

/**
 * The licence module(s) each module-bound channel belongs to (any of them suffices).
 * A channel not listed here belongs to the base POS (sales, products, reports,
 * settings, users) and needs no licence module.
 */
const CHANNEL_MODULES = Object.freeze({
  // Kitchen (Kitchen.jsx; Settings reads the departments only when the kitchen is on)
  'add-kitchen-order': ['kitchen'],
  'print:kitchen-order': ['kitchen'],
  'update-kitchen-order-status': ['kitchen'],
  'kitchen:batch-status': ['kitchen'],
  'kitchen:cancel-order': ['kitchen'],
  'kitchen:cancel-sale-orders': ['kitchen'],
  'kitchen:auto-promote-priorities': ['kitchen'],
  'kitchen:delete-order': ['kitchen'],
  'add-kitchen-department': ['kitchen'],
  'update-kitchen-department': ['kitchen'],
  'delete-kitchen-department': ['kitchen'],
  'get-kitchen-departments': ['kitchen'],
  'pos:kitchen-families': ['kitchen'],
  'pos:kitchen-families-save': ['kitchen'],
  'get-kitchen-orders': ['kitchen'],
  'get-active-kitchen-orders': ['kitchen'],
  'get-kitchen-order': ['kitchen'],
  'kitchen:get-dashboard': ['kitchen'],
  'kitchen:get-department-stats': ['kitchen'],
  'kitchen:get-employee-stats': ['kitchen'],
  'kitchen:get-product-analytics': ['kitchen'],
  'kitchen:get-queue-position': ['kitchen'],
  'kitchen:get-history': ['kitchen'],
  'kitchen:get-recent': ['kitchen'],
  'kitchen:get-sla-summary': ['kitchen'],
  // Supplements and set menus (MenuManagement.jsx), takeaway orders (Takeaway.jsx)
  'pos:options-setup': ['menu-management'],
  'pos:options-save': ['menu-management'],
  'pos:options-delete': ['menu-management'],
  'pos:menu-save': ['menu-management'],
  'pos:menu-on-sale': ['menu-management'],
  'pos:takeaway-orders': ['takeaway'],
  'pos:promotions': ['promotions'],
  'pos:promotion-save': ['promotions'],
  'pos:promotion-delete': ['promotions'],
  'pos:coupon': ['promotions'],
  'production:list': ['production'],
  'production:recipe-save': ['production'],
  'production:recipe-delete': ['production'],
  'production:ingredient-save': ['production'],
  'production:make': ['production'],
  'production:cancel': ['production'],
  'production:loss': ['production'],
  'pos:batches': ['serial-batch'],
  'pos:batch-save': ['serial-batch'],
  'pos:batch-remove': ['serial-batch'],
  'pos:batch-trace': ['serial-batch'],
  'pos:batch-warning': ['serial-batch'],
  'scale:setup': ['weight-scale'],
  'scale:label-add': ['weight-scale'],
  'scale:label-remove': ['weight-scale'],
  'scale:device-save': ['weight-scale'],
  'scale:want': ['weight-scale'],
  'scale:ports': ['weight-scale'],
  'pos:takeaway-handover': ['takeaway'],
  // Tables, zones, reservations (Tables.jsx; the till only when tables are on)
  'add-table': ['tables'],
  'bulk-add-tables': ['tables'],
  'update-table': ['tables'],
  'update-table-status': ['tables'],
  'delete-table': ['tables'],
  'add-zone': ['tables'],
  'update-zone': ['tables'],
  'delete-zone': ['tables'],
  'add-reservation': ['tables'],
  'update-reservation': ['tables'],
  'delete-reservation': ['tables'],
  'get-tables': ['tables'],
  'table-analytics': ['tables'],
  'get-reservations': ['tables'],
  'get-zones': ['tables'],
  // Customers (Customers.jsx; Loyalty and Appointments read and update them)
  'add-customer': ['customer-management', 'appointments'],
  'update-customer': ['customer-management', 'loyalty'],
  'delete-customer': ['customer-management'],
  'toggle-customer-active': ['customer-management'],
  'get-customers': ['customer-management', 'loyalty', 'appointments'],
  'get-customer': ['customer-management'],
  'get-customer-purchases': ['customer-management'],
  'get-customer-stats': ['customer-management'],
  'get-customer-favorite-products': ['customer-management'],
  'get-customer-activity': ['customer-management'],
  'find-customer-duplicates': ['customer-management'],
  'pos:sale-customers': ['customer-management', 'appointments'],
  'pos:loyalty': ['loyalty'],
  'pos:loyalty-save': ['loyalty'],
  'pos:loyalty-reward-save': ['loyalty'],
  'pos:loyalty-reward-delete': ['loyalty'],
  'pos:loyalty-adjust': ['loyalty'],
  'pos:loyalty-history': ['loyalty'],
  // Appointments and services (Appointments.jsx reads the services)
  'add-appointment': ['appointments'],
  'update-appointment': ['appointments'],
  'update-appointment-status': ['appointments'],
  'pos:appointment-ticket': ['appointments'],
  'get-appointments': ['appointments'],
  'add-service': ['services'],
  'update-service': ['services'],
  'delete-service': ['services'],
  'get-services': ['services', 'appointments'],
  // Suppliers (Suppliers.jsx; the product form of Stock, which every licence has)
  'add-supplier': ['suppliers'],
  'update-supplier': ['suppliers'],
  'update-supplier-status': ['suppliers'],
  'delete-supplier': ['suppliers'],
  'get-suppliers': ['suppliers'],
  'pos:purchases': ['suppliers'],
  'pos:supplier-accounts': ['suppliers'],
  'pos:variants-save': ['variants'],
  'pos:purchase-receive': ['suppliers'],
  'pos:purchase-cancel': ['suppliers'],
  'pos:supplier-pay': ['suppliers'],
});

const NOT_LICENSED = 'Module non inclus dans la licence';

function buildAccess() {
  const access = {};
  const add = (channel, rule) => {
    if (access[channel]) throw new Error(`IPC access rule declared twice: ${channel}`);
    access[channel] = rule;
  };
  for (const [channel, rule] of Object.entries(PUBLIC)) add(channel, rule);
  for (const [channel, rule] of Object.entries(RULES)) add(channel, rule);
  for (const [channel, rule] of Object.entries(READ_RULES)) add(channel, rule);
  for (const channel of ADMIN_CHANNELS) add(channel, ADMIN);
  for (const channel of SESSION_CHANNELS) add(channel, SESSION);
  return Object.freeze(access);
}

const ACCESS = buildAccess();

/** Throws the refusal of `rule` for this call, or returns. */
function enforce(rule, event) {
  switch (rule.type) {
    case 'public':
      return;
    case 'session':
      requireSession(event);
      return;
    case 'admin':
      requireAdmin(event);
      return;
    case 'permission': {
      let refusal = null;
      for (const [moduleKey, action] of rule.anyOf) {
        try {
          requirePermission(event, moduleKey, action);
          return;
        } catch (error) {
          // "not signed in" wins over "missing permission"; keep the first module's message
          if (!refusal || error.message.startsWith(tr('Non authentifié'))) refusal = error;
        }
      }
      throw refusal;
    }
    default:
      throw new Error(tr('Règle d\'accès inconnue: {type}', { type: rule.type }));
  }
}

/**
 * Refuses when the signed licence enables none of `modules`. `licence.source` is the
 * main process's module source (enabledModules.cjs createModuleSource); with a holder
 * but no source yet the call is refused (fail closed).
 */
async function enforceLicence(channel, modules, licence) {
  if (!licence.source) throw new Error(tr('Module non inclus dans la licence : licence non chargée ({channel})', { channel }));
  const enabled = (await licence.source.get())?.modules || [];
  if (!modules.some((m) => enabled.includes(m))) {
    throw new Error(`${tr(NOT_LICENSED)} : ${modules.join(' / ')}`);
  }
}

/**
 * Wraps `handler` with the access rule of `channel`; throws when the channel has none.
 * With `licence` (a `{ source }` holder), a module-bound channel also needs its module in
 * the signed licence, checked after the session / permission rule.
 */
function guardHandler(channel, handler, access = ACCESS, licence = null) {
  const rule = access[channel];
  if (!rule) {
    throw new Error(`IPC channel "${channel}" registered without an access rule (security/channelRules.cjs)`);
  }
  const modules = licence ? CHANNEL_MODULES[channel] : null;
  if (rule.type === 'public' && !modules) return handler;
  return async (event, ...args) => {
    enforce(rule, event);
    if (modules) await enforceLicence(channel, modules, licence);
    return handler(event, ...args);
  };
}

const GUARDED = Symbol.for('carthapos.ipcGuard');

/**
 * Makes `ipcMain.handle` apply the access rules (in place, once). Every register*
 * function then goes through it, including the files that use electron's ipcMain.
 */
function installIpcGuard(ipcMain, access = ACCESS, { licence = null } = {}) {
  if (ipcMain[GUARDED]) return ipcMain;
  const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, handler) => handle(channel, guardHandler(channel, handler, access, licence));
  Object.defineProperty(ipcMain, GUARDED, { value: true });
  return ipcMain;
}

module.exports = {
  ACCESS,
  PUBLIC,
  RULES,
  READ_RULES,
  ADMIN_CHANNELS,
  SESSION_CHANNELS,
  ADMIN_ONLY,
  CHANNEL_MODULES,
  NOT_LICENSED,
  enforce,
  enforceLicence,
  guardHandler,
  installIpcGuard,
};
