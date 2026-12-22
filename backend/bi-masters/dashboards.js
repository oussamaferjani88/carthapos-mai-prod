/**
 * The master BI dashboard of each business type, as code (BI_DASHBOARDS_PLAN.md §3).
 * scripts/sync-bi-masters.js creates or updates them in Metabase; provisioning then copies a
 * master for each client with the client's tenant filter baked in.
 *
 * A dashboard is a list of sections; a section is a heading and cards laid out left to right
 * on the 24-column grid. Every master holds the sections of the modules any shop may add
 * (order types, sizes, suppliers, promotions…): a client's copy keeps only the cards of the modules their
 * till has (cardModules.js). Business types are the sectors of config/moduleCatalog.json.
 */
const { SALES, PRODUCTS, ORDER_TYPES, VARIANTS, SUPPLIERS, MARGIN, CASH, STOCK, PROMOTIONS, BATCHES, PRODUCTION, LOSSES, CUSTOMERS, KITCHEN, APPOINTMENTS } = require('./cards');

const section = (title, cards) => ({ title, cards });

const SALES_SECTION = section('Ventes', [
  SALES.revenue, SALES.salesCount, SALES.basket, SALES.itemsPerSale,
  SALES.revenueByDay, SALES.revenueByMonth,
  SALES.salesByHour, SALES.revenueByWeekday,
]);
const PRODUCTS_SECTION = section('Produits', [
  PRODUCTS.topByQuantity, PRODUCTS.topByRevenue, PRODUCTS.revenueByCategory, SALES.paymentMethods,
]);
const CASH_SECTION = section('Caisse', [
  CASH.revenueByCashier, CASH.cashDifferenceByCashier, CASH.shifts, CASH.refundsByDay,
]);
const STOCK_SECTION = section('Stock', [
  STOCK.stockValue, STOCK.lowStockCount, LOSSES.lossValue, LOSSES.lossQuantity,
  STOCK.lowStock, STOCK.stockFlow,
]);
const CUSTOMERS_SECTION = section('Clients', [
  CUSTOMERS.customerCount, CUSTOMERS.returningCustomers, CUSTOMERS.topCustomers,
]);
const MARGIN_SECTION = section('Marge', [
  MARGIN.grossMargin, MARGIN.marginRate, MARGIN.marginByCategory,
]);

const ORDER_TYPES_SECTION = section('Sur place, à emporter, livraison', [
  ORDER_TYPES.revenueByOrderType, ORDER_TYPES.orderTypesByDay, ORDER_TYPES.basketByOrderType, ORDER_TYPES.orderTypesByHour,
]);
const VARIANTS_SECTION = section('Tailles et couleurs', [VARIANTS.bestSizes, VARIANTS.bestColors, VARIANTS.bestVariants]);
const SUPPLIERS_SECTION = section('Fournisseurs et achats', [
  SUPPLIERS.purchasesTotal, SUPPLIERS.purchasesCount, SUPPLIERS.paidTotal, SUPPLIERS.owedTotal,
  SUPPLIERS.purchasesByMonth, SUPPLIERS.accounts, SUPPLIERS.costIncreases, SUPPLIERS.revenueBySupplier,
]);
const PROMOTIONS_SECTION = section('Promotions', [PROMOTIONS.given, PROMOTIONS.tickets, PROMOTIONS.byMonth, PROMOTIONS.best]);
const BATCHES_SECTION = section('Lots et péremptions', [BATCHES.expiredValue, BATCHES.soonValue, BATCHES.next]);
const PRODUCTION_SECTION = section('Production', [PRODUCTION.cost, PRODUCTION.count, PRODUCTION.byProduct, PRODUCTION.byDay]);

