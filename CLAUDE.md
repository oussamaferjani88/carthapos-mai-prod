# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

CarthaPos is a platform that **generates customized POS desktop apps** (Electron/React) for restaurant/retail clients, plus an admin back-office, a client portal, and a Metabase BI layer. `AGENTS.md` at the repo root contains the same non-obvious-facts guide this file is based on — keep both in sync if you update one.

## Repo layout

- `backend/` — Express API (POS generation, licenses, users/RBAC, ETL, Metabase provisioning). **Production entry point is `backend/server.js`** (flat `routes/`, `middleware/`, `utils/`, `services/`).
  - `backend/src/` is a layered CSR stack (`routes/` + `controllers/` + `services/` + `repositories/` + `validators/`). **Only `src/routes/licenses.js` (plus a few pieces like `src/services/licenseService.js`) is mounted by the production `server.js`.** Most of `backend/src/*` is a separate refactor NOT deployed — don't assume changes there affect the running API.
- `pos-template/` — the POS blueprint (Electron + React + Vite) copied into every generated app. **Do not delete — this is the source of every generated POS.**
- `admin/` — staff UI: React + Vite + `.jsx`. Uses `VITE_API_URL` (defaults `http://localhost:3001/api`).
- `frontend/` — client/portal UI: React + Vite + `.tsx` + shadcn. Same `VITE_API_URL` convention. Hosts the in-progress visual **pos-builder** feature (see below).
- `metabase/` — Dockerized Metabase (jar downloaded at build).
- `scripts/` — standalone license CLI (`generate-license.js`), `build-pos.js`, POS/test helpers.
- `Makefile` — dev task runner (`make install`, `dev-backend`, `dev-admin`, `dev-pos`, `generate-license`, `build-pos`). **Not used for Render deployment.**

**`frontend/` (`.tsx`) and `admin/` (`.jsx`) run the same POS generator and share near-identical feature code but are independent codebases.** A fix in one does NOT auto-apply to the other — when a bug appears in both, patch each file separately.

## Commands

Install (from repo root): `make install` (runs npm/pnpm install in backend, admin, pos-template, scripts).

Backend (`cd backend`):
- `npm run dev` — nodemon, watches `server.js`, `routes`, `middleware`, `utils`, `src`, `services`
- `npm run db:migrate` / `db:generate` / `db:generate:warehouse` / `db:seed` / `db:studio` / `db:reset` — Prisma for the main app DB
- `npm run db:create-admin`, `db:seed-permissions`, `seed:bi-templates` — one-off seed scripts

Admin (`cd admin`, pnpm): `pnpm run dev`, `pnpm run build`, `pnpm run lint`, `pnpm run preview`

Frontend (`cd frontend`, pnpm):
- `pnpm run dev` / `dev:gallery` (opens `/gallery.html`) / `build` / `preview`
- `pnpm run lint` / `pnpm run lint:builder` (`--max-warnings 0`, scoped to `src/features/pos-builder`)
- `pnpm run typecheck` / `pnpm run typecheck:builder` (scoped `tsconfig.pos-builder.json`)
- `pnpm run test` (vitest run) / `pnpm run test:watch`
- `pnpm run test:e2e:builder` (Playwright, all builder e2e) / `pnpm run test:e2e:drag` (just `e2e/builder-drag.spec.ts`)
- `pnpm run verify:builder` — runs `scripts/verify-builder.mjs`

pos-template (`cd pos-template`, pnpm): `pnpm run dev`, `pnpm run electron-dev` (Vite + Electron shell together), `pnpm run build`, `pnpm run build:win` (electron-builder NSIS installer)

Root-level jest tests (BuildSystemManager, FilePatcher, Logger, PackageConfigManager, TailwindConfigManager): run from repo root with `npx jest` — **there is no `npm test` script, invoke jest directly.** Single file: `npx jest tests/unit/<name>.test.js`. Coverage thresholds are 80% globally (`jest.config.js`), scoped to `backend/utils/**` and `pos-template/src/electron/**`.

## POS generation (LOCAL_BUILD vs Render)

Entry point `backend/routes/pos.js` → `generatePOSApplication` (`backend/utils/generators/index.js`).

