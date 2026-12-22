/**
 * THE SINGLE SOURCE for the preview-context vocabularies: user roles and order
 * types. Everything that names a role or an order type (the Visibility tab, the
 * Preview-as control, the evaluator's tests) imports from here, so the list and
 * the evaluator cannot drift.
 *
 * PROVENANCE (read-only; `pos-template/` is never modified):
 *
 * ROLES — transcribed from `pos-template/src/components/UserManagementAdvanced.jsx`,
 * `const ROLES` (from that file, in order): superadmin, admin, manager, cashier.
 * `permissions.js` additionally treats `superadmin` as an admin alias; both are
 * their own values in the user record, so both appear here.
 *
 * ORDER TYPES — `takeaway` and `delivery` are the only `orderType` LITERALS in
 * `pos-template/` (`pages/Takeaway.jsx`, `pages/…/checkout` flows). `dine-in` is
 * not a literal anywhere: table service is the default flow in
 * `pages/Sales.jsx`, so it is the documented catch-all whether or not a given
 * renderer writes it. If a future POS version adds a literal, extend the two
 * lists here and the Visibility tab follows.
 */
export const CANONICAL_ROLE_IDS = ['superadmin', 'admin', 'manager', 'cashier'] as const;
export type RoleId = (typeof CANONICAL_ROLE_IDS)[number];

export const CANONICAL_ORDER_TYPE_IDS = ['dine-in', 'takeaway', 'delivery'] as const;
export type OrderTypeId = (typeof CANONICAL_ORDER_TYPE_IDS)[number];