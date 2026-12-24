# RBAC in the Preview POS — specification

Source of truth (read-only): `pos-template/src`. Everything below is what the
generated POS does today, with file references, except the sections marked
**PROPOSED** (the template has no such rule; the simplest rule is proposed).

## 1. Roles

`components/UserManagementAdvanced.jsx` `ROLES`, `lib/permissions.js`:

| Role | Label (fr) | Runtime access | Can manage users |
|---|---|---|---|
| `superadmin` | Super admin | **everything** (`isAdminRole`) | every other user (never himself) |
| `admin` | Administrateur | **everything** (`isAdminRole`) | managers and cashiers only |
| `manager` | Manager | role defaults or stored rows | no (`canManagePermsOf` → false) |
| `cashier` | Caissier | role defaults or stored rows | no |

- The **super admin is the first user (`id === 1`)**. His row has no edit /
  delete buttons; his role select is disabled; `superadmin` is never offered in
  the role select, so there is exactly one super admin and he can never be
  demoted, deactivated or deleted.
- Admins (`admin`, `superadmin`) bypass permission rows entirely
  (`PermissionsContext`: `if (isAdmin) return ALL`).
- There is **no server/waiter role**: "Serveur" is a boolean `is_server` on a
  user (any role). The demo therefore seeds no waiter role.
- "Supprimer" in the template is a **deactivation** (`USER_DELETE` audit label
  "Désactivation utilisateur", dialog "Voulez-vous vraiment désactiver…"). The
  demo offers both: Désactiver/Réactiver (the template's behaviour) and Supprimer
  (removes the demo user), as asked.

## 2. Permissions

Permissions are **per module, two levels** (`UserManagementAdvanced.jsx`
lines 45-47, `PermissionsContext`):

- **Lecture** (`read`) — see the page.
- **Écriture** (`create` + `update` + `delete`) — act on it; implies Lecture.

There are **no finer action permissions** (no separate discount, refund, void,
close-register or stock-adjust permission). Actions are gated by the module's
Écriture: `Sales.jsx` refuses the payment without `sales` create; `Inventory.jsx`
disables "Ajuster stock" without `inventory` update and hides "Supprimer"
without delete.

Demo permission ids: `<module>.read` and `<module>.write`.

| Module (id) | Label | Group | Licence module (optional modules only) |
|---|---|---|---|
| `dashboard` | Tableau de bord | base | — |
| `sales` | Point de vente | base | — |
| `inventory` | Gestion de stock (also the Produits page) | base | — |
| `customers` | Clients | base | — |
| `reports` | Rapports | base | — |
| `settings` | Paramètres | base | — |
| `user-management` | Gestion des utilisateurs | base | — |
| `kitchen` | Cuisine | optional | `kitchen` |
| `tables` | Tables | optional | `tables` |
| `loyalty` | Fidélité | optional | `loyalty` |
| `gift_cards` | Cartes cadeaux | optional | `gift-cards` |
| `suppliers` | Fournisseurs | optional | `suppliers` |
| `services` | Services | optional | `services` |
| `appointments` | Rendez-vous | optional | `appointments` |
| `production` | Production | optional | `production` |
| `prescription` | Ordonnances | optional | `prescription` |

Aliases (`MODULE_ALIASES`): `products`, `menu`, `menu-management` → `inventory`;
`customer-management` → `customers`; `pos`, `caisse` → `sales`. Optional modules
appear in the checklist only when the licence enables them.

### Page → permission (`config/moduleRoutes.js` `perm`)

`dashboard`→dashboard, `sales`/`takeaway`/`payment-advanced`→sales,
`products`/`menu`/`promotions`→inventory, `inventory`→inventory, `customers`→customers,
`reports`→reports, `settings`→settings, `user-management`→user-management,
`tables`, `kitchen`, `loyalty`, `gift-cards`→gift_cards,
`appointments`, `services`, `prescription`, `production`, `suppliers`.
In the builder the Stock page (`stock`) targets `products` → `inventory`; the new
Users page (`users`) → `user-management`. A page with no mapping (a custom page)
is not gated.

## 3. Role defaults (`roleModuleDefaults`, `roleDefaults`)

| Role | Default permissions |
|---|---|
| super admin, admin | all (and admins ignore stored rows anyway) |
| manager | Lecture + Écriture on every module **except** `user-management` |
| cashier | `sales` Lecture + Écriture, `tables` Lecture, `kitchen` Lecture + update (dishes marked ready); no `reports` |

`user-management` is never granted by default; only explicitly. Once the admin
saves a user's permissions, the stored rows replace the defaults completely. The
demo always stores explicit sets (a new user gets their role's defaults; changing
the role re-applies them; then each permission can be ticked or unticked).

## 4. Enforcement (what the UI does)

- **Navigation**: an item is shown only with Lecture on its `perm`
  (`POSNavbar.jsx`).
- **Page without Lecture**: the route renders "Accès non autorisé — Vous n'avez
  pas la permission d'accéder à cette section" with a lock (`PermissionRoute.jsx`).
  The demo shows the same state ("Accès refusé") **plus** a button back to the
  landing page (the template has none: PROPOSED addition, never a blank page).
- **Page with Lecture only**: the page is wrapped in `.readonly-lock`: every
  button and field stays **visible but disabled** (`pointer-events: none`,
  opacity 0.55). The demo does the same, with a tooltip "Autorisation requise".
- **Refused action**: a translated notice ("Action non autorisée : accès en
  lecture seule"). The demo reducer refuses `cart/*`, `pay/*`, `order/*`
  without `sales.write`, and `stock/*`, `product/*` without `inventory.write`.
- **User management**: page needs `user-management` Lecture (admins always);
  create / edit / deactivate / delete need an admin role or `user-management`
  Écriture; changing someone's permissions follows `canManagePermsOf`.

## 5. Validation (`validateUserForm`)

Template: username ≥ 2 characters, email format when given, password rules.
Demo (no passwords, no username): name required (≥ 2 characters), email
required, valid format, unique (case-insensitive); role among admin, manager,
cashier; only the super admin may assign `admin`.

Refusals: cannot delete or deactivate yourself; the super admin cannot be
edited, demoted, deactivated or deleted (he is always the last super admin);
a manager or cashier cannot manage users; an inactive user cannot be selected in
"Voir en tant que" (an inactive account cannot log in).

## 6. Landing page — PROPOSED

The template has **no landing rule**: after login everyone opens `/` (the
Dashboard); a user without Dashboard Lecture sees "Accès non autorisé" there.
Proposed rule (`landingPageFor`), over the pages the user can open, in sidebar
order:

1. a **cashier** who can open Sales starts on **Sales**;
2. otherwise a user who can open the **Dashboard** starts there (super admin,
   admins, managers);
3. otherwise the **first allowed page** in sidebar order;
4. no allowed page: the "Accès refusé" state without a way back.

## 7. Demo seed

| User | Role | Permissions | Lands on |
|---|---|---|---|
| Admin Principal | super admin | all (protected) | Dashboard |
| Sophie Martin | manager | manager defaults | Dashboard |
| Karim Ben Ali | cashier | Dashboard (L), Gestion de stock (L), Point de vente (L+É) | Sales |