- **`LOCAL_BUILD=true`** → backend builds the Windows `.exe` locally (uses a cached prebuilt Electron shell via `BuildSystemManager.ensureShellCache`; set `fastMode`/`request.body.useShellCache=false` to force a full fresh build).
- **On Render (`LOCAL_BUILD` unset)** → backend generates **source only**, commits it to `generated-pos/<project>` (gitignored) and dispatches a GitHub Actions run of **`.github/workflows/build-pos.yml`** (`workflow_dispatch`) to compile the `.exe` on Windows, then downloads the installer artifact. **This workflow is essential — do not delete.**
- Generation flow: validate license → `ProjectBuilder` → `AssetManager.copyTemplate()` (copies the whole `pos-template`, only skips `node_modules`/`.git`/`dist`/`build`) → write `app-config.json` → patch `productName`/theme → build (unless source-only).
- **Module gating is runtime, not code deletion**: every generated app contains ALL modules; `app-config.json` (per-license `modules` + `configuration.features`) controls which show. `POSNavbar`/`App.jsx` read it and hide disabled modules.
- `GENERATED_POS_PATH` env controls output dir (Render: `/app/generated-pos`; local default `cwd/generated-pos`).

## Till: choices, set menus, takeaway (`pos-template/src/electron/sales/`)

