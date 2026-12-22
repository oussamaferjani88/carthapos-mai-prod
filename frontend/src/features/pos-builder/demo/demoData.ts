/**
 * Seed data for the live preview demo.
 *
 * WHAT THIS IS. When the operator switches the canvas to "Aperçu", the preview
 * stops being a static picture and becomes a POS running on this seed: products,
 * sales, a register, best sellers and a revenue series. It is fixed sample data —
 * the demo never touches a network or a store — chosen so the preview matches the
 * fidelity reference (the KPI row must read 1 247,50 / 23 / 54,24 / …).
 *
 * MONEY IS CENTS. Every amount here is an integer number of cents (see
 * `money.ts`). Nothing in the seed is a decimal `number`, so sums the demo later
 * performs cannot drift.
 *
 * WHY A `baseline`. The five seed sales total far less than the revenue KPI the
 * reference screenshot shows (1 247,50). Those five are only the "most recent"
 * rows a widget lists; the day's real totals live in {@link DemoBaseline}. A
 * future sale ADDS to the baseline, so the KPI stays consistent with the
 * reference from the very first interaction instead of jumping down to 45,80.
 *
 * PRODUCTS reuse the emoji glyphs of `widgets/mockData.ts` so the preview and the
 * static canvas render the same catalogue.
 */

import type { RevenuePeriod } from '../widgets/mockData';

/** A product the demo can sell. `stock` is a count, never a formatted string. */
export interface DemoProduct {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  /** Unit price in integer cents. */
  readonly priceCents: number;
  /** Emoji stand-in for a photo, matching `widgets/mockData.ts`. */
  readonly emoji: string;
  /** Units on hand. */
  readonly stock: number;
  /** At or below this (and above zero) the product is "low stock". */
  readonly lowStockThreshold: number;
  /** Sold by measure (« kg »: demo/quantity.ts), the price being for one; absent = by the piece. */
  readonly unit?: string;
  /** The promotion running on it, in two words (« −20 % »); live only. */
  readonly offer?: string;
  /** Cooked to order (or a menu with a cooked dish). Absent: not known, taken as yes. */
  readonly kitchen?: boolean;
}

/** A completed sale shown by the recent-transactions widget and the KPIs. */
export interface DemoSale {
  readonly id: string;
  readonly time: string;
  readonly items: number;
  /** `other`: a voucher, a cheque... counted in revenue, in neither drawer. */
  readonly payment: 'card' | 'cash' | 'other';
  readonly amountCents: number;
}

/** The cash register's state for the day. */
export interface DemoRegister {
  readonly status: 'open' | 'closed';
  readonly openingFloatCents: number;
  /** Card takings so far today; a runtime sale ADDS to this. */
  readonly cardCents: number;
  /** Cash takings so far today; a runtime sale ADDS to this. */
  readonly cashCents: number;
}

/**
 * VAT rate applied to the demo's tax-inclusive prices. The static cart's own
 * sample (18.70 sub-total, 3.74 tax, 22.44 total) is exactly 20%, so the demo
 * reproduces it: an embedded tax reads `total − total / (1 + rate/100)`.
 */
export const TAX_RATE_PERCENT = 20;

/**
 * Margin the demo applies to a sale when it bumps the day's profit KPI. The
 * reference day is 312.80 profit on 1 247.50 revenue (≈ 25%), so a runtime sale
 * adds `round(total * 25 / 100)` to the baseline.
 */
export const PROFIT_MARGIN_PERCENT = 25;

/** How many parked tickets the demo will hold before it refuses a new one. */
export const HOLD_CART_LIMIT = 5;

/** One row of the best-sellers ranking. */
export interface DemoBestSeller {
  readonly id: string;
  readonly name: string;
  readonly sold: number;
  readonly revenueCents: number;
}

/** A revenue point for one period; `labelKey` is a `mock.*` axis label. */
export interface DemoRevenuePoint {
  readonly labelKey: string;
  readonly valueCents: number;
}

