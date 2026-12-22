/**
 * Mock content for widget previews.
 *
 * Every string here is a VALUE, not UI copy: labels the widget renders as part of
 * the mock payload (a product name, a table name, an order state). They are
 * deliberately not translated, because they stand in for the client's own data,
 * which the builder does not and cannot translate. Text the builder itself owns
 * — headings, empty states, disabled reasons, button labels — lives in the
 * `posBuilder` i18n namespace instead.
 *
 * Kept in one module so the canvas, the dev gallery and the tests all preview the
 * same thing and a change to the sample data cannot make one of them lie.
 */

import type { StatusTone } from './styles';

export interface MockProduct {
  readonly id: string;
  readonly name: string;
  readonly price: string;
  readonly category: string;
  /** Emoji stand-in for a product photo: no network request, no asset pipeline. */
  readonly glyph: string;
  readonly inStock: boolean;
}

export const MOCK_PRODUCTS: readonly MockProduct[] = [
  { id: 'p1', name: 'Café Espresso', price: '2.50', category: 'Boissons', glyph: '☕', inStock: true },
  { id: 'p2', name: 'Café Long', price: '3.00', category: 'Boissons', glyph: '☕', inStock: true },
  { id: 'p3', name: 'Café Latte', price: '3.50', category: 'Boissons', glyph: '☕', inStock: true },
  { id: 'p4', name: 'Cappuccino', price: '3.50', category: 'Boissons', glyph: '☕', inStock: true },
  { id: 'p5', name: 'Thé Vert', price: '2.80', category: 'Boissons', glyph: '🍵', inStock: true },
  { id: 'p6', name: 'Thé Noir', price: '2.80', category: 'Boissons', glyph: '🍵', inStock: false },
  { id: 'p7', name: 'Chocolat Chaud', price: '3.50', category: 'Boissons', glyph: '🍫', inStock: true },
  { id: 'p8', name: "Jus d'Orange", price: '3.00', category: 'Boissons', glyph: '🍊', inStock: true },
  { id: 'p9', name: 'Croissant', price: '1.80', category: 'Pâtisseries', glyph: '🥐', inStock: true },
  { id: 'p10', name: 'Pain au Chocolat', price: '2.00', category: 'Pâtisseries', glyph: '🥐', inStock: true },
  { id: 'p11', name: 'Muffin Myrtille', price: '2.50', category: 'Pâtisseries', glyph: '🧁', inStock: false },
  { id: 'p12', name: 'Tarte aux Pommes', price: '3.00', category: 'Pâtisseries', glyph: '🍰', inStock: true },
];

export interface MockStockRow {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly stock: number;
  readonly threshold: number;
  /** Kept by measure (« kg »: demo/quantity.ts); absent = by the piece. */
  readonly unit?: string;
  /** Unit price in integer cents, matching `MOCK_PRODUCTS` where the same id appears. */
  readonly priceCents: number;
  /**
   * Unit cost in integer cents — `product-cards`' margin badge only (mirrors
   * `pos-template/src/pages/Products.jsx`'s `cost_price`, shown only when it is
   * known). `stock-table` ignores it entirely.
   */
  readonly costCents?: number;
}

/**
 * Sample rows for the stock table's edit-mode render. The status (ok / low / out)
 * is derived from the two numbers, exactly as it is in preview, so the sample can
 * never disagree with the widget's own rule.
 */
export const MOCK_STOCK_ROWS: readonly MockStockRow[] = [
  { id: 'p1', name: 'Café Espresso', category: 'Boissons', stock: 120, threshold: 20, priceCents: 250, costCents: 80 },
  { id: 'p6', name: 'Thé Noir', category: 'Boissons', stock: 3, threshold: 15, priceCents: 280, costCents: 90 },
  { id: 'p10', name: 'Pain au Chocolat', category: 'Pâtisseries', stock: 4, threshold: 12, priceCents: 200, costCents: 60 },
  { id: 'p11', name: 'Muffin Myrtille', category: 'Pâtisseries', stock: 0, threshold: 10, priceCents: 250, costCents: 90 },
  { id: 'p13', name: 'Tartine jambon', category: 'Sandwichs', stock: 22, threshold: 8, priceCents: 450, costCents: 210 },
];

/** i18n keys, resolved by the widgets themselves. */
export const MOCK_CATEGORIES: readonly { key: string; glyph: string }[] = [
  { key: 'mock.all', glyph: '🍽️' },
  { key: 'mock.drinks', glyph: '🥤' },
  { key: 'mock.bakery', glyph: '🥐' },
  { key: 'mock.dishes', glyph: '🍲' },
  { key: 'mock.desserts', glyph: '🍰' },
];

export interface MockCartLine {
  readonly id: string;
  readonly name: string;
  readonly quantity: number;
  readonly price: string;
  readonly glyph: string;
}

export const MOCK_CART: readonly MockCartLine[] = [
  { id: 'p1', name: 'Espresso', quantity: 2, price: '2.40', glyph: '☕' },
  { id: 'p13', name: 'Tartine jambon', quantity: 1, price: '6.50', glyph: '🥪' },
  { id: 'p12', name: 'Tarte aux pommes', quantity: 1, price: '5.40', glyph: '🍰' },
];

export const MOCK_CART_SUBTOTAL = '18.70';
export const MOCK_CART_TAX = '3.74';
export const MOCK_CART_TOTAL = '22.44';

export interface MockOrder {
  readonly id: string;
  readonly table: string;
  readonly minutes: number;
  readonly total: string;
  /** i18n key under `posBuilder.mock.orderState`. */
  readonly stateKey: string;
  /** What the kitchen prepares, as written on the ticket. */
  readonly lines: readonly string[];
}

export const MOCK_ORDERS: readonly MockOrder[] = [
  { id: '#1042', table: 'T4', minutes: 2, total: '32.10', stateKey: 'mock.stateNew', lines: ['2× Sandwich thon', '1× Chapati poulet'] },
  { id: '#1043', table: 'T7', minutes: 6, total: '18.90', stateKey: 'mock.statePreparing', lines: ['1× Salade César', '2× Citronnade'] },
  { id: '#1044', table: 'T2', minutes: 11, total: '54.20', stateKey: 'mock.stateReady', lines: ['3× Burger Signature', '1× Tiramisu', '4× Eau minérale'] },
  { id: '#1045', table: 'T9', minutes: 14, total: '9.50', stateKey: 'mock.stateReady', lines: ['1× Tartine jambon'] },
  { id: '#1046', table: 'T1', minutes: 19, total: '76.00', stateKey: 'mock.stateLate', lines: ['4× Pizza margherita', '2× Jus d’orange'] },
];

