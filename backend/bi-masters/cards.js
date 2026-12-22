/**
 * The cards of the master BI dashboards (BI_DASHBOARDS_PLAN.md §3), as code.
 *
 * Every card is native SQL on the warehouse (PostgreSQL) and never names a shop: provisioning
 * wraps each tenant table in a `"tenantId" = <client>` derived table when it copies the master
 * for a client (utils/sql-tenant-filter.js). So the SQL must only read warehouse tables
 * (fact_*, dim_* — dim_time is shared) and CTEs; scripts/sync-bi-masters.js checks that each
 * card passes that filter before anything is written to Metabase.
 *
 * Conventions the warehouse guarantees: days and hours are the shop's local time; fact_sales
 * holds paid sales and the returns made on them (a return is a row with a NEGATIVE total, its
 * lines negative too), so every sum is net; a card that counts or averages sales leaves the
 * returns out with salesCount / averageSale. Unpaid and cancelled sales never get here; the
 * warehouse holds one snapshot per shop (the latest export), so no card de-duplicates.
 *
 * A card: { key, name, display, sql, width, height, dimensions?, metrics?, stacked?, money?,
 *           percent? }. `width` is on Metabase's 24-column grid.
 */

const WEEKDAYS = "ARRAY['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi']";
const weekdayLabel = (col) => `(${WEEKDAYS})[${col} + 1]`;
const weekdayOrder = (col) => `(${col} + 6) % 7`; // Monday first
const round2 = (expr) => `ROUND((${expr})::numeric, 2)`;
const capFirst = (expr) => `(UPPER(LEFT(${expr}, 1)) || SUBSTRING(${expr} FROM 2))`; // "cuisine chaude" -> "Cuisine chaude"

const PAYMENT_LABEL = `CASE LOWER(COALESCE("paymentMethod", ''))
    WHEN 'cash' THEN 'Espèces' WHEN 'card' THEN 'Carte' WHEN 'mobile' THEN 'Paiement mobile'
    WHEN 'cheque' THEN 'Chèque' WHEN 'credit' THEN 'Crédit' WHEN 'debit' THEN 'Débit'
    WHEN 'bank_transfer' THEN 'Virement' WHEN '' THEN 'Inconnu' ELSE "paymentMethod" END`;

const KITCHEN_STATUS_LABEL = `CASE LOWER(status)
    WHEN 'pending' THEN 'En attente' WHEN 'preparing' THEN 'En préparation' WHEN 'cooking' THEN 'En cuisson'
    WHEN 'ready' THEN 'Prête' WHEN 'served' THEN 'Servie' WHEN 'completed' THEN 'Terminée'
    WHEN 'cancelled' THEN 'Annulée' ELSE status END`;

const APPOINTMENT_STATUS_LABEL = `CASE LOWER(status)
    WHEN 'scheduled' THEN 'Planifié' WHEN 'confirmed' THEN 'Confirmé' WHEN 'pending' THEN 'En attente'
    WHEN 'in_progress' THEN 'En cours' WHEN 'completed' THEN 'Réalisé' WHEN 'cancelled' THEN 'Annulé'
    WHEN 'no_show' THEN 'Absent' ELSE status END`;

const ORDER_TYPE_LABEL = (col = '"orderType"') => `CASE ${col} WHEN 'takeaway' THEN 'À emporter' WHEN 'delivery' THEN 'Livraison' ELSE 'Sur place' END`;

/** The number of sales (returns are negative rows) and the net money per sale. */
const salesCount = (col = 'total') => `COUNT(*) FILTER (WHERE ${col} >= 0)`;
const averageSale = (col = 'total') => `SUM(${col}) / NULLIF(${salesCount(col)}, 0)`;

function card(key, name, display, sql, opts = {}) {
  return { key, name, display, sql: sql.replace(/\s+\n/g, '\n').trim(), width: 6, height: 3, ...opts };
}
const scalar = (key, name, sql, opts = {}) => card(key, name, 'scalar', sql, { width: 6, height: 3, ...opts });
const chart = (display, key, name, sql, dimensions, metrics, opts = {}) =>
  card(key, name, display, sql, { width: 12, height: 7, dimensions, metrics, ...opts });
const table = (key, name, sql, opts = {}) => card(key, name, 'table', sql, { width: 12, height: 7, ...opts });