/**
 * The day's totals the KPI row reads. It ALREADY includes the five seed sales
 * (they are the day's most recent rows, not extra turnover), so a fresh preview
 * reads exactly 1 247,50 / 23 / … as the reference shows. Only a sale added at
 * runtime (task B) increments these. The low-stock KPI is NOT here: it is live
 * from the product stock levels plus {@link DEMO_INVENTORY}'s offset.
 */
export interface DemoBaseline {
  readonly revenueCents: number;
  readonly orders: number;
  readonly clients: number;
  readonly profitCents: number;
  /** Guests served today (restaurant "couverts"); a sale adds its table's covers. */
  readonly covers: number;
  /** Tables seated and not yet paid, besides the order in progress. */
  readonly tablesOpen: number;
}

/**
 * One hour of today's trading, for the sparklines. The eleven points (8h to 18h)
 * add up EXACTLY to the baseline's revenue, orders, clients and profit, so a
 * sparkline ends on the KPI figure above it; a sale lands in the last hour.
 */
export interface DemoIntradayPoint {
  readonly hour: number;
  readonly revenueCents: number;
  readonly orders: number;
  readonly clients: number;
  readonly profitCents: number;
}

const INTRADAY_REVENUE = [4200, 9800, 15600, 10400, 14900, 21800, 11200, 5900, 10800, 12650, 7500];
const INTRADAY_ORDERS = [1, 2, 3, 2, 3, 4, 2, 1, 2, 2, 1];
const INTRADAY_CLIENTS = [1, 2, 2, 2, 2, 3, 2, 1, 2, 1, 1];

/** The day's profit spread over the hours like the revenue; the last hour takes the rounding. */
const INTRADAY_PROFIT = (() => {
  const total = INTRADAY_REVENUE.reduce((sum, value) => sum + value, 0);
  const shares = INTRADAY_REVENUE.map((value) => Math.round((value * 31280) / total));
  shares[shares.length - 1]! += 31280 - shares.reduce((sum, value) => sum + value, 0);
  return shares;
})();

export const DEMO_INTRADAY: readonly DemoIntradayPoint[] = INTRADAY_REVENUE.map((revenueCents, index) => ({
  hour: 8 + index,
  revenueCents,
  orders: INTRADAY_ORDERS[index]!,
  clients: INTRADAY_CLIENTS[index]!,
  profitCents: INTRADAY_PROFIT[index]!,
}));

/** The table the order in progress belongs to (restaurant service). */
export interface DemoTable {
  readonly number: number;
  readonly covers: number;
}

export const DEMO_TABLE: DemoTable = { number: 12, covers: 4 };

/** Bounds of the table dialog: a table number and a number of covers. */
export const TABLE_NUMBER_MAX = 99;
export const TABLE_COVERS_MAX = 20;
/** A kitchen note is one short line. */
export const NOTE_MAX_LENGTH = 80;

/**
 * Offsets that bridge the twenty demo products to the larger catalogue the
 * reference dashboard summarises.
 *
 * The twenty products in {@link DEMO_PRODUCTS} are the ones a widget can LIST;
 * the reference "Inventaire" card and the low-stock KPI describe a 156-product
 * shop (18 420,00 of stock, 8 low, 3 out). A live figure is therefore the
 * seed-derived count PLUS the matching offset, so a sale or a restock moves what
 * the operator sees while a fresh preview still resolves to the reference:
 *
 *   - `valueOffsetCents` is `1 842 000 − Σ(stock·priceCents)` for the seed, i.e.
 *     the value of the products the demo does not enumerate.
 */
export interface DemoInventory {
  readonly totalProductsOffset: number;
  readonly valueOffsetCents: number;
  readonly lowStockOffset: number;
  readonly outOfStockOffset: number;
}

export const DEMO_INVENTORY: DemoInventory = {
  totalProductsOffset: 136,
  valueOffsetCents: 1_571_110,
  lowStockOffset: 6,
  outOfStockOffset: 2,
};