export interface MockTable {
  readonly id: string;
  readonly zone: string;
  readonly seats: number;
  readonly shape: 'circle' | 'square' | 'rectangle';
  readonly x: number;
  readonly y: number;
  readonly status: 'free' | 'busy' | 'bill' | 'reserved';
  readonly totalCents?: number;
  readonly time?: string;
}

export const MOCK_ZONES: ReadonlyArray<{ readonly id: string; readonly name: string }> = [
  { id: 'salle', name: 'Salle' },
  { id: 'terrasse', name: 'Terrasse' },
  { id: 'comptoir', name: 'Comptoir' },
];

/** A small restaurant: a room, a terrace and the counter. */
export const MOCK_TABLES: readonly MockTable[] = [
  { id: 'T1', zone: 'Salle', seats: 2, shape: 'circle', x: 0, y: 4, status: 'free' },
  { id: 'T2', zone: 'Salle', seats: 2, shape: 'circle', x: 150, y: 4, status: 'busy', totalCents: 850 },
  { id: 'T3', zone: 'Salle', seats: 4, shape: 'square', x: 300, y: 4, status: 'free' },
  { id: 'T4', zone: 'Salle', seats: 4, shape: 'square', x: 460, y: 4, status: 'busy', totalCents: 1670 },
  { id: 'T5', zone: 'Salle', seats: 4, shape: 'square', x: 0, y: 160, status: 'bill', totalCents: 3240 },
  { id: 'T6', zone: 'Salle', seats: 8, shape: 'rectangle', x: 160, y: 162, status: 'reserved', time: '19:30' },
  { id: 'T7', zone: 'Salle', seats: 4, shape: 'square', x: 400, y: 160, status: 'busy', totalCents: 1120 },
  { id: 'T8', zone: 'Salle', seats: 2, shape: 'circle', x: 560, y: 160, status: 'free' },
  { id: 'T9', zone: 'Terrasse', seats: 2, shape: 'circle', x: 0, y: 0, status: 'free' },
  { id: 'T10', zone: 'Terrasse', seats: 4, shape: 'square', x: 160, y: 0, status: 'busy', totalCents: 640 },
  { id: 'T11', zone: 'Terrasse', seats: 2, shape: 'circle', x: 320, y: 0, status: 'free' },
  { id: 'T12', zone: 'Terrasse', seats: 4, shape: 'square', x: 0, y: 150, status: 'free' },
  { id: 'T13', zone: 'Terrasse', seats: 2, shape: 'circle', x: 160, y: 150, status: 'reserved', time: '20:00' },
  { id: 'T14', zone: 'Terrasse', seats: 4, shape: 'square', x: 320, y: 150, status: 'bill', totalCents: 1480 },
  { id: 'C1', zone: 'Comptoir', seats: 1, shape: 'circle', x: 0, y: 0, status: 'free' },
  { id: 'C2', zone: 'Comptoir', seats: 1, shape: 'circle', x: 140, y: 0, status: 'busy', totalCents: 280 },
  { id: 'C3', zone: 'Comptoir', seats: 1, shape: 'circle', x: 280, y: 0, status: 'free' },
  { id: 'C4', zone: 'Comptoir', seats: 1, shape: 'circle', x: 420, y: 0, status: 'free' },
];

/** What table T4 ordered; adds up to its amount above. */
export const MOCK_TABLE_ORDER: ReadonlyArray<{ readonly quantity: number; readonly name: string; readonly cents: number }> = [
  { quantity: 2, name: 'Cappuccino', cents: 640 },
  { quantity: 1, name: 'Tartine jambon', cents: 650 },
  { quantity: 1, name: 'Pain au chocolat', cents: 200 },
  { quantity: 1, name: 'Eau minérale 50 cl', cents: 180 },
];

export interface MockKpi {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string;
  readonly delta: string;
  readonly trend: 'up' | 'down' | 'flat';
}

export const MOCK_KPIS: readonly MockKpi[] = [
  { id: 'sales', labelKey: 'mock.kpiSales', value: '1 284,50', delta: '+12%', trend: 'up' },
  { id: 'orders', labelKey: 'mock.kpiOrders', value: '86', delta: '+4', trend: 'up' },
  { id: 'avgBasket', labelKey: 'mock.kpiBasket', value: '14,94', delta: '-2%', trend: 'down' },
  { id: 'stock', labelKey: 'mock.kpiStock', value: '12', delta: '0', trend: 'flat' },
];

export interface MockCustomer {
  readonly id: string;
  readonly name: string;
  readonly loyalty: string;
  readonly visits: number;
  readonly glyph: string;
}

export const MOCK_CUSTOMERS: readonly MockCustomer[] = [
  { id: 'c1', name: 'Amine B.', loyalty: 'Gold', visits: 42, glyph: '👤' },
  { id: 'c2', name: 'Claire D.', loyalty: 'Silver', visits: 17, glyph: '👤' },
  { id: 'c3', name: 'Yanis M.', loyalty: 'Bronze', visits: 4, glyph: '👤' },
  { id: 'c4', name: 'Sofia R.', loyalty: 'Gold', visits: 61, glyph: '👤' },
];

export const MOCK_QUICK_ACTIONS: readonly { id: string; glyph: string; labelKey: string }[] = [
  { id: 'new-sale', glyph: '➕', labelKey: 'mock.actionNewSale' },
  { id: 'open-till', glyph: '💰', labelKey: 'mock.actionOpenTill' },
  { id: 'discount', glyph: '🏷️', labelKey: 'mock.actionDiscount' },
  { id: 'park', glyph: '⏸️', labelKey: 'mock.actionPark' },
  { id: 'recall', glyph: '↩️', labelKey: 'mock.actionRecall' },
  { id: 'report', glyph: '📊', labelKey: 'mock.actionReport' },
];

export interface MockNavItem {
  readonly id: string;
  readonly labelKey: string;
  readonly glyph: string;
}