// ── Sales ────────────────────────────────────────────────────────────────────
const SALES = {
  revenue: scalar('revenue', 'Chiffre d’affaires', `SELECT ${round2('SUM(total)')} AS "Chiffre d’affaires" FROM fact_sales`, { money: ['Chiffre d’affaires'] }),
  salesCount: scalar('sales_count', 'Nombre de ventes', `SELECT ${salesCount()} AS "Ventes" FROM fact_sales`),
  basket: scalar('basket', 'Panier moyen', `SELECT ${round2(averageSale())} AS "Panier moyen" FROM fact_sales`, { money: ['Panier moyen'] }),
  itemsPerSale: scalar('items_per_sale', 'Articles par vente', `
SELECT ROUND((SELECT SUM(quantity) FROM fact_sale_items)::numeric
       / NULLIF((SELECT ${salesCount()} FROM fact_sales), 0), 2) AS "Articles par vente"`),
  revenueByDay: chart('line', 'revenue_by_day', 'Chiffre d’affaires par jour', `
SELECT t.date::date AS "Jour", ${round2('SUM(s.total)')} AS "Chiffre d’affaires"
FROM fact_sales s
JOIN dim_time t ON t.id = s."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Jour'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
  revenueByMonth: chart('bar', 'revenue_by_month', 'Chiffre d’affaires par mois', `
SELECT date_trunc('month', t.date)::date AS "Mois", ${round2('SUM(s.total)')} AS "Chiffre d’affaires"
FROM fact_sales s
JOIN dim_time t ON t.id = s."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Mois'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
  salesByHour: chart('bar', 'sales_by_hour', 'Ventes par heure', `
SELECT "transactionHour" AS "Heure", ${salesCount()} AS "Ventes", ${round2('SUM(total)')} AS "Chiffre d’affaires"
FROM fact_sales
WHERE "transactionHour" IS NOT NULL
GROUP BY 1
ORDER BY 1`, ['Heure'], ['Ventes']),
  revenueByWeekday: chart('bar', 'revenue_by_weekday', 'Chiffre d’affaires par jour de la semaine', `
SELECT ${weekdayLabel('t."dayOfWeek"')} AS "Jour", ${round2('SUM(s.total)')} AS "Chiffre d’affaires"
FROM fact_sales s
JOIN dim_time t ON t.id = s."dimTimeId"
GROUP BY t."dayOfWeek"
ORDER BY ${weekdayOrder('t."dayOfWeek"')}`, ['Jour'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
  paymentMethods: chart('pie', 'payment_methods', 'Chiffre d’affaires par moyen de paiement', `
SELECT ${PAYMENT_LABEL} AS "Moyen de paiement", ${round2('SUM(total)')} AS "Chiffre d’affaires"
FROM fact_sales
GROUP BY 1
ORDER BY 2 DESC`, ['Moyen de paiement'], ['Chiffre d’affaires']),
};

// ── Products ─────────────────────────────────────────────────────────────────
const PRODUCTS = {
  topByQuantity: chart('row', 'top_products_quantity', 'Top 10 produits (quantités vendues)', `
SELECT COALESCE("itemName", "productName", 'Produit inconnu') AS "Produit", SUM(quantity) AS "Quantité"
FROM fact_sale_items
GROUP BY 1
ORDER BY 2 DESC
LIMIT 10`, ['Produit'], ['Quantité']),
  topByRevenue: chart('row', 'top_products_revenue', 'Top 10 produits (chiffre d’affaires)', `
SELECT COALESCE("itemName", "productName", 'Produit inconnu') AS "Produit", ${round2('SUM("lineTotal")')} AS "Chiffre d’affaires"
FROM fact_sale_items
GROUP BY 1
ORDER BY 2 DESC
LIMIT 10`, ['Produit'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
  revenueByCategory: chart('pie', 'revenue_by_category', 'Chiffre d’affaires par catégorie', `
SELECT COALESCE(INITCAP(NULLIF(category, '')), 'Sans catégorie') AS "Catégorie", ${round2('SUM("lineTotal")')} AS "Chiffre d’affaires"
FROM fact_sale_items
GROUP BY 1
ORDER BY 2 DESC`, ['Catégorie'], ['Chiffre d’affaires']),
  revenueBySupplier: chart('bar', 'revenue_by_supplier', 'Chiffre d’affaires par fournisseur', `
SELECT COALESCE(NULLIF(p.supplier, ''), 'Sans fournisseur') AS "Fournisseur", ${round2('SUM(i."lineTotal")')} AS "Chiffre d’affaires"
FROM fact_sale_items i
JOIN dim_products p ON p.id = i."dimProductId"
GROUP BY 1
ORDER BY 2 DESC
LIMIT 15`, ['Fournisseur'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
};

// ── Order types (takeaway module) ────────────────────────────────────────────
const ORDER_TYPES = {
  revenueByOrderType: chart('pie', 'revenue_by_order_type', 'Chiffre d’affaires : sur place, à emporter, livraison', `
SELECT ${ORDER_TYPE_LABEL()} AS "Type de commande", ${round2('SUM(total)')} AS "Chiffre d’affaires"
FROM fact_sales
GROUP BY 1
ORDER BY 2 DESC`, ['Type de commande'], ['Chiffre d’affaires']),
  orderTypesByDay: chart('bar', 'order_types_by_day', 'Ventes par jour et type de commande', `
SELECT t.date::date AS "Jour", ${ORDER_TYPE_LABEL('s."orderType"')} AS "Type de commande", ${salesCount('s.total')} AS "Ventes"
FROM fact_sales s
JOIN dim_time t ON t.id = s."dimTimeId"
GROUP BY 1, 2
ORDER BY 1`, ['Jour', 'Type de commande'], ['Ventes'], { stacked: true }),
  orderTypesByHour: chart('bar', 'order_types_by_hour', 'Ventes par heure et type de commande', `
SELECT "transactionHour" AS "Heure", ${ORDER_TYPE_LABEL()} AS "Type de commande", ${salesCount()} AS "Ventes"
FROM fact_sales
WHERE "transactionHour" IS NOT NULL
GROUP BY 1, 2
ORDER BY 1`, ['Heure', 'Type de commande'], ['Ventes'], { stacked: true }),
  basketByOrderType: chart('bar', 'basket_by_order_type', 'Panier moyen par type de commande', `
SELECT ${ORDER_TYPE_LABEL()} AS "Type de commande", ${salesCount()} AS "Ventes", ${round2(averageSale())} AS "Panier moyen"
FROM fact_sales
GROUP BY 1
ORDER BY 3 DESC NULLS LAST`, ['Type de commande'], ['Panier moyen'], { money: ['Panier moyen'] }),
};

// ── Sizes and colours (variants module) ──────────────────────────────────────
const VARIANTS = {
  bestSizes: chart('bar', 'best_sizes', 'Tailles les plus vendues', `
SELECT size AS "Taille", SUM(quantity) AS "Quantité"
FROM fact_sale_items
WHERE size IS NOT NULL
GROUP BY 1
ORDER BY 2 DESC
LIMIT 15`, ['Taille'], ['Quantité']),
  bestColors: chart('bar', 'best_colors', 'Couleurs les plus vendues', `
SELECT color AS "Couleur", SUM(quantity) AS "Quantité"
FROM fact_sale_items
WHERE color IS NOT NULL
GROUP BY 1
ORDER BY 2 DESC
LIMIT 15`, ['Couleur'], ['Quantité']),
  bestVariants: table('best_variants', 'Articles par taille et couleur : ventes et stock restant', `
SELECT COALESCE(MAX(i."itemName"), MAX(i."productName")) AS "Article", MAX(i.size) AS "Taille", MAX(i.color) AS "Couleur",
       SUM(i.quantity) AS "Vendus", ${round2('SUM(i."lineTotal")')} AS "Chiffre d’affaires", MAX(inv.stock) AS "Stock restant"
FROM fact_sale_items i
LEFT JOIN fact_inventory inv ON inv."dimProductId" = i."dimProductId"
WHERE i.size IS NOT NULL OR i.color IS NOT NULL
GROUP BY i."dimProductId"
ORDER BY 4 DESC, 5 DESC
LIMIT 50`, { width: 24, money: ['Chiffre d’affaires'] }),
};

// ── Suppliers (suppliers module; cancelled deliveries never reach the warehouse) ──
const SUPPLIER_ACCOUNTS = `(
  SELECT COALESCE("supplierId", "supplierName") AS who, MAX("supplierName") AS name,
         ROUND(SUM(bought)::numeric, 2) AS bought, ROUND(SUM(paid)::numeric, 2) AS paid, ROUND(SUM(bought - paid)::numeric, 2) AS owed
  FROM (
    SELECT "supplierId", "supplierName", total AS bought, 0 AS paid FROM fact_purchases
    UNION ALL
    SELECT "supplierId", "supplierName", 0 AS bought, amount AS paid FROM fact_supplier_payments
  ) entries
  GROUP BY 1
) accounts`;
const SUPPLIERS = {
  purchasesTotal: scalar('purchases_total', 'Achats aux fournisseurs', `SELECT COALESCE(${round2('SUM(total)')}, 0) AS "Achats" FROM fact_purchases`, { money: ['Achats'] }),
  purchasesCount: scalar('purchases_count', 'Réceptions', 'SELECT COUNT(*) AS "Réceptions" FROM fact_purchases'),
  paidTotal: scalar('suppliers_paid', 'Payé aux fournisseurs', `SELECT COALESCE(${round2('SUM(amount)')}, 0) AS "Payé" FROM fact_supplier_payments`, { money: ['Payé'] }),
  owedTotal: scalar('suppliers_owed', 'Reste à payer aux fournisseurs', `
SELECT COALESCE(SUM(GREATEST(owed, 0)), 0) AS "Reste à payer"
FROM ${SUPPLIER_ACCOUNTS}`, { money: ['Reste à payer'] }),
  purchasesByMonth: chart('bar', 'purchases_by_month', 'Achats par mois', `
SELECT date_trunc('month', t.date)::date AS "Mois", ${round2('SUM(p.total)')} AS "Achats"
FROM fact_purchases p
JOIN dim_time t ON t.id = p."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Mois'], ['Achats'], { money: ['Achats'] }),
  accounts: table('supplier_accounts', 'Comptes des fournisseurs', `
SELECT name AS "Fournisseur", bought AS "Acheté", paid AS "Payé", owed AS "Reste à payer"
FROM ${SUPPLIER_ACCOUNTS}
ORDER BY 4 DESC, 2 DESC`, { money: ['Acheté', 'Payé', 'Reste à payer'] }),
  costIncreases: table('cost_increases', 'Prix d’achat en hausse (dernière réception)', `
SELECT last.product AS "Produit", last.supplier_name AS "Fournisseur", last.cost_before AS "Ancien prix", last.cost_now AS "Nouveau prix",
       ROUND((100 * (last.cost_now - last.cost_before) / last.cost_before)::numeric, 1) AS "Hausse (%)"
FROM (
  SELECT DISTINCT ON ("productId") "productName" AS product, "supplierName" AS supplier_name,
         "previousCost" AS cost_before, "unitCost" AS cost_now
  FROM fact_purchase_items
  WHERE "unitCost" > 0
  ORDER BY "productId", "dimTimeId" DESC NULLS LAST, "purchaseItemId"::bigint DESC
) last
WHERE last.cost_before > 0 AND last.cost_now > last.cost_before
ORDER BY 5 DESC
LIMIT 20`, { money: ['Ancien prix', 'Nouveau prix'], percent: ['Hausse (%)'] }),
  revenueBySupplier: PRODUCTS.revenueBySupplier,
};

// ── Margin (products with a purchase cost; VAT taken out of the selling side) ──
const MARGIN_LINES = `
FROM fact_sale_items i
JOIN dim_products p ON p.id = i."dimProductId"
WHERE p."costPrice" IS NOT NULL`;
const MARGIN = {
  grossMargin: scalar('gross_margin', 'Marge brute (HT)', `
SELECT ${round2('SUM(i."lineTotal" - COALESCE(i."vatAmount", 0) - i.quantity * p."costPrice")')} AS "Marge brute"${MARGIN_LINES}`, { money: ['Marge brute'] }),
  marginRate: scalar('margin_rate', 'Taux de marge', `
SELECT ROUND((100 * SUM(i."lineTotal" - COALESCE(i."vatAmount", 0) - i.quantity * p."costPrice")
       / NULLIF(SUM(i."lineTotal" - COALESCE(i."vatAmount", 0)), 0))::numeric, 1) AS "Taux de marge (%)"${MARGIN_LINES}`, { percent: ['Taux de marge (%)'] }),
  marginByCategory: chart('bar', 'margin_by_category', 'Marge brute par catégorie (HT)', `
SELECT COALESCE(INITCAP(NULLIF(i.category, '')), 'Sans catégorie') AS "Catégorie",
       ${round2('SUM(i."lineTotal" - COALESCE(i."vatAmount", 0) - i.quantity * p."costPrice")')} AS "Marge brute"${MARGIN_LINES}
GROUP BY 1
ORDER BY 2 DESC`, ['Catégorie'], ['Marge brute'], { money: ['Marge brute'] }),
};

// ── Cash desk ────────────────────────────────────────────────────────────────
const CASH = {
  revenueByCashier: chart('bar', 'revenue_by_cashier', 'Chiffre d’affaires par caissier', `
SELECT COALESCE(NULLIF("cashierName", ''), 'Inconnu') AS "Caissier", ${salesCount()} AS "Ventes", ${round2('SUM(total)')} AS "Chiffre d’affaires"
FROM fact_sales
GROUP BY 1
ORDER BY 3 DESC`, ['Caissier'], ['Chiffre d’affaires'], { money: ['Chiffre d’affaires'] }),
  cashDifferenceByCashier: chart('bar', 'cash_difference_by_cashier', 'Écarts de caisse par caissier (compté − attendu)', `
SELECT COALESCE(NULLIF("userName", ''), 'Inconnu') AS "Caissier", ${round2('SUM(difference)')} AS "Écart de caisse", COUNT(*) AS "Services"
FROM fact_shifts
WHERE "closedAt" IS NOT NULL
GROUP BY 1
ORDER BY 2`, ['Caissier'], ['Écart de caisse'], { money: ['Écart de caisse'] }),
  shifts: table('shifts', 'Services de caisse', `
SELECT t.date::date AS "Jour", sh."userName" AS "Caissier", sh."openHour" AS "Ouverture (h)",
       sh."durationMinutes" AS "Durée (min)", sh."openingFloat" AS "Fond de caisse",
       sh."closingExpected" AS "Attendu", sh."closingActual" AS "Compté", sh.difference AS "Écart"
FROM fact_shifts sh
LEFT JOIN dim_time t ON t.id = sh."dimTimeId"
WHERE sh."closedAt" IS NOT NULL
ORDER BY sh."openedAt" DESC
LIMIT 100`),
  refundsByDay: chart('bar', 'refunds_by_day', 'Remboursements par jour (rapports Z)', `
SELECT t.date::date AS "Jour", SUM(z."refundCount") AS "Remboursements", ${round2('SUM(z."refundTotal")')} AS "Montant remboursé"
FROM fact_z_reports z
JOIN dim_time t ON t.id = z."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Jour'], ['Montant remboursé'], { money: ['Montant remboursé'] }),
};

// ── Stock ────────────────────────────────────────────────────────────────────
const STOCK = {
  stockValue: scalar('stock_value', 'Valeur du stock (prix d’achat)', `
SELECT ${round2('SUM(stock * "costPrice")')} AS "Valeur du stock"
FROM fact_inventory
WHERE "costPrice" IS NOT NULL AND stock > 0`, { money: ['Valeur du stock'] }),
  lowStockCount: scalar('low_stock_count', 'Produits sous le stock minimum', `
SELECT COUNT(*) AS "Produits"
FROM fact_inventory
WHERE "minStock" IS NOT NULL AND stock <= "minStock"`),
  lowStock: table('low_stock', 'Stock bas : à commander', `
SELECT "productName" AS "Produit", stock AS "Stock", "minStock" AS "Stock minimum", "minStock" - stock AS "Manque"
FROM fact_inventory
WHERE "minStock" IS NOT NULL AND stock <= "minStock"
ORDER BY stock - "minStock", "productName"`),
  stockFlow: chart('bar', 'stock_flow', 'Entrées et sorties de stock par jour', `
SELECT t.date::date AS "Jour",
       SUM(CASE WHEN m."stockChange" > 0 THEN m."stockChange" ELSE 0 END) AS "Entrées",
       SUM(CASE WHEN m."stockChange" < 0 THEN -m."stockChange" ELSE 0 END) AS "Sorties"
FROM fact_stock_movements m
JOIN dim_time t ON t.id = m."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Jour'], ['Entrées', 'Sorties']),
  rotation: table('stock_rotation', 'Rotation du stock', `
WITH sold AS (
  SELECT "dimProductId" AS pid, SUM(quantity) AS qty FROM fact_sale_items GROUP BY 1
), span AS (
  SELECT GREATEST(COUNT(DISTINCT "dimTimeId"), 1) AS days FROM fact_sales
)
SELECT i."productName" AS "Produit", i.stock AS "Stock", COALESCE(sold.qty, 0) AS "Vendus",
       ROUND((COALESCE(sold.qty, 0) / span.days)::numeric, 2) AS "Ventes par jour",
       CASE WHEN COALESCE(sold.qty, 0) = 0 THEN NULL
            ELSE ROUND((i.stock * span.days / sold.qty)::numeric, 1) END AS "Jours de stock"
FROM fact_inventory i
LEFT JOIN sold ON sold.pid = i."dimProductId"
CROSS JOIN span
ORDER BY "Jours de stock" NULLS LAST, i."productName"`, { width: 24 }),
};

// ── Promotions (promotions module) ────────────────────────────────────────────
const PROMOTIONS = {
  given: scalar('promotions_given', 'Remises des promotions', `SELECT COALESCE(${round2('SUM(amount)')}, 0) AS "Remises" FROM fact_sale_promotions`, { money: ['Remises'] }),
  tickets: scalar('promotions_tickets', 'Tickets avec une promotion', 'SELECT COUNT(DISTINCT "saleId") AS "Tickets" FROM fact_sale_promotions'),
  byMonth: chart('bar', 'promotions_by_month', 'Remises des promotions par mois', `
SELECT date_trunc('month', t.date)::date AS "Mois", ${round2('SUM(p.amount)')} AS "Remises"
FROM fact_sale_promotions p
JOIN dim_time t ON t.id = p."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Mois'], ['Remises'], { money: ['Remises'] }),
  best: table('promotions_best', 'Promotions : utilisation et ventes', `
SELECT p."promotionName" AS "Promotion", COUNT(DISTINCT p."saleId") AS "Tickets", ${round2('SUM(p.amount)')} AS "Remises", ${round2('SUM(s.total)')} AS "Total de ces tickets"
FROM fact_sale_promotions p
JOIN fact_sales s ON s."saleId" = p."saleId"
GROUP BY 1
ORDER BY 2 DESC
LIMIT 30`, { money: ['Remises', 'Total de ces tickets'] }),
};

// ── Batches and expiry dates (serial-batch module) ────────────────────────────
const BATCHES = {
  expiredValue: scalar('batches_expired', 'Périmé en stock (prix d’achat)', `
SELECT COALESCE(${round2('SUM(quantity * COALESCE("unitCost", 0))')}, 0) AS "Périmé"
FROM fact_batches
WHERE "expiresOn" < CURRENT_DATE`, { money: ['Périmé'] }),
  soonValue: scalar('batches_soon', 'Périme dans les 30 jours (prix d’achat)', `
SELECT COALESCE(${round2('SUM(quantity * COALESCE("unitCost", 0))')}, 0) AS "Bientôt périmé"
FROM fact_batches
WHERE "expiresOn" >= CURRENT_DATE AND "expiresOn" <= CURRENT_DATE + 30`, { money: ['Bientôt périmé'] }),
  next: table('batches_next', 'Lots à vendre ou à retirer en premier', `
SELECT "productName" AS "Produit", "batchNumber" AS "Lot", "expiresOn" AS "Périme le", ("expiresOn" - CURRENT_DATE) AS "Jours restants", quantity AS "Quantité"
FROM fact_batches
WHERE "expiresOn" <= CURRENT_DATE + 90
ORDER BY 3
LIMIT 50`),
};

// ── Recipes and production (production module) ─────────────────────────────────
const PRODUCTION = {
  cost: scalar('production_cost', 'Coût des fournées', `SELECT COALESCE(${round2('SUM(cost)')}, 0) AS "Coût" FROM fact_productions`, { money: ['Coût'] }),
  count: scalar('production_count', 'Fournées', 'SELECT COUNT(*) AS "Fournées" FROM fact_productions'),
  byProduct: chart('row', 'production_by_product', 'Quantités produites', `
SELECT "productName" AS "Produit", ${round2('SUM(quantity)')} AS "Quantité"
FROM fact_productions
GROUP BY 1
ORDER BY 2 DESC
LIMIT 15`, ['Produit'], ['Quantité']),
  byDay: chart('bar', 'production_cost_by_day', 'Coût des fournées par jour', `
SELECT t.date::date AS "Jour", ${round2('SUM(p.cost)')} AS "Coût"
FROM fact_productions p
JOIN dim_time t ON t.id = p."dimTimeId"
GROUP BY 1
ORDER BY 1`, ['Jour'], ['Coût'], { money: ['Coût'] }),
};

// ── Losses (waste movements) ───────────────────────────────────────────────────
const LOSSES = {
  lossValue: scalar('loss_value', 'Pertes (prix d’achat)', `
SELECT ${round2('SUM(ABS(m."stockChange") * p."costPrice")')} AS "Pertes"
FROM fact_stock_movements m
JOIN dim_products p ON p.id = m."dimProductId"
WHERE m."movementType" = 'waste' AND p."costPrice" IS NOT NULL`, { money: ['Pertes'] }),
  lossQuantity: scalar('loss_quantity', 'Pièces perdues', `
SELECT COALESCE(SUM(ABS("stockChange")), 0) AS "Pièces perdues"
FROM fact_stock_movements
WHERE "movementType" = 'waste'`),
  lossesByProduct: chart('row', 'losses_by_product', 'Pertes par produit', `
SELECT COALESCE("productName", 'Produit inconnu') AS "Produit", SUM(ABS("stockChange")) AS "Quantité perdue"
FROM fact_stock_movements
WHERE "movementType" = 'waste'
GROUP BY 1
ORDER BY 2 DESC
LIMIT 10`, ['Produit'], ['Quantité perdue']),
  lossesByDay: chart('bar', 'losses_by_day', 'Pertes par jour', `
SELECT t.date::date AS "Jour", SUM(ABS(m."stockChange")) AS "Quantité perdue"
FROM fact_stock_movements m
JOIN dim_time t ON t.id = m."dimTimeId"
WHERE m."movementType" = 'waste'
GROUP BY 1
ORDER BY 1`, ['Jour'], ['Quantité perdue']),
};

// ── Customers (names only: contact details never reach the warehouse) ────────
const CUSTOMERS = {
  customerCount: scalar('customer_count', 'Clients enregistrés', 'SELECT COUNT(*) AS "Clients" FROM dim_customers'),
  returningCustomers: scalar('returning_customers', 'Clients revenus (2 achats ou plus)', `
SELECT COUNT(*) AS "Clients revenus"
FROM (
  SELECT "dimCustomerId" FROM fact_sales
  WHERE "dimCustomerId" IS NOT NULL
  GROUP BY 1
  HAVING ${salesCount()} >= 2
) r`),
  topCustomers: table('top_customers', 'Meilleurs clients', `
SELECT c.name AS "Client", ${salesCount('s.total')} AS "Achats", ${round2('SUM(s.total)')} AS "Dépenses",
       ${round2(averageSale('s.total'))} AS "Panier moyen"
FROM fact_sales s
JOIN dim_customers c ON c.id = s."dimCustomerId"
GROUP BY c.id, c.name
ORDER BY 3 DESC
LIMIT 10`),
  loyalCustomers: table('loyal_customers', 'Clients fidèles (points de fidélité)', `
SELECT name AS "Client", "loyaltyPoints" AS "Points", "visitCount" AS "Visites"
FROM dim_customers
WHERE COALESCE("loyaltyPoints", 0) > 0
ORDER BY 2 DESC
LIMIT 10`),
};

// ── Restaurant / café: kitchen and tables ────────────────────────────────────
const KITCHEN = {
  prepTime: scalar('prep_time', 'Temps de préparation moyen (min)', `
SELECT ROUND(AVG(EXTRACT(EPOCH FROM ("readyAt" - "startedAt")) / 60)::numeric, 1) AS "Minutes"
FROM fact_kitchen_orders
WHERE "readyAt" IS NOT NULL AND "startedAt" IS NOT NULL AND "readyAt" >= "startedAt"`),
  kitchenOrders: scalar('kitchen_orders', 'Commandes envoyées en cuisine', 'SELECT COUNT(*) AS "Commandes" FROM fact_kitchen_orders'),
  kitchenByStatus: chart('pie', 'kitchen_by_status', 'Commandes cuisine par statut', `
SELECT ${KITCHEN_STATUS_LABEL} AS "Statut", COUNT(*) AS "Commandes"
FROM fact_kitchen_orders
GROUP BY 1
ORDER BY 2 DESC`, ['Statut'], ['Commandes']),
  kitchenByHour: chart('bar', 'kitchen_by_hour', 'Charge de la cuisine par heure', `
SELECT "transactionHour" AS "Heure", COUNT(*) AS "Commandes"
FROM fact_kitchen_orders
WHERE "transactionHour" IS NOT NULL
GROUP BY 1
ORDER BY 1`, ['Heure'], ['Commandes']),
  itemsByDepartment: chart('bar', 'items_by_department', 'Articles préparés par poste', `
SELECT COALESCE(${capFirst("NULLIF(department, '')")}, 'Sans poste') AS "Poste", SUM(quantity) AS "Articles"
FROM fact_kitchen_order_items
GROUP BY 1
ORDER BY 2 DESC`, ['Poste'], ['Articles']),
  tables: table('tables', 'Tables : chiffre d’affaires et rotation', `
SELECT 'Table ' || "tableNumber" AS "Table", ${salesCount()} AS "Ventes", ${round2('SUM(total)')} AS "Chiffre d’affaires",
       ${round2(averageSale())} AS "Panier moyen",
       ROUND((${salesCount()})::numeric / NULLIF(COUNT(DISTINCT "dimTimeId"), 0), 1) AS "Ventes par jour d’ouverture"
FROM fact_sales
WHERE "tableNumber" IS NOT NULL
GROUP BY "tableNumber"
ORDER BY 3 DESC`),
  peakHours: chart('line', 'peak_hours', 'Heures de pointe : semaine et week-end (ventes par jour)', `
WITH days AS (
  SELECT COUNT(DISTINCT s."dimTimeId") FILTER (WHERE t."dayOfWeek" BETWEEN 1 AND 5) AS weekdays,
         COUNT(DISTINCT s."dimTimeId") FILTER (WHERE t."dayOfWeek" IN (0, 6)) AS weekend_days
  FROM fact_sales s
  JOIN dim_time t ON t.id = s."dimTimeId"
)
SELECT s."transactionHour" AS "Heure",
       ROUND(COUNT(*) FILTER (WHERE s.total >= 0 AND t."dayOfWeek" BETWEEN 1 AND 5)::numeric / NULLIF(MAX(d.weekdays), 0), 1) AS "En semaine",
       ROUND(COUNT(*) FILTER (WHERE s.total >= 0 AND t."dayOfWeek" IN (0, 6))::numeric / NULLIF(MAX(d.weekend_days), 0), 1) AS "Week-end"
FROM fact_sales s
JOIN dim_time t ON t.id = s."dimTimeId"
CROSS JOIN days d
WHERE s."transactionHour" IS NOT NULL
GROUP BY 1
ORDER BY 1`, ['Heure'], ['En semaine', 'Week-end'], { width: 24 }),
  morningSales: chart('bar', 'morning_sales', 'Le matin : ventes par heure (5 h – 13 h)', `
SELECT "transactionHour" AS "Heure", ${salesCount()} AS "Ventes", ${round2('SUM(total)')} AS "Chiffre d’affaires"
FROM fact_sales
WHERE "transactionHour" BETWEEN 5 AND 13
GROUP BY 1
ORDER BY 1`, ['Heure'], ['Ventes']),
};

// ── Beauty salon: appointments ───────────────────────────────────────────────
const APPOINTMENTS = {
  appointmentCount: scalar('appointment_count', 'Rendez-vous', 'SELECT COUNT(*) AS "Rendez-vous" FROM fact_appointments'),
  noShowRate: scalar('no_show_rate', 'Taux d’absence', `
SELECT ROUND((100.0 * COUNT(*) FILTER (WHERE LOWER(status) = 'no_show') / NULLIF(COUNT(*), 0))::numeric, 1) AS "Absences (%)"
FROM fact_appointments`, { percent: ['Absences (%)'] }),
  cancelRate: scalar('cancel_rate', 'Taux d’annulation', `
SELECT ROUND((100.0 * COUNT(*) FILTER (WHERE LOWER(status) = 'cancelled') / NULLIF(COUNT(*), 0))::numeric, 1) AS "Annulations (%)"
FROM fact_appointments`, { percent: ['Annulations (%)'] }),
  serviceRevenue: scalar('service_revenue', 'Chiffre des prestations réalisées', `
SELECT ${round2('SUM("servicePrice")')} AS "Prestations"
FROM fact_appointments
WHERE LOWER(status) = 'completed'`, { money: ['Prestations'] }),
  appointmentsByDay: chart('bar', 'appointments_by_day', 'Rendez-vous par jour et statut', `
SELECT t.date::date AS "Jour", ${APPOINTMENT_STATUS_LABEL} AS "Statut", COUNT(*) AS "Rendez-vous"
FROM fact_appointments a
JOIN dim_time t ON t.id = a."dimTimeId"
GROUP BY 1, 2
ORDER BY 1`, ['Jour', 'Statut'], ['Rendez-vous'], { stacked: true }),
  revenueByService: chart('row', 'revenue_by_service', 'Chiffre par prestation (réalisées)', `
SELECT COALESCE(NULLIF("serviceName", ''), 'Prestation inconnue') AS "Prestation", COUNT(*) AS "Rendez-vous",
       ${round2('SUM("servicePrice")')} AS "Chiffre"
FROM fact_appointments
WHERE LOWER(status) = 'completed'
GROUP BY 1
ORDER BY 3 DESC NULLS LAST
LIMIT 10`, ['Prestation'], ['Chiffre'], { money: ['Chiffre'] }),
  appointmentsByWeekday: chart('bar', 'appointments_by_weekday', 'Rendez-vous par jour de la semaine', `
SELECT ${weekdayLabel('t."dayOfWeek"')} AS "Jour", COUNT(*) AS "Rendez-vous"
FROM fact_appointments a
JOIN dim_time t ON t.id = a."dimTimeId"
GROUP BY t."dayOfWeek"
ORDER BY ${weekdayOrder('t."dayOfWeek"')}`, ['Jour'], ['Rendez-vous']),
  loyalClients: table('loyal_clients', 'Clientes et clients fidèles (2 visites ou plus)', `
SELECT "customerName" AS "Client", COUNT(*) AS "Visites", ${round2('SUM("servicePrice")')} AS "Dépenses"
FROM fact_appointments
WHERE LOWER(status) = 'completed'
GROUP BY 1
HAVING COUNT(*) >= 2
ORDER BY 2 DESC, 3 DESC NULLS LAST
LIMIT 15`),
};

module.exports = { SALES, PRODUCTS, ORDER_TYPES, VARIANTS, SUPPLIERS, MARGIN, CASH, STOCK, PROMOTIONS, BATCHES, PRODUCTION, LOSSES, CUSTOMERS, KITCHEN, APPOINTMENTS };