export const DEMO_CATEGORIES: readonly string[] = [
  'Tout',
  'Boissons',
  'Pâtisseries',
  'Sandwichs',
  'Salades',
];

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  { id: 'p1', name: 'Café Espresso', category: 'Boissons', priceCents: 250, emoji: '☕', stock: 120, lowStockThreshold: 20 },
  { id: 'p2', name: 'Café Long', category: 'Boissons', priceCents: 300, emoji: '☕', stock: 120, lowStockThreshold: 20 },
  { id: 'p3', name: 'Café Latte', category: 'Boissons', priceCents: 350, emoji: '☕', stock: 96, lowStockThreshold: 20 },
  { id: 'p4', name: 'Cappuccino', category: 'Boissons', priceCents: 350, emoji: '☕', stock: 88, lowStockThreshold: 20 },
  { id: 'p5', name: 'Thé Vert', category: 'Boissons', priceCents: 280, emoji: '🍵', stock: 64, lowStockThreshold: 15 },
  { id: 'p6', name: 'Thé Noir', category: 'Boissons', priceCents: 280, emoji: '🍵', stock: 3, lowStockThreshold: 15 },
  { id: 'p7', name: 'Chocolat Chaud', category: 'Boissons', priceCents: 350, emoji: '🍫', stock: 42, lowStockThreshold: 15 },
  { id: 'p8', name: "Jus d'Orange", category: 'Boissons', priceCents: 300, emoji: '🍊', stock: 30, lowStockThreshold: 12 },
  { id: 'p9', name: 'Croissant', category: 'Pâtisseries', priceCents: 180, emoji: '🥐', stock: 24, lowStockThreshold: 10 },
  { id: 'p10', name: 'Pain au Chocolat', category: 'Pâtisseries', priceCents: 200, emoji: '🥐', stock: 4, lowStockThreshold: 12 },
  { id: 'p11', name: 'Muffin Myrtille', category: 'Pâtisseries', priceCents: 250, emoji: '🧁', stock: 0, lowStockThreshold: 10 },
  { id: 'p12', name: 'Tarte aux Pommes', category: 'Pâtisseries', priceCents: 300, emoji: '🍰', stock: 18, lowStockThreshold: 10 },
  { id: 'p13', name: 'Tartine jambon', category: 'Sandwichs', priceCents: 650, emoji: '🥪', stock: 22, lowStockThreshold: 8 },
  { id: 'p14', name: 'Sandwich poulet', category: 'Sandwichs', priceCents: 750, emoji: '🥪', stock: 20, lowStockThreshold: 8 },
  { id: 'p15', name: 'Croque-monsieur', category: 'Sandwichs', priceCents: 720, emoji: '🧀', stock: 16, lowStockThreshold: 8 },
  { id: 'p16', name: 'Panini thon', category: 'Sandwichs', priceCents: 690, emoji: '🥖', stock: 14, lowStockThreshold: 8 },
  { id: 'p17', name: 'Salade César', category: 'Salades', priceCents: 990, emoji: '🥗', stock: 12, lowStockThreshold: 6 },
  { id: 'p18', name: 'Salade niçoise', category: 'Salades', priceCents: 890, emoji: '🥗', stock: 11, lowStockThreshold: 6 },
  { id: 'p19', name: 'Salade chèvre chaud', category: 'Salades', priceCents: 790, emoji: '🥗', stock: 9, lowStockThreshold: 6 },
  { id: 'p20', name: 'Salade de fruits', category: 'Salades', priceCents: 550, emoji: '🍓', stock: 15, lowStockThreshold: 6 },
];

/** The last five sales, most recent first, matching the reference rows. */
export const DEMO_SEED_SALES: readonly DemoSale[] = [
  { id: '#1', time: '14:32', items: 3, payment: 'card', amountCents: 4580 },
  { id: '#2', time: '14:15', items: 1, payment: 'cash', amountCents: 2350 },
  { id: '#3', time: '13:58', items: 5, payment: 'card', amountCents: 6720 },
  { id: '#4', time: '13:45', items: 2, payment: 'cash', amountCents: 1290 },
  { id: '#5', time: '13:22', items: 4, payment: 'card', amountCents: 8930 },
];