export const MOCK_NAV_ITEMS: readonly MockNavItem[] = [
  { id: 'dashboard', labelKey: 'mock.navDashboard', glyph: '🏠' },
  { id: 'sales', labelKey: 'mock.navSales', glyph: '🧾' },
  { id: 'products', labelKey: 'mock.navProducts', glyph: '📦' },
  { id: 'inventory', labelKey: 'mock.navInventory', glyph: '📊' },
  { id: 'customers', labelKey: 'mock.navCustomers', glyph: '👥' },
  { id: 'kitchen', labelKey: 'mock.navKitchen', glyph: '🍳' },
];

export const MOCK_BUSINESS_NAME = 'Chez Amine';
export const MOCK_APP_TITLE = 'CarthaPOS';

export const MOCK_PAYMENT_METHODS: readonly { id: string; glyph: string; labelKey: string }[] = [
  { id: 'cash', glyph: '💶', labelKey: 'mock.payCash' },
  { id: 'card', glyph: '💳', labelKey: 'mock.payCard' },
  { id: 'mobile', glyph: '📱', labelKey: 'mock.payMobile' },
  { id: 'voucher', glyph: '🎟️', labelKey: 'mock.payVoucher' },
];

/**
 * Tone of a key-value row's figure. The widget maps each tone onto a semantic
 * `--pb-*` variable, so the colour comes from the theme, not from a literal.
 *
 * These are here rather than in `WidgetPropControl` because a prop control can
 * only hold scalars and short-string lists, so a tinted row's figure is part of
 * the mock DATA, not an operator-editable prop.
 */
export type MockValueTone = 'neutral' | 'good' | 'warn' | 'bad';

export interface MockKeyValueRow {
  readonly label: string;
  readonly value: string;
  readonly tone?: MockValueTone;
  /** Lucide icon name from the widget icon allowlist; unknown names are skipped. */
  readonly icon?: string;
}

export interface MockKeyValueCard {
  readonly title: string;
  readonly rows: readonly MockKeyValueRow[];
}

/** The key-value card's three sample payloads, one per `variant` preset. */
export const MOCK_KEY_VALUE_CARDS: Readonly<
  Record<'status-icon' | 'key-value' | 'status', MockKeyValueCard>
> = {
  'status-icon': {
    title: 'Santé du business',
    rows: [
      { label: 'Revenus du jour', value: '1247.50', tone: 'good', icon: 'trending-up' },
      { label: 'Stock faible', value: '8 article(s)', tone: 'warn', icon: 'alert-triangle' },
      { label: 'Produits en rupture', value: '3 article(s)', tone: 'bad', icon: 'trending-down' },
      { label: 'Ticket moyen', value: '54.24', tone: 'good', icon: 'trending-up' },
    ],
  },
  'key-value': {
    title: 'Inventaire',
    rows: [
      { label: 'Total produits', value: '156' },
      { label: 'Valeur stock', value: '18420.00' },
      { label: 'Stock faible', value: '8', tone: 'warn' },
      { label: 'Rupture', value: '3', tone: 'bad' },
    ],
  },
  status: {
    title: 'Caisse',
    rows: [
      { label: 'Départ', value: '150.00' },
      { label: 'Ventes du jour', value: '1247.50' },
      { label: 'Nombre de ventes', value: '23' },
    ],
  },
};

export interface MockRankedItem {
  readonly id: string;
  readonly name: string;
  /** Secondary line, e.g. "42 vendu(s)". */
  readonly sub: string;
  /** Unformatted amount; the widget prefixes/suffixes the brand currency. */
  readonly value: string;
}

/** Best-seller rows for the ranked list, highest first. */
export const MOCK_RANKED_ITEMS: readonly MockRankedItem[] = [
  { id: 'r1', name: 'Café Arabica 250g', sub: '42 vendu(s)', value: '336.00' },
  { id: 'r2', name: 'Baguette Tradition', sub: '38 vendu(s)', value: '38.00' },
  { id: 'r3', name: "Jus d'orange frais", sub: '31 vendu(s)', value: '93.00' },
  { id: 'r4', name: 'Croissant Beurre', sub: '27 vendu(s)', value: '40.50' },
  { id: 'r5', name: 'Eau minérale 1.5L', sub: '24 vendu(s)', value: '24.00' },
];

/** The four time windows the revenue panel can chart. */
export type RevenuePeriod = 'today' | 'week' | 'month' | 'year';

export interface MockRevenuePoint {
  /** An i18n key (`mock.*`): axis labels are locale data, so they are translated. */
  readonly labelKey: string;
  readonly value: number;
}

/**
 * Revenue series, one per period, in the period's natural unit.
 *
 * The `month` window carries the screenshot figures (Jan 1050 … Juin 2600), which
 * is what makes the y-ticks land on `0 / 1300 / 2600`. `today` steps two hours at a
 * time, `week` is the seven weekdays and `year` is the twelve months, so each tab
 * has a series whose bar count matches its own axis rather than a copied one.
 */
export const MOCK_REVENUE_SERIES: Readonly<Record<RevenuePeriod, readonly MockRevenuePoint[]>> = {
  today: [
    { labelKey: 'mock.hour8', value: 120 },
    { labelKey: 'mock.hour10', value: 240 },
    { labelKey: 'mock.hour12', value: 310 },
    { labelKey: 'mock.hour14', value: 420 },
    { labelKey: 'mock.hour16', value: 380 },
    { labelKey: 'mock.hour18', value: 290 },
  ],
  week: [
    { labelKey: 'mock.dayMon', value: 820 },
    { labelKey: 'mock.dayTue', value: 950 },
    { labelKey: 'mock.dayWed', value: 780 },
    { labelKey: 'mock.dayThu', value: 1120 },
    { labelKey: 'mock.dayFri', value: 1380 },
    { labelKey: 'mock.daySat', value: 1540 },
    { labelKey: 'mock.daySun', value: 640 },
  ],
  month: [
    { labelKey: 'mock.monthJan', value: 1050 },
    { labelKey: 'mock.monthFeb', value: 1750 },
    { labelKey: 'mock.monthMar', value: 1250 },
    { labelKey: 'mock.monthApr', value: 2250 },
    { labelKey: 'mock.monthMay', value: 1850 },
    { labelKey: 'mock.monthJun', value: 2600 },
  ],
  year: [
    { labelKey: 'mock.monthJan', value: 8200 },
    { labelKey: 'mock.monthFeb', value: 9100 },
    { labelKey: 'mock.monthMar', value: 10400 },
    { labelKey: 'mock.monthApr', value: 11800 },
    { labelKey: 'mock.monthMay', value: 12700 },
    { labelKey: 'mock.monthJun', value: 14200 },
    { labelKey: 'mock.monthJul', value: 13900 },
    { labelKey: 'mock.monthAug', value: 12100 },
    { labelKey: 'mock.monthSep', value: 13300 },
    { labelKey: 'mock.monthOct', value: 15100 },
    { labelKey: 'mock.monthNov', value: 16200 },
    { labelKey: 'mock.monthDec', value: 18700 },
  ],
};