- **One model for supplements and set menus** (`productOptions.cjs`): `option_groups` (`kind` `extra`|`menu`, `min_select`/`max_select`) → `option_items` → `product_option_groups`. A set menu is a product with a fixed price and one `menu` group per step, whose answers are products: the stock and the kitchen get the chosen products, never the menu.
- **A ticket line's `productId` is a line id**: `"12"`, or `"12~3.7"` for product 12 with choices 3 and 7 (sorted). Widgets dispatch it unchanged; parse it with `parseLineId` (main) or `baseId` in `src/lib/productOptions.js` (renderer) before looking a product up. Choices are priced in the main process only.
- **Order type** (`takeaway.cjs`): `dine_in | takeaway | delivery` plus the customer, on `sales` and `held_orders`. A saved takeaway order stays saved while it is open on the till (`openedHeld`) and goes when it is paid. New sale screens use `pos:checkout`, not the old `add-sale`.
- **Kitchen before payment** (`kitchenTickets.cjs`): `pos:hold-ticket` with `send: true` saves the order and gives the kitchen only what is new. `held_orders.sent` (line id → units) says what it has, `kitchen_orders.held_order_id` links the tickets until payment sets their `sale_id`. Never insert or delete a `held_orders` row without going through these functions (`dropOrders`, `mergeInto`, `giveToSale`), or dishes are cooked twice.
- **What goes to the kitchen** (`sales/kitchenFamilies.cjs`, setting `kitchenFamilies`; Produits → « Cuisine »): the owner answers once per family, for products added later too. A product of a family nobody answered for, and not marked itself, is `kitchenUnsaid`: Produits shows a banner and the till says « Pas envoyé en cuisine ».
- **Sold by weight or measure** (`electron/stock/units.cjs`; same rules in the editor's `demo/quantity.ts`, exported to the till as `src/lib/units.js`; a test compares them): the product's `unit` decides. kg, L and m take three decimals, g, cl and ml whole numbers, everything else is by the piece. Never `parseInt` a quantity or test `Number.isInteger`: use `fitsUnit`, `roundQuantity` after each sum, `quantityText` to show it, `articlesOf` to count articles (a weighed line is one). A weighed line is returned whole. On the sale screen `WeightDialog` asks for it, and `cart/inc` on such a line weighs it again.
- **Deliveries and counting** (`electron/stock/purchases.cjs`, `stockCounts.cjs`; pages `src/pages/stock/`, opened from the Stock page by `useStockWork`): everything about suppliers (IPC, buttons, fields, what is owed) exists only with the `suppliers` module; counting is in every shop. A delivery is never edited, only cancelled. What is owed is computed (deliveries less payments), never stored. A supplier paid from the till adds to `shifts.paid_out`: every "cash expected in the drawer" must subtract it. A count closes by moving the stock by the difference, so sales made during it stand. Move stock inside a transaction with `moveStock` (`stockLevel.cjs`), never by hand.
- **Customer and loyalty** (`electron/sales/loyalty.cjs`, handlers `ipc-pos-loyalty-handlers.cjs`; modules `customer-management` and `loyalty`): the rule (points per amount, levels) is the setting `loyaltyProgram`, rewards are rows of `loyalty_rewards` (amount, percent or a free product). Points move only through `movePoints`, which writes `loyalty_movements`; a return gives them back. A level counts the points earned, used ones included (`levelPoints`, `src/lib/loyalty.js`). The checkout gets `customerId` and `rewardId` and prices the reward itself; `ticketTotals` in `sales/pricing.cjs` and in the editor's `widgets/salesData.ts` must give the same cents. A saved ticket keeps its customer, not the reward. The old sale screen earns points but uses no reward.
- **Sizes and colours** (`electron/stock/variants.cjs`, licence module `variants`): each one is a real `products` row with its own stock, price and barcode, and `parent_id`/`size`/`color`. Its item (the parent) has no stock and is never sold (`options-missing`). Removing a size retires the row (`on_sale = 0`), it is not deleted. On screen use `src/lib/productVariants.js`: `groupRows` (one row per item), `shelfRows` (what can be sold, counted, labelled), `groupCatalogue` (till); never list raw `products` rows. Choosing one is `VariantPickerDialog`; a scanned size goes straight to the ticket, with or without a focused field (`useScanner`).
- **Promotions** (`electron/sales/promotions.cjs`, module `promotions`): the rules are in `promotionRules.cjs`, whose copy `src/lib/promotionRules.js` prices the screen; a test compares the two. The best offer wins per line, two never add up; a coupon is typed at the till (`CouponDialog`). A line keeps what its offer took off (`sale_items.promo_amount`, `promo_name`), `sale_promotions` has one row per offer used, and a return gives back what was really paid.
- **Scale and weight labels** (`electron/scale/`, module `weight-scale`): a label's layout is learnt from one example the owner scans (`learnLabel`), never asked for; `products.scale_code` is the number typed on the scale. The scale on the PC is read in the renderer (`src/lib/scaleLink.js`, Web Serial), the main process only grants the port. Tests use a fake port.
- **Batches and expiry dates** (`electron/stock/batches.cjs`, module `serial-batch`; « Lots et dates » in the Stock page): a product has batches only where somebody entered some, and they never hold more than its stock (`settleBatches`, called by `moveStock`; call it yourself after any other write to `products.stock`). A sale takes the first to expire and refuses expired units; `sale_item_batches` leads a recalled batch to its customers.
- **Recipes and production** (`electron/production/recipes.cjs`, module `production`): an ingredient is a product with `is_ingredient = 1`: in the stock, deliveries and counts, never at the till nor in Produits (`soldRows`). Mode `sale`: no stock of its own, the ingredients leave with each sale (a shortage never blocks it). Mode `batch`: « Produire » takes them and fills the stock. The cost price follows the ingredients (`syncRecipes`, after anything that changes a cost).
- **Printing** (`electron/printing/`: `ticketText.cjs` lines → ESC/POS bytes or a page, `printers.cjs` network/Windows printers, `printJobs.cjs` what goes where; screen `components/PrinterSettings.jsx`, in Paramètres → Imprimantes et matériel): screens send a ticket's lines (`print:receipt`), never HTML. With no receipt printer the Windows print window is the fallback. Kitchen tickets print by themselves from `createKitchenOrder`, by department (`department_printer_routes`, else the printer of that kind, else the kitchen one); a dish taken off prints « ANNULÉ ». One job at a time per printer; retried only when the printer was not reached. Text the printer has no letters for (Arabic) is printed as a picture. Tests use a TCP server as the printer: never print on a real one.
- **Services and appointments** (`electron/sales/services.cjs`, modules `services` and `appointments`, which needs `customer-management`): each service has its own `products` row (`is_service = 1`, no stock), so that Ventes, promotions and returns treat it as a product; it is written only through `saveService`/`removeService`. Every list of goods (Produits, stock, labels, import, dashboard) leaves services out: `GOODS_SQL` in the main process, `goodsRows` in the renderer. « Encaisser » on an appointment opens the sale screen (`pos:appointment-ticket`), the checkout gets `appointmentId`; it is paid when its ticket has its service (`appointments.sale_id`), and can be paid again once given back.
- **A cashier without saved rights** gets sales, tables (read) and kitchen (read, update), not the reports: `CASHIER_DEFAULTS` in `electron/security/permissions.cjs` and `src/lib/permissions.js`, in step.
- **Reservations** (`electron/sales/reservations.cjs`): a table is « réservée » because of a confirmed booking today, worked out by `get-tables` and never stored on the table. `customer_id` links it to the client's file; the booking becomes `seated` when that client orders at the table (`guestsArrived`).
- **Figures**: a report's days come from `electron/reports/dateRange.cjs` (the shop's clock, both ends included; never `toISOString()` for a day), the profit from `electron/sales/profit.cjs` (paid, less VAT, less the cost of the goods), the same rule as the BI margin.
- **One screen per job**: a module that only repeats another screen is not a page. « Service rapide » was a second Ventes (a fast sale screen is a model of the editor), the Codes-barres page is part of Produits (scan or type a code: `useScanner` in `Products.jsx`; the `barcode` module stays), suppliers are managed on their own page only. Their old ids are still read: `legacyModuleNames` (licences), `RETIRED_PAGE_IDS` (saved designs, whose pages are taken off), `MOVED_ROUTES` (addresses in the till).
- **Product list import** (`electron/stock/catalogueImport.cjs`; `src/lib/sheetFile.js` reads .xlsx/.csv without a library, `catalogueColumns.js` recognises the columns): in every shop. The preview runs the real import and rolls it back. Products already there are left alone unless the owner asks. The products export is re-importable; barcodes are written `="619…"` so that Excel keeps every digit.
- **Backups** (`electron/backup/`: `backupFiles.cjs` writes/checks/swaps one file, `backups.cjs` schedules and restores; screens in `src/components/backup/`): in every shop, admins only (a till without any account may restore: that is how a shop moves to a new PC). A `.carthapos` file is the whole SQLite database, written with `VACUUM INTO` on its own connection; never copy the `.db` file, the latest sales are in its `-wal`. A restore keeps the current data as a copy, leaves `<db>.restore` and relaunches; `applyPending` swaps it in before the database opens. Only a file SQLite calls damaged is replaced at start (by the newest good copy, the damaged one is kept); any other start failure must stop the till and leave the data alone.
- **The shop's data is in `<installDir>/data`**, and electron-builder's uninstaller, which every update runs, deletes the whole folder. `nsis-installer.nsh` (`customHeader`, `customInstall`, `customRemoveFiles`) is what keeps it: test an update over an older installer after touching it.
- Every package the till needs at run time (`build.files`) must be a **direct** dependency of `pos-template`: the build cache links `node_modules`, and electron-builder does not trace through it. `buildCache/index.js` refuses an app that lacks one.
- The till's session lives in the main process (8 h idle). When it has ended, the renderer shows the lock screen (`AuthContext`, `authSessionOpen`); a refused call (« Non authentifié ») raises `pos:not-signed-in`.
- Times in the till's database are UTC without a marker: read them with `fromDb` (`src/lib/dbTime.js`), never `new Date(row.created_at)`.

