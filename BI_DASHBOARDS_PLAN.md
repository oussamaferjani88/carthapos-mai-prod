# BI dashboards per business type — proposal (2026-12-10)

Status: approved 2026-12-10. Step 1 (data) done 2026-12-13. **Steps 2–3 (the six masters, as code) done 2026-12-13**; step 4 (look at each on screen with real data) in progress.

## 1. What exists today

| Business type (sector) | Master dashboard in Metabase | State |
|---|---|---|
| Restaurant | id **3**, "Restaurant Executive Dashboard", 18 cards | Works, on the warehouse. Some cards are wrong (§3). |
| Café / Bar | template points to id 1002 | **No dashboard** (1002 does not exist) |
| Bakery | 1003 | **No dashboard** |
| Retail | 1004 | **No dashboard** |
| Pharmacy | 1005 | **No dashboard** |
| Beauty salon | 1006, registered as `salon` | **No dashboard**; the sector is now `beauty`, so the template would never match |
| (Hotel) | 1007 | Not a sector the platform sells: remove |

Findings that change the plan:

1. **The masters exist only in the local Metabase database.** A fresh production Metabase has none, so
   provisioning would fail for every client there. The seed code (`backend/utils/autoSeed.js`) also registers
   the restaurant master as id **2** (an empty "test" dashboard locally); only the local database was fixed by
   hand to 3.
2. **The template descriptions promise figures the data cannot give**: production losses and production lots
   (bakery), prescriptions and laboratories (pharmacy), occupancy rate and staff (salon), stores (retail).
3. **A beauty salon exports no appointments and no services**: the export knows them under `salon`/`clinic`/`hotel`,
   not `beauty`. Its two most important datasets never reach the warehouse.

## 2. Proposal: dashboards as code

Each master dashboard is described in a file in the repo (cards, queries, layout, French titles). A script
creates or updates it in Metabase through its API, in a "Modèles" collection, and records its id in
`bi_dashboard_templates`. It runs locally now and on deploy, so production gets the same masters, and a change
to a dashboard is reviewed like code. Provisioning a client stays as it is (copy + tenant filter baked in).

All cards query the warehouse with SQL written for it (the tenant filter is added per client by provisioning).
Days and hours are the shop's local time; revenue counts paid sales only.

## 3. The dashboards

### Shared by every business type

| Section | Figure | Source |
|---|---|---|
| Sales | Revenue, number of sales, average basket | fact_sales |
| | Items per sale (lines ÷ sales — today's card counts lines instead) | fact_sale_items / fact_sales |
| | Revenue per day (trend), per month | fact_sales × dim_time |
| | Sales by hour of the day, by weekday | fact_sales.transactionHour, dim_time.dayOfWeek |
| | Revenue by payment method | fact_sales |
| Products | Top 10 products (quantity and revenue), revenue by category | fact_sale_items |
| Cash desk | Cash difference per shift and per cashier (counted − expected) | fact_shifts |
| | Revenue per cashier | fact_sales (needs the cashier, §4) |
| | Refunds per day (from Z reports) | fact_z_reports |
| Stock | Stock value, products below their minimum stock | fact_inventory (needs min stock and cost, §4) |
| | Stock of a product over time; losses (waste) | fact_stock_movements |
| Customers | Customers, returning customers, top customers by spend | dim_customers, fact_sales |

### Added per business type

| Type | Extra figures |
|---|---|
| **Restaurant** | Kitchen orders by status; average preparation time (started → ready); kitchen load by hour; items per kitchen department; revenue per table and table turnover (needs the table on each sale, §4) |
| **Café / Bar** | Peak hours (hour × weekday grid); revenue per table; loyal customers (loyalty points) |
| **Bakery** | Morning peak (sales by hour, 6:00–12:00); top products by quantity; losses (waste movements) per product and per day |
| **Retail** | Gross margin and margin rate (needs cost price, §4); stock rotation per product; low-stock list; sales per supplier (product's supplier) |
| **Pharmacy** | As retail, with low stock first; no prescription figures (the POS does not record them) |
| **Beauty salon** | Appointments per day by status; no-show and cancellation rate; revenue per service; busiest days and hours; returning clients (needs the salon fix and service data, §4) |

Cards on today's restaurant dashboard that are wrong and would be replaced:
"Kitchen Load by Hour" (actually orders by status), "Average Items per Order" (counts lines),
"Average Daily Revenue" (a daily revenue line), "Product Mix" (counts distinct quantities — meaningless),
"Revenue by Day of Week" (weekday number binned as a measure).

## 4. Data changes these figures need

| Change | For |
|---|---|
| Cashier (`userId`, `userName`) and shift on each sale in fact_sales | Revenue per cashier |
| Table on each sale in fact_sales | Revenue per table, turnover (restaurant, café) |
| Price and cost price on dim_products; min stock and cost price on fact_inventory | Margin, stock value at cost, low-stock list |
| Service name and price on fact_appointments, and the export of appointments/services for `beauty` | Every salon figure |
| Fix the templates: `salon` → `beauty`, drop `hotel`, honest descriptions and KPI lists | The portal's dashboard catalogue |

All are additive (new nullable columns), within what the deploy's `db push` applies.

## 5. Order of work

1. ~~Data changes (§4) + tests.~~ Done: warehouse columns, cleaning rules, beauty salon export, catalogue in `backend/utils/biTemplateCatalog.js` (synced at boot), tests in `tests/unit/biDashboardData.test.js`.
2. The dashboards-as-code script and the shared sections, on the restaurant master first (replacing today's).
3. The five other masters.
4. Provision a test client per type from the demo data and check each dashboard on screen.