/** How a recent sale was paid; the widget maps each onto a token-tinted pill. */
export type MockPaymentMethod = 'card' | 'cash' | 'other';

export interface MockTransaction {
  readonly id: string;
  readonly time: string;
  readonly items: number;
  readonly payment: MockPaymentMethod;
  /** Unformatted amount; the widget prefixes/suffixes the brand currency. */
  readonly amount: string;
}

/** The last five sales, most recent first. */
export const MOCK_RECENT_TRANSACTIONS: readonly MockTransaction[] = [
  { id: '#1', time: '14:32', items: 3, payment: 'card', amount: '45.80' },
  { id: '#2', time: '14:15', items: 1, payment: 'cash', amount: '23.50' },
  { id: '#3', time: '13:58', items: 5, payment: 'card', amount: '67.20' },
  { id: '#4', time: '13:45', items: 2, payment: 'cash', amount: '12.90' },
  { id: '#5', time: '13:22', items: 4, payment: 'card', amount: '89.30' },
];

/**
 * Generic row/column shape for the seven module-gated "record list" pages that
 * have no bespoke widget: Appointments, Services, Suppliers, User management,
 * and the table-shaped tab of Payment Advanced, Gift Cards and Menu. One
 * `entity-table` widget renders all seven; which one is a prop (`dataset`), the
 * same way `key-value-card`'s `variant` picks one of three payloads rather than
 * needing three widgets.
 */
/** A pill cell: its own text plus the tone that colours it. */
export interface EntityTableBadge {
  readonly text: string;
  readonly tone: StatusTone;
}

export interface EntityTableColumn {
  readonly key: string;
  /** i18n key under `widgets.entityTable.column*`. */
  readonly labelKey: string;
  readonly align?: 'right';
  /** `currency` cells hold integer cents; `badge` cells hold an {@link EntityTableBadge}. Default: plain text. */
  readonly type?: 'currency' | 'badge';
}

export type EntityTableCell = string | number | EntityTableBadge;

export interface EntityTableRow {
  readonly id: string;
  readonly cells: Readonly<Record<string, EntityTableCell>>;
}

export interface EntityTableDataset {
  readonly columns: readonly EntityTableColumn[];
  readonly rows: readonly EntityTableRow[];
}

export const ENTITY_TABLE_DATASET_KEYS = [
  'appointments',
  'services',
  'suppliers',
  'users',
  'paymentTransactions',
  'giftCardTransactions',
  'menuItems',
  'topProducts',
  'customers',
  'loyalty',
  'barcodes',
  'promotions',
  'recipes',
] as const;

export type EntityTableDatasetKey = (typeof ENTITY_TABLE_DATASET_KEYS)[number];

/** What a section of the till shows above its list. */
export interface SectionScreen {
  readonly title: string;
  readonly subtitle: string;
  readonly action?: string;
  readonly search?: string;
  readonly stats: readonly { readonly label: string; readonly value: string }[];
}

/** Titles, actions and counters as the till's own pages write them (`pos-template/src/pages`). */
export const MOCK_SECTION_SCREENS: Readonly<Partial<Record<EntityTableDatasetKey, SectionScreen>>> = {
  customers: {
    title: 'Clients', subtitle: '6 clients enregistrés', action: 'Nouveau client', search: 'Nom, téléphone, email, adresse…',
    stats: [{ label: 'Actifs', value: '5' }, { label: 'VIP (500 points et plus)', value: '2' }, { label: 'Points en circulation', value: '2 340' }, { label: 'Visites par client', value: '20.5' }],
  },
  loyalty: {
    title: 'Programme de fidélité', subtitle: 'Les points de vos clients et les récompenses à offrir', search: 'Rechercher un client…',
    stats: [{ label: 'Clients fidèles', value: '5' }, { label: 'Points en circulation', value: '2 340' }, { label: 'Points par client', value: '468' }, { label: 'Clients VIP', value: '2' }],
  },
  promotions: {
    title: 'Promotions', subtitle: 'La caisse les applique toute seule', action: 'Nouvelle promotion',
    stats: [{ label: 'En cours', value: '3' }, { label: 'Programmées', value: '1' }, { label: 'Tickets avec promotion', value: '86' }, { label: 'Remises données', value: '312.40' }],
  },
  recipes: {
    title: 'Production et recettes', subtitle: 'Ce que coûte chaque produit, et ce qui sort du stock', action: 'Nouvelle recette', search: 'Rechercher une recette…',
    stats: [{ label: 'Recettes', value: '5' }, { label: 'Marge moyenne', value: '68 %' }, { label: 'À surveiller', value: '1' }],
  },
  barcodes: {
    title: 'Codes-barres', subtitle: 'Scannez un produit, ou donnez-lui un code', action: 'Générer un code', search: 'Scannez ou tapez un code-barres…',
    stats: [{ label: 'Produits', value: '20' }, { label: 'Avec code-barres', value: '18' }, { label: 'Sans code-barres', value: '2' }, { label: 'Couverture', value: '90 %' }],
  },
  appointments: {
    title: 'Rendez-vous', subtitle: "Aujourd'hui", action: 'Nouveau rendez-vous',
    stats: [{ label: 'Programmés', value: '2' }, { label: 'Confirmés', value: '1' }, { label: 'Terminés', value: '1' }, { label: 'Annulés', value: '1' }],
  },
  services: {
    title: 'Services', subtitle: 'Vos prestations, leur durée et leur prix', action: 'Nouveau service', search: 'Rechercher un service…',
    stats: [{ label: 'Services', value: '5' }, { label: 'Actifs', value: '4' }, { label: 'Catégories', value: '3' }],
  },
  suppliers: {
    title: 'Fournisseurs', subtitle: 'Vos partenaires et leurs coordonnées', action: 'Nouveau fournisseur', search: 'Rechercher un fournisseur…',
    stats: [{ label: 'Fournisseurs', value: '4' }, { label: 'Actifs', value: '3' }, { label: 'Inactifs', value: '1' }],
  },
  users: {
    title: 'Utilisateurs', subtitle: "Les comptes de l'équipe et leurs droits", action: 'Nouvel utilisateur', search: 'Nom, identifiant, email…',
    stats: [{ label: 'Comptes', value: '5' }, { label: 'Actifs', value: '4' }, { label: 'Administrateurs', value: '1' }, { label: 'Serveurs', value: '2' }],
  },
};