## License system (Ed25519)

- Ed25519 via Node `crypto` (`backend/src/services/license/crypto.js`). Private key signs; public key (embedded in each generated POS) verifies. Keys load from env **`LICENSE_PRIVATE_KEY`** / **`LICENSE_PUBLIC_KEY`** (or `*_FILE`). **If the private key is missing, the backend throws — it refuses to fall back to a hardcoded secret.**
- Backend logic: `src/services/licenseService.js` (activation/binding/transfer/validate, payload build, re-sign), repository `src/repositories/licenseRepository.js`, routes `src/routes/licenses.js` (activation stays public so the Electron POS can call it online).
- **Activation is online-only**: the POS (`pos-template/src/electron/license/LicenseVerifier.cjs`) POSTs `machineFingerprint`+`usbDeviceId` to `POST /api/licenses/:id/activate`, then fetches the re-signed file. `machineFingerprint` = sha256 of `platform|arch|machineGuid|cpuModel|cpuCores` (`MachineIdentityProvider.cjs`).
- `render.yaml` declares `LICENSE_PRIVATE_KEY`/`LICENSE_PUBLIC_KEY` with `sync: false` — they must be pasted manually in the Render dashboard and the service redeployed; they cannot be set from code.
- `backend/routes/usb.js` = admin USB-stick tooling (detect drives, write/verify `license.key`).

## ETL & BI warehouse