export const DEMO_REGISTER: DemoRegister = {
  status: 'open',
  openingFloatCents: 15000,
  // Cash + card seed to 1 247.50, the same figure the revenue KPI shows.
  cashCents: 42350,
  cardCents: 82400,
};

export const DEMO_BEST_SELLERS: readonly DemoBestSeller[] = [
  { id: 'p1', name: 'Café Arabica 250g', sold: 42, revenueCents: 33600 },
  { id: 'p13', name: 'Baguette Tradition', sold: 38, revenueCents: 3800 },
  { id: 'p8', name: "Jus d'orange frais", sold: 31, revenueCents: 9300 },
  { id: 'p9', name: 'Croissant Beurre', sold: 27, revenueCents: 4050 },
  { id: 'p20', name: 'Eau minérale 1.5L', sold: 24, revenueCents: 2400 },
];

/**
 * Revenue series per period, mirroring `widgets/mockData.ts` axis labels so the
 * demo needs no new i18n keys. Values are cents. The `month` window carries the
 * screenshot figures (Jan 1050 … Juin 2600) whose max drives the y-ticks.
 */
export const DEMO_REVENUE_SERIES: Readonly<Record<RevenuePeriod, readonly DemoRevenuePoint[]>> = {
  today: [
    { labelKey: 'mock.hour8', valueCents: 12000 },
    { labelKey: 'mock.hour10', valueCents: 24000 },
    { labelKey: 'mock.hour12', valueCents: 31000 },
    { labelKey: 'mock.hour14', valueCents: 42000 },
    { labelKey: 'mock.hour16', valueCents: 38000 },
    { labelKey: 'mock.hour18', valueCents: 29000 },
  ],
  week: [
    { labelKey: 'mock.dayMon', valueCents: 82000 },
    { labelKey: 'mock.dayTue', valueCents: 95000 },
    { labelKey: 'mock.dayWed', valueCents: 90000 },
    { labelKey: 'mock.dayThu', valueCents: 112000 },
    { labelKey: 'mock.dayFri', valueCents: 138000 },
    { labelKey: 'mock.daySat', valueCents: 151000 },
    { labelKey: 'mock.daySun', valueCents: 87000 },
  ],
  month: [
    { labelKey: 'mock.monthJan', valueCents: 105000 },
    { labelKey: 'mock.monthFeb', valueCents: 175000 },
    { labelKey: 'mock.monthMar', valueCents: 125000 },
    { labelKey: 'mock.monthApr', valueCents: 225000 },
    { labelKey: 'mock.monthMay', valueCents: 185000 },
    { labelKey: 'mock.monthJun', valueCents: 260000 },
  ],
  year: [
    { labelKey: 'mock.monthJan', valueCents: 820000 },
    { labelKey: 'mock.monthFeb', valueCents: 910000 },
    { labelKey: 'mock.monthMar', valueCents: 1040000 },
    { labelKey: 'mock.monthApr', valueCents: 1180000 },
    { labelKey: 'mock.monthMay', valueCents: 1270000 },
    { labelKey: 'mock.monthJun', valueCents: 1420000 },
    { labelKey: 'mock.monthJul', valueCents: 1390000 },
    { labelKey: 'mock.monthAug', valueCents: 1210000 },
    { labelKey: 'mock.monthSep', valueCents: 1330000 },
    { labelKey: 'mock.monthOct', valueCents: 1510000 },
    { labelKey: 'mock.monthNov', valueCents: 1620000 },
    { labelKey: 'mock.monthDec', valueCents: 1870000 },
  ],
};

/**
 * Day totals the KPI row is measured against. `revenueCents` is the reference
 * 1 247,50; the five seed sales are the visible rows, not the whole day.
 */
export const DEMO_BASELINE: DemoBaseline = {
  revenueCents: 124750,
  orders: 23,
  clients: 19,
  profitCents: 31280,
  covers: 41,
  tablesOpen: 6,
};