/** One sample dataset per page, columns matching the real POS page's own table. */
export const MOCK_ENTITY_TABLES: Readonly<Record<EntityTableDatasetKey, EntityTableDataset>> = {
  customers: {
    columns: [
      { key: 'client', labelKey: 'columnClient' },
      { key: 'phone', labelKey: 'columnPhone' },
      { key: 'level', labelKey: 'columnLevel', type: 'badge' },
      { key: 'visits', labelKey: 'columnVisits', align: 'right' },
      { key: 'spent', labelKey: 'columnSpent', align: 'right', type: 'currency' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 'c1', cells: { client: 'Amine Belhadj', phone: '+216 22 418 530', level: { text: 'Or', tone: 'warn' }, visits: 48, spent: 64250, status: { text: 'Actif', tone: 'ok' } } },
      { id: 'c2', cells: { client: 'Claire Dubois', phone: '+216 55 102 774', level: { text: 'Argent', tone: 'neutral' }, visits: 27, spent: 31890, status: { text: 'Actif', tone: 'ok' } } },
      { id: 'c3', cells: { client: 'Yanis Meziane', phone: '+216 98 640 211', level: { text: 'Bronze', tone: 'neutral' }, visits: 9, spent: 8760, status: { text: 'Actif', tone: 'ok' } } },
      { id: 'c4', cells: { client: 'Sofia Riahi', phone: '+216 27 355 908', level: { text: 'Or', tone: 'warn' }, visits: 31, spent: 45400, status: { text: 'Actif', tone: 'ok' } } },
      { id: 'c5', cells: { client: 'Karim Trabelsi', phone: '+216 50 771 346', level: { text: 'Bronze', tone: 'neutral' }, visits: 6, spent: 5210, status: { text: 'Actif', tone: 'ok' } } },
      { id: 'c6', cells: { client: 'Ines Mejri', phone: '+216 21 880 463', level: { text: 'Bronze', tone: 'neutral' }, visits: 2, spent: 1840, status: { text: 'Inactif', tone: 'neutral' } } },
    ],
  },
  loyalty: {
    columns: [
      { key: 'client', labelKey: 'columnClient' },
      { key: 'level', labelKey: 'columnLevel', type: 'badge' },
      { key: 'points', labelKey: 'columnPoints', align: 'right' },
      { key: 'spent', labelKey: 'columnSpent', align: 'right', type: 'currency' },
      { key: 'visits', labelKey: 'columnVisits', align: 'right' },
    ],
    rows: [
      { id: 'l1', cells: { client: 'Amine Belhadj', level: { text: 'Or', tone: 'warn' }, points: '980', spent: 64250, visits: 48 } },
      { id: 'l2', cells: { client: 'Sofia Riahi', level: { text: 'Or', tone: 'warn' }, points: '720', spent: 45400, visits: 31 } },
      { id: 'l3', cells: { client: 'Claire Dubois', level: { text: 'Argent', tone: 'neutral' }, points: '410', spent: 31890, visits: 27 } },
      { id: 'l4', cells: { client: 'Yanis Meziane', level: { text: 'Bronze', tone: 'neutral' }, points: '150', spent: 8760, visits: 9 } },
      { id: 'l5', cells: { client: 'Karim Trabelsi', level: { text: 'Bronze', tone: 'neutral' }, points: '80', spent: 5210, visits: 6 } },
    ],
  },
  promotions: {
    columns: [
      { key: 'name', labelKey: 'columnPromotion' },
      { key: 'offer', labelKey: 'columnOffer' },
      { key: 'on', labelKey: 'columnAppliesTo' },
      { key: 'when', labelKey: 'columnWhen' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 'o1', cells: { name: 'Heure creuse', offer: '20 % de remise', on: 'Boissons', when: 'Lun à ven, 15:00 à 17:00', status: { text: 'En cours', tone: 'ok' } } },
      { id: 'o2', cells: { name: '3 pour le prix de 2', offer: 'Le moins cher offert', on: 'Pâtisseries', when: 'Tous les jours', status: { text: 'En cours', tone: 'ok' } } },
      { id: 'o3', cells: { name: 'Bienvenue', offer: 'Code BIENVENUE : 5.00', on: 'Tout le ticket', when: "Jusqu'au 31/12", status: { text: 'En cours', tone: 'ok' } } },
      { id: 'o4', cells: { name: 'Soldes', offer: '30 % de remise', on: 'Tout le magasin', when: 'Dès le 15/01', status: { text: 'Programmée', tone: 'neutral' } } },
    ],
  },
  recipes: {
    columns: [
      { key: 'product', labelKey: 'columnProduct' },
      { key: 'ingredients', labelKey: 'columnIngredients', align: 'right' },
      { key: 'cost', labelKey: 'columnCost', align: 'right', type: 'currency' },
      { key: 'price', labelKey: 'columnPrice', align: 'right', type: 'currency' },
      { key: 'margin', labelKey: 'columnMargin', type: 'badge' },
    ],
    rows: [
      { id: 'r1', cells: { product: 'Pizza Margherita', ingredients: 5, cost: 380, price: 1200, margin: { text: '68 %', tone: 'ok' } } },
      { id: 'r2', cells: { product: 'Croissant', ingredients: 6, cost: 45, price: 150, margin: { text: '70 %', tone: 'ok' } } },
      { id: 'r3', cells: { product: 'Tarte aux fraises', ingredients: 7, cost: 1150, price: 2400, margin: { text: '52 %', tone: 'warn' } } },
      { id: 'r4', cells: { product: 'Café crème', ingredients: 3, cost: 60, price: 280, margin: { text: '79 %', tone: 'ok' } } },
      { id: 'r5', cells: { product: 'Sandwich thon', ingredients: 6, cost: 190, price: 600, margin: { text: '68 %', tone: 'ok' } } },
    ],
  },
  barcodes: {
    columns: [
      { key: 'product', labelKey: 'columnProduct' },
      { key: 'code', labelKey: 'columnBarcode' },
      { key: 'category', labelKey: 'columnCategory' },
      { key: 'price', labelKey: 'columnPrice', align: 'right', type: 'currency' },
      { key: 'stock', labelKey: 'columnStock', type: 'badge' },
    ],
    rows: [
      { id: 'b1', cells: { product: 'Café Espresso', code: '6191000000014', category: 'Boissons', price: 250, stock: { text: '120', tone: 'ok' } } },
      { id: 'b2', cells: { product: 'Thé Noir', code: '6191000000021', category: 'Boissons', price: 280, stock: { text: '3', tone: 'warn' } } },
      { id: 'b3', cells: { product: 'Pain au Chocolat', code: '6191000000038', category: 'Pâtisseries', price: 200, stock: { text: '4', tone: 'warn' } } },
      { id: 'b4', cells: { product: 'Muffin Myrtille', code: '6191000000045', category: 'Pâtisseries', price: 250, stock: { text: '0', tone: 'danger' } } },
      { id: 'b5', cells: { product: 'Tartine jambon', code: '6191000000052', category: 'Sandwichs', price: 450, stock: { text: '22', tone: 'ok' } } },
    ],
  },
  appointments: {
    columns: [
      { key: 'time', labelKey: 'columnTime' },
      { key: 'client', labelKey: 'columnClient' },
      { key: 'service', labelKey: 'columnService' },
      { key: 'duration', labelKey: 'columnDuration', align: 'right' },
      { key: 'price', labelKey: 'columnPrice', align: 'right', type: 'currency' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 'a1', cells: { time: '09:00', client: 'Amine B.', service: 'Coupe homme', duration: '30 min', price: 2500, status: { text: 'Confirmé', tone: 'ok' } } },
      { id: 'a2', cells: { time: '10:30', client: 'Claire D.', service: 'Coloration', duration: '90 min', price: 6500, status: { text: 'Programmé', tone: 'info' } } },
      { id: 'a3', cells: { time: '11:15', client: 'Yanis M.', service: 'Coupe + barbe', duration: '45 min', price: 3500, status: { text: 'En cours', tone: 'warn' } } },
      { id: 'a4', cells: { time: '14:00', client: 'Sofia R.', service: 'Soin visage', duration: '60 min', price: 4500, status: { text: 'Terminé', tone: 'ok' } } },
      { id: 'a5', cells: { time: '15:30', client: 'Karim T.', service: 'Manucure', duration: '30 min', price: 2000, status: { text: 'Annulé', tone: 'danger' } } },
    ],
  },
  services: {
    columns: [
      { key: 'service', labelKey: 'columnService' },
      { key: 'category', labelKey: 'columnCategory' },
      { key: 'duration', labelKey: 'columnDuration', align: 'right' },
      { key: 'price', labelKey: 'columnPrice', align: 'right', type: 'currency' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 's1', cells: { service: 'Coupe homme', category: 'Coiffure', duration: '30 min', price: 2500, status: { text: 'Actif', tone: 'ok' } } },
      { id: 's2', cells: { service: 'Coloration', category: 'Coiffure', duration: '90 min', price: 6500, status: { text: 'Actif', tone: 'ok' } } },
      { id: 's3', cells: { service: 'Soin visage', category: 'Esthétique', duration: '60 min', price: 4500, status: { text: 'Actif', tone: 'ok' } } },
      { id: 's4', cells: { service: 'Manucure', category: 'Esthétique', duration: '30 min', price: 2000, status: { text: 'Inactif', tone: 'neutral' } } },
      { id: 's5', cells: { service: 'Massage dos', category: 'Bien-être', duration: '45 min', price: 4000, status: { text: 'Actif', tone: 'ok' } } },
    ],
  },
  suppliers: {
    columns: [
      { key: 'supplier', labelKey: 'columnSupplier' },
      { key: 'contact', labelKey: 'columnContact' },
      { key: 'email', labelKey: 'columnEmail' },
      { key: 'phone', labelKey: 'columnPhone' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 'sup1', cells: { supplier: 'Agro Distrib', contact: 'Mondher K.', email: 'contact@agrodistrib.tn', phone: '+216 71 234 567', status: { text: 'Actif', tone: 'ok' } } },
      { id: 'sup2', cells: { supplier: 'Tunisie Boissons', contact: 'Nadia F.', email: 'commandes@tnboissons.tn', phone: '+216 71 987 654', status: { text: 'Actif', tone: 'ok' } } },
      { id: 'sup3', cells: { supplier: 'Fromagerie du Nord', contact: 'Hichem B.', email: 'hichem@fromagerie.tn', phone: '+216 98 112 233', status: { text: 'Inactif', tone: 'neutral' } } },
      { id: 'sup4', cells: { supplier: 'Papeterie Centrale', contact: 'Leila S.', email: 'leila@papeterie.tn', phone: '+216 71 556 789', status: { text: 'Actif', tone: 'ok' } } },
    ],
  },
  users: {
    columns: [
      { key: 'username', labelKey: 'columnUsername' },
      { key: 'fullName', labelKey: 'columnFullName' },
      { key: 'role', labelKey: 'columnRole' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
      { key: 'lastLogin', labelKey: 'columnLastLogin' },
    ],
    rows: [
      { id: 'u1', cells: { username: 'amine.admin', fullName: 'Amine Belhadj', role: 'Administrateur', lastLogin: "Aujourd'hui 08:12", status: { text: 'Actif', tone: 'ok' } } },
      { id: 'u2', cells: { username: 'claire.caisse', fullName: 'Claire Dubois', role: 'Caissière', lastLogin: "Aujourd'hui 07:55", status: { text: 'Actif', tone: 'ok' } } },
      { id: 'u3', cells: { username: 'yanis.serveur', fullName: 'Yanis Meziane', role: 'Serveur', lastLogin: 'Hier 19:40', status: { text: 'Actif', tone: 'ok' } } },
      { id: 'u4', cells: { username: 'sofia.gerante', fullName: 'Sofia Riahi', role: 'Gérante', lastLogin: 'Hier 09:05', status: { text: 'Actif', tone: 'ok' } } },
      { id: 'u5', cells: { username: 'karim.ext', fullName: 'Karim Trabelsi', role: 'Serveur', lastLogin: 'Il y a 12 jours', status: { text: 'Inactif', tone: 'neutral' } } },
    ],
  },
  paymentTransactions: {
    columns: [
      { key: 'reference', labelKey: 'columnReference' },
      { key: 'client', labelKey: 'columnClient' },
      { key: 'amount', labelKey: 'columnAmount', align: 'right', type: 'currency' },
      { key: 'method', labelKey: 'columnMethod' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 't1', cells: { reference: '#PA-2041', client: 'Amine B.', amount: 8900, method: 'Carte', status: { text: 'Terminé', tone: 'ok' } } },
      { id: 't2', cells: { reference: '#PA-2042', client: 'Claire D.', amount: 4500, method: 'Mobile', status: { text: 'En attente', tone: 'warn' } } },
      { id: 't3', cells: { reference: '#PA-2043', client: 'Yanis M.', amount: 12000, method: 'Carte', status: { text: 'Échoué', tone: 'danger' } } },
      { id: 't4', cells: { reference: '#PA-2044', client: 'Sofia R.', amount: 3200, method: 'Espèces', status: { text: 'Terminé', tone: 'ok' } } },
    ],
  },
  giftCardTransactions: {
    columns: [
      { key: 'date', labelKey: 'columnDate' },
      { key: 'cardCode', labelKey: 'columnCardCode' },
      { key: 'type', labelKey: 'columnType', type: 'badge' },
      { key: 'amount', labelKey: 'columnAmount', align: 'right', type: 'currency' },
      { key: 'description', labelKey: 'columnDescription' },
    ],
    rows: [
      { id: 'g1', cells: { date: '12/10', cardCode: 'GC-1042', type: { text: 'Achat', tone: 'info' }, amount: 5000, description: 'Carte cadeau achetée en caisse' } },
      { id: 'g2', cells: { date: '14/10', cardCode: 'GC-1042', type: { text: 'Utilisation', tone: 'ok' }, amount: -1200, description: "Déjeuner à l'emporter" } },
      { id: 'g3', cells: { date: '15/10', cardCode: 'GC-0987', type: { text: 'Achat', tone: 'info' }, amount: 10000, description: 'Carte cadeau anniversaire' } },
      { id: 'g4', cells: { date: '18/10', cardCode: 'GC-0987', type: { text: 'Remboursement', tone: 'danger' }, amount: 2000, description: 'Article retourné' } },
    ],
  },
  menuItems: {
    columns: [
      { key: 'item', labelKey: 'columnItem' },
      { key: 'category', labelKey: 'columnCategory' },
      { key: 'price', labelKey: 'columnPrice', align: 'right', type: 'currency' },
      { key: 'status', labelKey: 'columnStatus', type: 'badge' },
    ],
    rows: [
      { id: 'm1', cells: { item: 'Burger Signature', category: 'Plats', price: 1800, status: { text: 'Disponible', tone: 'ok' } } },
      { id: 'm2', cells: { item: 'Salade César', category: 'Entrées', price: 1200, status: { text: 'Disponible', tone: 'ok' } } },
      { id: 'm3', cells: { item: 'Tiramisu', category: 'Desserts', price: 900, status: { text: 'Indisponible', tone: 'danger' } } },
      { id: 'm4', cells: { item: 'Jus de saison', category: 'Boissons', price: 700, status: { text: 'Disponible', tone: 'ok' } } },
    ],
  },
  topProducts: {
    columns: [
      { key: 'product', labelKey: 'columnProduct' },
      { key: 'category', labelKey: 'columnCategory' },
      { key: 'sales', labelKey: 'columnSales', align: 'right' },
      { key: 'revenue', labelKey: 'columnRevenue', align: 'right', type: 'currency' },
    ],
    rows: [
      { id: 't1', cells: { product: 'Café Espresso', category: 'Boissons', sales: 84, revenue: 21000 } },
      { id: 't2', cells: { product: 'Croissant', category: 'Pâtisseries', sales: 61, revenue: 10980 } },
      { id: 't3', cells: { product: 'Sandwich Jambon', category: 'Sandwichs', sales: 47, revenue: 21150 } },
      { id: 't4', cells: { product: 'Jus d\'Orange', category: 'Boissons', sales: 39, revenue: 11700 } },
      { id: 't5', cells: { product: 'Muffin Chocolat', category: 'Pâtisseries', sales: 33, revenue: 9240 } },
    ],
  },
};

/**
 * `pie-chart`'s two datasets — mirrors `pos-template/src/pages/Reports.jsx`'s
 * Dashboard tab: a "Catégories" donut (sales count per product family) and a
 * "Modes de Paiement" donut (transaction count per payment method). Colours
 * are the real page's own `CATEGORY_COLORS` palette, cycled by slice index,
 * so a rebrand never desyncs the legend swatch from the slice it labels.
 */
export interface PieSlice {
  readonly label: string;
  readonly value: number;
}

export const PIE_CHART_DATASET_KEYS = ['categories', 'paymentMethods'] as const;
export type PieChartDatasetKey = (typeof PIE_CHART_DATASET_KEYS)[number];

export const PIE_CHART_COLORS: readonly string[] = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
];