- Schema: `backend/prisma-warehouse/schema.prisma` — Dims `DimClient/Product/Supplier/Customer/Time`, Facts `FactSale/Inventory/Appointment/KitchenOrder/SaleItem/KitchenOrderItem`. **No committed migrations** — the Dockerfile CMD runs `prisma db push` for the warehouse (creates missing tables) before boot. Warehouse client generates into gitignored `backend/prisma-warehouse-generated/`.
- Pipeline: `backend/services/etl-pipeline.js` (export → validate → load). Validation rules in `backend/services/data-preparation-service.js` (`DATASET_RULES`).
- **Datasets loaded into fact tables**: `sales`, `sale_items`, `inventory`, `appointments`, `kitchen_orders`, `kitchen_order_items`, `shifts`, `z_reports`, `stock_movements`, `cash_drawer_events`, `purchases`, `purchase_items`, `supplier_payments` (these three only with the `suppliers` module; a cancelled delivery is never loaded, what is owed is computed), `sale_promotions`, `product_batches` (what is in stock on the day of the export) and `productions`, each with its module. `sale_items.line_total` is less the line's promotion. `tables` only supplies each sale's table number; `table_reservations` and `services` are validated but **not loaded** (an appointment carries its service name and price). Customers' email/phone/address are never loaded (columns kept, always null). Days/hours are the shop's local time (`services/bi-business-time.js`); only paid sales count as revenue, and a return (a sale row with status `refund`, negative amounts and `refund_of`) makes it net: sum freely, but leave returns out of any COUNT or average (POS: `sales/refundSale.cjs` `saleCountSql`, BI: `salesCount` in `bi-masters/cards.js`).
- **Multi-tenancy**: every warehouse row carries `tenantId` = the `Client.id` from the main app DB. ETL stamps `tenantId: metadata.clientId`; reads filter `WHERE "tenantId" = <clientId>`.
- `DimSupplier` has no relation to any fact: the purchase facts carry the supplier's id and name themselves.
- `FactSale.orderType` (null = on the spot), `FactSaleItem.itemName/size/color` (group by `itemName`, not `productName`, to count an item whatever its size). A returned line has a negative quantity and is loaded. Quantities and stock levels are decimals (kilos): `Float`, never an int cast. The till's contract (`BiSchemaContract.cjs`) and `bi-schema-registry.js` must carry the same version.

## Metabase BI

- Backend provisions client dashboards via `backend/routes/bi-dashboards.js` + `backend/services/bi-provisioning.js` + `backend/utils/metabase-client.js`. `bi-provisioning.js` deep-copies the business-type master dashboard into a per-client collection and **bakes the tenant filter** into every copied card (nested `card__NN` sources are duplicated per client via `duplicateCard`; `bakeTenantFilter` handles native SQL via alias + existing-WHERE `AND` injection).
- The dashboard catalogue (one entry per sector: restaurant, fast-food, cafe, bakery, retail, pharmacy, beauty) lives in `backend/utils/biTemplateCatalog.js` and is synced into `bi_dashboard_templates` at every boot (`autoSeed.js`); `salon`/`hotel` are retired (hidden). **The master dashboards are code**: `backend/bi-masters/` (native SQL cards, French titles) → `npm run bi:sync-masters` (`scripts/sync-bi-masters.js`, `services/bi-masters-sync.js`) creates/updates them in Metabase under `CarthaPOS Templates/<type>/` and writes their ids into the catalogue; it also sets Metabase's French number/date format. Client embeds are signed with `METABASE_EMBEDDING_SECRET_KEY` (must equal Metabase's embedding key) and hide the internal copy name (`titled=false`). **A client sees only the cards of the modules their licence has**: `bi-masters/cardModules.js` works out the module from the tables/columns a card's SQL reads and provisioning takes the others off the copy, so a master may hold every section; a new module's cards need a line there. Run it once per environment and after changing a definition; the boot sync never overwrites a stored id.
- `backend/routes/bi-requests.js`, `bi-uploads.js`, `bi-analytics.js` = the admin BI wizard / export pipeline.

## Portal accounts

- Sign-up, e-mail confirmation and « Mot de passe oublié » need outgoing mail: `backend/services/mailer.js`, `MAIL_TRANSPORT=smtp` with `SMTP_*` and `MAIL_FROM` (`DEPLOY_ENV.md`). Without it `password-reset/request` answers 503 `MAIL_NOT_CONFIGURED` for every address and the page says to contact us; otherwise its answer never depends on the address. The API's codes are translated under `auth.errors.*` in `frontend/src/i18n/locales`: add the text with a new code.
- **Sales of CarthaPOS and affiliates** (`backend/services/affiliate.js`; admin `/sales`, portal `/dashboard/affiliate`): the admin records a sale (`client_purchases`) once the client has paid; no money moves in the app. A client with a sale that stands has a code and earns; `users.referredBy` keeps the code used at sign-up (`/register?ref=`). The first sale of a referred client earns ONE commission (`referrals`: `APPROVED` = owed, `PAID`, `CANCELLED`) at that day's rate: the affiliate's own (`users.commissionRate`), else the general one (`app_settings`). Totals are summed, never stored (`users.pendingCommissions` and the like are unused). The account type is what the person says at sign-up: never give it a right or a rate. Permissions `sales.view` / `sales.manage`; tests: group `8-affiliate` of `scripts/measure/admin-route-tests.cjs`.
- **Phones**: every portal page must fit 375 px, except the POS generator, which is for a PC only: `useOnPc` (`frontend/src/hooks/useOnPc.ts`; a Windows till with only a touch screen counts as a PC) hides its links and `DashboardLayout` shows `GeneratorNeedsPc` at its address. A new link to `/pos-generator` needs the same check. Below `lg` the sidebar is a menu opened from the top bar.
- The terms and the privacy policy (`/terms`, `/privacy`) are in `frontend/src/content/legal.ts`, French and English, and describe what the product really does. Change them, and their date, when that changes: what the till sends, what the BI export holds, the hosts, how long data is kept.
- The activity chosen at sign-up (`frontend/src/lib/signupSector.ts`) only preselects the generator's business type, in that browser.