const DASHBOARDS = {
  restaurant: {
    name: 'Restaurant — modèle',
    description: 'Tableau de bord type d’un restaurant : ventes, cuisine, tables, caisse, stock et clients.',
    sections: [
      SALES_SECTION,
      section('Cuisine et tables', [
        KITCHEN.kitchenOrders, KITCHEN.prepTime, KITCHEN.kitchenByStatus,
        KITCHEN.kitchenByHour, KITCHEN.itemsByDepartment, KITCHEN.tables,
      ]),
      ORDER_TYPES_SECTION, PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, CASH_SECTION, STOCK_SECTION, BATCHES_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, CUSTOMERS_SECTION,
    ],
  },
  'fast-food': {
    name: 'Fast-food — modèle',
    description: 'Tableau de bord type d’un fast-food : ventes, cuisine, heures de pointe, sur place et à emporter, caisse et stock.',
    sections: [
      SALES_SECTION,
      section('Cuisine et heures de pointe', [
        KITCHEN.kitchenOrders, KITCHEN.prepTime, KITCHEN.kitchenByStatus,
        KITCHEN.peakHours, KITCHEN.itemsByDepartment, KITCHEN.tables,
      ]),
      ORDER_TYPES_SECTION, PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, CASH_SECTION, STOCK_SECTION, BATCHES_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, CUSTOMERS_SECTION,
    ],
  },
  cafe: {
    name: 'Café / Bar — modèle',
    description: 'Tableau de bord type d’un café ou d’un bar : heures de pointe, produits, tables, caisse et clients fidèles.',
    sections: [
      SALES_SECTION,
      section('Heures de pointe et tables', [KITCHEN.peakHours, KITCHEN.tables, CUSTOMERS.loyalCustomers]),
      ORDER_TYPES_SECTION, PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, CASH_SECTION, STOCK_SECTION, BATCHES_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, CUSTOMERS_SECTION,
    ],
  },
  bakery: {
    name: 'Boulangerie / Pâtisserie — modèle',
    description: 'Tableau de bord type d’une boulangerie : pic du matin, produits, pertes, caisse et stock.',
    sections: [
      SALES_SECTION,
      section('Le matin et les pertes', [
        LOSSES.lossQuantity, LOSSES.lossValue, KITCHEN.morningSales, LOSSES.lossesByProduct, LOSSES.lossesByDay,
      ]),
      PRODUCTION_SECTION, ORDER_TYPES_SECTION, PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, CASH_SECTION,
      section('Stock', [STOCK.stockValue, STOCK.lowStockCount, STOCK.lowStock, STOCK.stockFlow]),
      BATCHES_SECTION, SUPPLIERS_SECTION,
      CUSTOMERS_SECTION,
    ],
  },
  retail: {
    name: 'Commerce de détail — modèle',
    description: 'Tableau de bord type d’un commerce : ventes, marge, rotation du stock, ruptures et fournisseurs.',
    sections: [
      SALES_SECTION, MARGIN_SECTION,
      PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION,
      section('Stock', [
        STOCK.stockValue, STOCK.lowStockCount, LOSSES.lossValue, LOSSES.lossQuantity,
        STOCK.lowStock, STOCK.stockFlow, STOCK.rotation,
      ]),
      BATCHES_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, ORDER_TYPES_SECTION, CASH_SECTION,
      section('Clients', [CUSTOMERS.customerCount, CUSTOMERS.returningCustomers, CUSTOMERS.topCustomers, CUSTOMERS.loyalCustomers]),
    ],
  },
  pharmacy: {
    name: 'Pharmacie — modèle',
    description: 'Tableau de bord type d’une pharmacie : stock critique d’abord, puis ventes, marge, fournisseurs et caisse.',
    sections: [
      section('Stock critique', [
        STOCK.lowStockCount, STOCK.stockValue, LOSSES.lossValue, LOSSES.lossQuantity,
        STOCK.lowStock, STOCK.stockFlow, STOCK.rotation,
      ]),
      BATCHES_SECTION, SALES_SECTION, MARGIN_SECTION,
      PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, ORDER_TYPES_SECTION, CASH_SECTION, CUSTOMERS_SECTION,
    ],
  },
  beauty: {
    name: 'Salon de beauté — modèle',
    description: 'Tableau de bord type d’un salon de beauté : rendez-vous, absences, prestations, ventes, caisse et clients fidèles.',
    sections: [
      section('Rendez-vous', [
        APPOINTMENTS.appointmentCount, APPOINTMENTS.noShowRate, APPOINTMENTS.cancelRate, APPOINTMENTS.serviceRevenue,
        APPOINTMENTS.appointmentsByDay, APPOINTMENTS.appointmentsByWeekday,
        APPOINTMENTS.revenueByService, APPOINTMENTS.loyalClients,
      ]),
      SALES_SECTION, ORDER_TYPES_SECTION, PRODUCTS_SECTION, VARIANTS_SECTION, PROMOTIONS_SECTION, STOCK_SECTION, BATCHES_SECTION, PRODUCTION_SECTION, SUPPLIERS_SECTION, CASH_SECTION, CUSTOMERS_SECTION,
    ],
  },
};

module.exports = { DASHBOARDS };