export const MOCK_PIE_CHARTS: Readonly<Record<PieChartDatasetKey, readonly PieSlice[]>> = {
  categories: [
    { label: 'Boissons', value: 42 },
    { label: 'Pâtisseries', value: 27 },
    { label: 'Sandwichs', value: 18 },
    { label: 'Desserts', value: 9 },
    { label: 'Salades', value: 4 },
  ],
  paymentMethods: [
    { label: 'Carte', value: 58 },
    { label: 'Espèces', value: 31 },
    { label: 'Mobile', value: 8 },
    { label: 'Crédit', value: 3 },
  ],
};

/**
 * `menu-cards`' one dataset — the Paramètres landing screen's module grid
 * (`pos-template/src/pages/Settings.jsx`'s `MODULES`, the cards shown before
 * an operator opens any one section). `tint` is a literal swatch straight
 * from that page's own `bg-<color>-500` classes, not `KpiTile`'s semantic
 * `KpiTint` — these colour a settings CATEGORY, not a number's direction.
 */
export type MenuCardTint = 'blue' | 'amber' | 'purple' | 'pink';

export const MENU_CARD_TINTS: Readonly<Record<MenuCardTint, string>> = {
  blue: '#3b82f6',
  amber: '#f59e0b',
  purple: '#a855f7',
  pink: '#ec4899',
};