## RBAC

`backend/middleware/permissions.js` is the permission-enforcement middleware; `backend/routes/users.js` is SUPER_ADMIN-only (`requireSuperAdmin`). Permissions map in `backend/utils/permissionCatalog.js`, seeded on startup by `backend/utils/seedPermissions.js`. Admin/managers get explicit `app_permissions` rows; the canonical SUPER_ADMIN is checked against username `ADMIN_INITIAL_USERNAME`. The permission model is also baked into every **generated** POS app (per-user module permissions enforced via a `usePermissions` hook + `PermissionRoute`, with a role-default fallback) — see `pos_permission_enforcement` memory for details if touching that path.

## pos-builder (frontend, in progress)

A visual drag-and-drop POS layout builder is being built at `frontend/src/features/pos-builder/`, replacing the legacy tab-based customizer in `frontend/src/pages/pos/POSGeneratorPage.tsx`. Key facts:

- Gated behind `VITE_POS_BUILDER_V1` (`frontend/src/features/pos-builder/config/featureFlag.ts`). **Fail-safe allowlist**: only `true`/`1`/`yes`/`on` enable it; anything else (including a typo or unset var) keeps the legacy customizer, because the builder isn't feature-complete yet. Read once at module load — cannot change mid-session.
- `contract/` defines the versioned layout document schema (`layoutDocument.ts`, `schemaVersion.ts`, `migrations.ts`) plus a `legacyAdapter`/`legacyHydration`/`legacyMapping` layer that converts to/from the old customizer's data shape — needed because both UIs must stay able to read each other's saved configs during the transition.
- `demo/` is a self-contained fixture/demo mode (`demoData.ts`, `DemoProvider.tsx`) used by builder tests and the Playwright harness (`e2e/builder-harness.html`, `e2e/BuilderMount.tsx`), independent of a live backend.
- `BACKEND_DEPENDENCIES.md` and `FIDELITY_SPEC.md` in that same folder track what backend support the builder still needs and the pixel/behavior fidelity bar vs. the legacy customizer — check these before assuming a backend endpoint exists or redesigning layout math.
- Progress/investigation notes from earlier phases of this work live at repo root: `POS_BUILDER_PHASE0_RECON.md`, `POS_BUILDER_PHASE1_REPORT.md`, `POS_BUILDER_PHASE2_REPORT.md`.

## Testing notes

- Jest (root): backend/template unit tests only, see Commands above.
- Frontend: Vitest for unit/component tests, Playwright for builder e2e (`frontend/e2e/`, `frontend/e2e-builder/`). `frontend/scripts/verify-builder.mjs` is a standalone sanity check distinct from the test suites.
- Admin has no test runner configured — only `lint`/`build`/`dev`/`preview`.

## Gotchas

- `render.yaml` services: backend (Docker) + frontend/admin (static SPA, `/* → /index.html` rewrite) + 3 Postgres DBs (app / warehouse / metabase). `carthapos-db` stays paid (0.5c-1g) — Render won't auto-downgrade it.
- Main app DB uses Prisma migrations (`npx prisma migrate deploy` / `db push` for warehouse / `db:seed`). `AUTH_REQUIRED` defaults OFF.
- `fix-bcrypt.bat` (repo root) reinstalls `pos-template` with pure-JS `bcryptjs` to avoid native compilation on Windows — local dev helper only.
- Backend `.env` is gitignored; keys to fill: `DATABASE_URL`, `WAREHOUSE_DATABASE_URL`, `METABASE_*`, `LICENSE_*`, `ADMIN_INITIAL_USERNAME/PASSWORD`, `LOCAL_BUILD`.
- `.github/modernize/code-migration` is dead scratch — ignore.