export interface MenuCardItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Icon name, resolved through `widgets/icons.ts`. */
  readonly icon: string;
  readonly tint: MenuCardTint;
}

export const MOCK_SETTINGS_MENU: readonly MenuCardItem[] = [
  { id: 'general', title: 'Général', description: "Informations de l'entreprise, devise, langue...", icon: 'building-2', tint: 'blue' },
  { id: 'kitchen', title: 'Départements Cuisine', description: 'Gérer les départements de préparation...', icon: 'chef-hat', tint: 'amber' },
  { id: 'receipt', title: 'Tickets', description: 'Conception et personnalisation des reçus...', icon: 'receipt', tint: 'purple' },
  { id: 'backup', title: 'Sauvegardes', description: 'Sauvegarde et restauration des données...', icon: 'hard-drive', tint: 'amber' },
  { id: 'appearance', title: 'Apparence', description: 'Thème, sons et personnalisation...', icon: 'palette', tint: 'pink' },
];

/**
 * Record cards: the shape for the two module-gated pages that are a nested
 * card list rather than a flat table — Prescription (a prescription with its
 * medication lines) and Production (an order with its ingredient lines).
 * `entity-table` cannot represent these: a real row has its OWN sub-list, not
 * one value per column. One `record-cards` widget renders both, the same way
 * `entity-table` renders its own seven — a `dataset` prop picks the payload.
 */
export interface RecordCardMeta {
  readonly label: string;
  readonly value: string;
}

export interface RecordCardLine {
  readonly label: string;
  readonly sub: string;
  /** Integer cents, matching `priceCents`/`valueCents` elsewhere in this file. */
  readonly valueCents: number;
}

export interface RecordCard {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: EntityTableBadge;
  readonly meta: readonly RecordCardMeta[];
  readonly lines: readonly RecordCardLine[];
  /** Footer total, shown only when the real page gives the card its own total line. */
  readonly totalCents?: number;
}

export interface RecordCardDataset {
  /** i18n key under `widgets.recordCards.*` for the line-list heading. */
  readonly linesHeadingKey: string;
  readonly cards: readonly RecordCard[];
}

export const RECORD_CARD_DATASET_KEYS = ['prescriptions', 'production'] as const;
export type RecordCardDatasetKey = (typeof RECORD_CARD_DATASET_KEYS)[number];

/** One sample dataset per page, values transcribed from the real page's own seed data. */
export const MOCK_RECORD_CARDS: Readonly<Record<RecordCardDatasetKey, RecordCardDataset>> = {
  prescriptions: {
    linesHeadingKey: 'linesHeadingPrescriptions',
    cards: [
      {
        id: '1',
        title: 'ORD-2024-001',
        subtitle: '17/08/2024',
        badge: { text: 'En attente', tone: 'warn' },
        meta: [
          { label: 'Patient', value: 'Marie Dubois (P001)' },
          { label: 'Médecin', value: 'Dr. Martin Leblanc (D001)' },
        ],
        lines: [
          { label: 'Paracétamol 500mg', sub: '1 comprimé 3x/jour · Qté 30', valueCents: 850 },
          { label: 'Ibuprofène 400mg', sub: '1 comprimé si douleur · Qté 20', valueCents: 1230 },
        ],
        totalCents: 2080,
      },
      {
        id: '2',
        title: 'ORD-2024-002',
        subtitle: '16/08/2024',
        badge: { text: 'Terminée', tone: 'ok' },
        meta: [
          { label: 'Patient', value: 'Jean Martin (P002)' },
          { label: 'Médecin', value: 'Dr. Sophie Durand (D002)' },
        ],
        lines: [{ label: 'Amoxicilline 1g', sub: '1 comprimé 2x/jour · Qté 14', valueCents: 2590 }],
        totalCents: 2590,
      },
      {
        id: '3',
        title: 'ORD-2024-003',
        subtitle: '15/08/2024',
        badge: { text: 'Partielle', tone: 'info' },
        meta: [
          { label: 'Patient', value: 'Sophie Laurent (P003)' },
          { label: 'Médecin', value: 'Dr. Pierre Rousseau (D003)' },
        ],
        lines: [
          { label: 'Vitamine D3', sub: '1 goutte/jour · Qté 1', valueCents: 1560 },
          { label: 'Calcium 500mg', sub: '1 comprimé/jour · Qté 60', valueCents: 1840 },
        ],
        totalCents: 3400,
      },
    ],
  },
  production: {
    linesHeadingKey: 'linesHeadingProduction',
    cards: [
      {
        id: '1',
        title: 'PROD-2024-001',
        subtitle: 'Pain de campagne · 50 unités',
        badge: { text: 'En cours', tone: 'info' },
        meta: [
          { label: 'Responsable', value: 'Jean Boulanger' },
          { label: 'Temps', value: '180 min (prévu 240 min)' },
          { label: 'Coût', value: '11.00' },
        ],
        lines: [
          { label: 'Farine T65', sub: '5 kg', valueCents: 850 },
          { label: 'Levure', sub: '50 g', valueCents: 230 },
          { label: 'Sel', sub: '100 g', valueCents: 20 },
        ],
      },
      {
        id: '2',
        title: 'PROD-2024-002',
        subtitle: 'Croissants · 100 unités',
        badge: { text: 'Terminé', tone: 'ok' },
        meta: [
          { label: 'Responsable', value: 'Marie Pâtissière' },
          { label: 'Temps', value: '340 min (prévu 360 min)' },
          { label: 'Coût', value: '23.70' },
        ],
        lines: [
          { label: 'Farine T45', sub: '3 kg', valueCents: 690 },
          { label: 'Beurre', sub: '1.5 kg', valueCents: 1200 },
          { label: 'Œufs', sub: '20 unités', valueCents: 480 },
        ],
      },
      {
        id: '3',
        title: 'PROD-2024-003',
        subtitle: 'Sauce tomate maison · 10 litres',
        badge: { text: 'En attente', tone: 'warn' },
        meta: [
          { label: 'Responsable', value: 'Pierre Cuisinier' },
          { label: 'Temps', value: 'Prévu 120 min' },
          { label: 'Coût', value: '21.70' },
        ],
        lines: [
          { label: 'Tomates', sub: '8 kg', valueCents: 1600 },
          { label: 'Oignons', sub: '1 kg', valueCents: 250 },
          { label: 'Herbes', sub: '100 g', valueCents: 320 },
        ],
      },
    ],
  },
};