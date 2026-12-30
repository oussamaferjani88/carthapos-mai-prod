/**
 * The preview demo's state: a pure, self-contained little reducer over the seed
 * data. It exists so "Aperçu" can be a WORKING POS without touching the builder
 * document — the document stays the thing being edited, the demo is a runtime
 * layer that only the preview mounts.
 *
 * PURE AND DETERMINISTIC. {@link demoReducer} never reads a clock, a random
 * source or a store; it maps (state, action) to a new state. A sale's wall-clock
 * time arrives in the action (`pay/checkout`) rather than being read inside, which
 * is what makes a whole session replayable by dispatching a list of actions.
 * Selectors are pure reads with no formatting: a widget decides how to render an
 * amount, the selector only supplies cents.
 *
 * REFUSALS ARE STATE, NOT SIDE EFFECTS. A reducer cannot call a toast, so a
 * refused action (an out-of-stock tap, an empty checkout) writes a {@link DemoNotice}
 * with a monotonic `seq`; the mounted layer toasts it once when `seq` changes.
 */

import { tradeFamilies, tradeWord } from '../widgets/tradeSamples';
import {
  DEMO_BASELINE,
  DEMO_BEST_SELLERS,
  DEMO_CATEGORIES,
  DEMO_INTRADAY,
  DEMO_INVENTORY,
  DEMO_PRODUCTS,
  DEMO_REGISTER,
  DEMO_REVENUE_SERIES,
  DEMO_SEED_SALES,
  DEMO_TABLE,
  HOLD_CART_LIMIT,
  NOTE_MAX_LENGTH,
  PROFIT_MARGIN_PERCENT,
  TABLE_COVERS_MAX,
  TABLE_NUMBER_MAX,
  TAX_RATE_PERCENT,
  type DemoBaseline,
  type DemoBestSeller,
  type DemoIntradayPoint,
  type DemoProduct,
  type DemoRegister,
  type DemoRevenuePoint,
  type DemoSale,
  type DemoTable,
} from './demoData';
import { fromCents, sumCents, toCents } from './money';
import {
  canAssignRole,
  canManageUser,
  canManageUsers,
  can,
  DEMO_USERS,
  normalisePermissions,
  roleDefaultPermissions,
  SUPER_ADMIN_ID,
  validateUserFields,
  type DemoUser,
  type Role,
} from './rbac';
import type { RevenuePeriod } from '../widgets/mockData';

/** One line of the ticket in progress. `quantity` never exceeds the stock. */
export interface DemoCartLine {
  readonly productId: string;
  readonly name: string;
  readonly emoji: string;
  /** Unit price in integer cents. */
  readonly unitPriceCents: number;
  readonly quantity: number;
  /** The item this line is a size or colour of; absent = the product is the item. */
  readonly itemId?: string;
  /** The choices made for this line (« Fromage, Sans oignon »); absent = none. */
  readonly detail?: string;
  /** Sold by measure (« kg »: demo/quantity.ts); absent = by the piece. */
  readonly unit?: string;
  /** Units already sent to the kitchen (restaurant service); absent = none. */
  readonly sent?: number;
  /** A kitchen note for this line ("sans oignons"); absent = none. */
  readonly note?: string;
}

/** A ticket discount, either a percentage or a flat amount in cents. */
export interface DemoDiscount {
  readonly type: 'percent' | 'amount';
  readonly value: number;
}

export type DemoPaymentMethod = 'cash' | 'card' | 'other';

/** The ticket handed to the printer/customer after a sale. */
export interface DemoReceipt {
  readonly id: string;
  readonly time: string;
  readonly method: DemoPaymentMethod;
  readonly totalCents: number;
  readonly lines: readonly DemoCartLine[];
  /** A split bill: the amount of each payment, in order. Absent = paid at once. */
  readonly parts?: readonly number[];
  /**
   * A generated POS's receipt adds what its main process recorded (the demo never sets
   * these): the receipt number, the VAT-inclusive total of each line (in `lines`
   * order), the discount and VAT, the cash received and the change, the cashier.
   */
  readonly receiptNumber?: string;
  readonly lineTotalsCents?: readonly number[];
  /** The customer and their points after this sale (live only, loyalty module). */
  readonly points?: { readonly name: string; readonly gained: number; readonly balance: number };
  readonly discountCents?: number;
  /** What each promotion took off, `discountCents` including them (live only). */
  readonly offers?: readonly { readonly name: string; readonly cents: number }[];
  readonly taxCents?: number;
  readonly receivedCents?: number | null;
  readonly changeCents?: number | null;
  readonly cashier?: string;
}

export type DemoKeypadOperator = '+' | '-' | '×' | '÷';

/** The keys the pad can send; the widget normalises `−` to `-`. */
export type DemoKeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '+'
  | '-'
  | '−'
  | '×'
  | '÷'
  | 'C'
  | '=';

/** An integer-safe desk calculator's working state. All amounts are cents. */
export interface DemoKeypad {
  readonly entry: string;
  readonly accumulator: number | null;
  readonly operator: DemoKeypadOperator | null;
  readonly error: boolean;
  /** True right after `=`, so the next digit starts a fresh number. */
  readonly settled: boolean;
}

const EMPTY_KEYPAD: DemoKeypad = {
  entry: '',
  accumulator: null,
  operator: null,
  error: false,
  settled: false,
};

/**
 * A restock tops a product up to this multiple of its low-stock threshold, so the
 * shelf is comfortably full rather than merely no-longer-low.
 */
const RESTOCK_MULTIPLIER = 4;

export type DemoNoticeCode =
  | 'out-of-stock'
  | 'stock-limit'
  | 'invalid-quantity'
  | 'empty-cart'
  | 'hold-limit'
  | 'no-held'
  | 'sent-to-kitchen'
  | 'nothing-to-send'
  | 'split-paid'
  // RBAC (`rbac.ts`): a refused action, then the user screens' outcomes.
  | 'not-authorised'
  | 'cannot-manage-users'
  | 'protected-user'
  | 'cannot-change-self'
  | 'role-not-allowed'
  | 'invalid-name'
  | 'invalid-email'
  | 'email-taken'
  | 'user-inactive'
  | 'user-created'
  | 'user-updated'
  | 'user-deleted'
  | 'permissions-saved';

/**
 * A refused action, or the confirmation of one with no other visible trace (the
 * kitchen ticket, a split bill), surfaced once by the mounted toaster.
 */
export interface DemoNotice {
  readonly code: DemoNoticeCode;
  readonly seq: number;
}

/** The preview demo's full state. Every collection is `readonly`. */
export interface DemoState {
  /** The trade whose sample products these are; null = the original ones. */
  readonly trade: string | null;
  readonly products: readonly DemoProduct[];
  readonly sales: readonly DemoSale[];
  readonly register: DemoRegister;
  readonly bestSellers: readonly DemoBestSeller[];
  readonly revenueSeries: Readonly<Record<RevenuePeriod, readonly DemoRevenuePoint[]>>;
  /** Today hour by hour (the sparklines); sums to the baseline's day totals. */
  readonly intraday: readonly DemoIntradayPoint[];
  readonly baseline: DemoBaseline;
  /** The page the sidebar currently shows; always one of the nav page ids. */
  readonly currentPageId: string;

  /** The ticket in progress. */
  readonly cart: readonly DemoCartLine[];
  /** Parked tickets, oldest first; capped at {@link HOLD_CART_LIMIT}. */
  readonly heldCarts: readonly (readonly DemoCartLine[])[];
  readonly discount: DemoDiscount | null;
  readonly autoPrint: boolean;
  /** The table and covers the order in progress belongs to. */
  readonly table: DemoTable;

  readonly selectedCategory: string;
  readonly searchQuery: string;
  readonly keypad: DemoKeypad;
  readonly paymentMethod: DemoPaymentMethod;

  readonly lastReceipt: DemoReceipt | null;
  readonly receiptOpen: boolean;
  readonly notice: DemoNotice | null;

  /** The POS users (`rbac.ts`) and who the preview runs as ("Voir en tant que"). */
  readonly users: readonly DemoUser[];
  readonly currentUserId: string;
  /** The licence's enabled modules: the permission checklist offers their modules. */
  readonly enabledModules: readonly string[];
}

export type DemoAction =
  | { readonly type: 'nav/goto'; readonly pageId: string }
  | { readonly type: 'demo/reset' }
  /** A fresh session opening on `pageId` (entering Preview), with the licence's modules. */
  | { readonly type: 'demo/start'; readonly pageId: string; readonly enabledModules?: readonly string[]; readonly trade?: string | null }
  | { readonly type: 'cart/add'; readonly productId: string }
  | { readonly type: 'cart/inc'; readonly productId: string }
  | { readonly type: 'cart/dec'; readonly productId: string }
  | { readonly type: 'cart/remove'; readonly productId: string }
  | { readonly type: 'cart/clear' }
  | { readonly type: 'cart/setDiscount'; readonly discount: DemoDiscount | null }
  | { readonly type: 'cart/hold' }
  | { readonly type: 'cart/recall' }
  | { readonly type: 'cart/setAutoPrint'; readonly value: boolean }
  | { readonly type: 'cart/setNote'; readonly productId: string; readonly note: string }
  | { readonly type: 'order/sendToKitchen' }
  | { readonly type: 'order/setTable'; readonly table: number; readonly covers: number }
  /** How the order leaves the shop; a live till only (the demo has no order behind it). */
  | { readonly type: 'order/setType'; readonly orderType: 'dine_in' | 'takeaway' | 'delivery' }
  | { readonly type: 'catalog/setCategory'; readonly category: string }
  | { readonly type: 'catalog/setSearch'; readonly query: string }
  | { readonly type: 'stock/set'; readonly productId: string; readonly quantity: number }
  | { readonly type: 'stock/adjust'; readonly productId: string; readonly delta: number }
  | { readonly type: 'stock/restock'; readonly productId: string }
  | { readonly type: 'product/setThreshold'; readonly productId: string; readonly threshold: number }
  | { readonly type: 'keypad/press'; readonly key: DemoKeypadKey }
  | { readonly type: 'pay/setMethod'; readonly method: DemoPaymentMethod }
  | { readonly type: 'pay/checkout'; readonly time: string; readonly method?: DemoPaymentMethod; /** What the customer gave, when the design's own pad already asked. */ readonly receivedCents?: number }
  | { readonly type: 'pay/split'; readonly time: string; readonly parts: number }
  /**
   * Runs the preview as another user and opens their landing page (computed by
   * the caller with `rbac.landingPageFor` over the document's pages; null: none).
   */
  | { readonly type: 'rbac/switchUser'; readonly userId: string; readonly landingPageId: string | null }
  | { readonly type: 'user/create'; readonly name: string; readonly email: string; readonly role: Role; readonly permissions?: readonly string[] }
  | {
      readonly type: 'user/update';
      readonly userId: string;
      readonly name?: string;
      readonly email?: string;
      /** A new role re-applies that role's default permissions. */
      readonly role?: Role;
      readonly active?: boolean;
    }
  | { readonly type: 'user/setPermissions'; readonly userId: string; readonly permissions: readonly string[] }
  | { readonly type: 'user/delete'; readonly userId: string }
  | { readonly type: 'receipt/close' };

/**
 * A fresh state. Every mutable collection is a fresh clone of the seed, so a
 * session can never mutate the module constants and two previews never share an
 * array.
 */
export function createInitialDemoState(
  initialPageId = 'dashboard',
  enabledModules: readonly string[] = [],
  trade: string | null = null,
): DemoState {
  return {
    trade,
    products: DEMO_PRODUCTS.map((product) => {
      const word = tradeWord(trade, product.id);
      return word ? { ...product, name: word.name, category: word.category, emoji: word.glyph, priceCents: word.priceCents ?? product.priceCents } : { ...product };
    }),
    sales: DEMO_SEED_SALES.map((sale) => ({ ...sale })),
    register: { ...DEMO_REGISTER },
    bestSellers: DEMO_BEST_SELLERS.map((row) => ({ ...row, name: tradeWord(trade, row.id)?.name ?? row.name })),
    revenueSeries: DEMO_REVENUE_SERIES,
    intraday: DEMO_INTRADAY,
    baseline: { ...DEMO_BASELINE },
    currentPageId: initialPageId,

    cart: [],
    heldCarts: [],
    discount: null,
    autoPrint: true,
    table: { ...DEMO_TABLE },

    selectedCategory: DEMO_CATEGORIES[0] ?? '',
    searchQuery: '',
    keypad: EMPTY_KEYPAD,
    paymentMethod: 'cash',

    lastReceipt: null,
    receiptOpen: false,
    notice: null,

    users: DEMO_USERS.map((user) => ({ ...user })),
    currentUserId: SUPER_ADMIN_ID,
    enabledModules: [...enabledModules],
  };
}

/** Actions that change the ticket or take money: need `sales.write` (Écriture on the till). */
const SALES_WRITE_ACTIONS: ReadonlySet<DemoAction['type']> = new Set([
  'cart/add',
  'cart/inc',
  'cart/dec',
  'cart/remove',
  'cart/clear',
  'cart/setDiscount',
  'cart/hold',
  'cart/recall',
  'cart/setNote',
  'order/sendToKitchen',
  'order/setTable',
  'pay/setMethod',
  'pay/checkout',
  'pay/split',
] as DemoAction['type'][]);

/** Actions that change the stock or the catalogue: need `inventory.write`. */
const INVENTORY_WRITE_ACTIONS: ReadonlySet<DemoAction['type']> = new Set([
  'stock/set',
  'stock/adjust',
  'stock/restock',
  'product/setThreshold',
] as DemoAction['type'][]);

/** The user the preview runs as. */
export function selectCurrentUser(state: DemoState): DemoUser | undefined {
  return state.users.find((user) => user.id === state.currentUserId);
}

export function selectUsers(state: DemoState): readonly DemoUser[] {
  return state.users;
}

/**
 * Pure state transition. An unknown action returns `state` unchanged.
 *
 * PERMISSIONS FIRST: an action needing Écriture the current user lacks is
 * refused with a `not-authorised` notice, like the template's read-only lock.
 */
export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  const user = selectCurrentUser(state);
  if (SALES_WRITE_ACTIONS.has(action.type) && !can(user, 'sales.write')) return withNotice(state, 'not-authorised');
  if (INVENTORY_WRITE_ACTIONS.has(action.type) && !can(user, 'inventory.write')) return withNotice(state, 'not-authorised');
  return transition(state, action);
}

function transition(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case 'nav/goto':
      if (action.pageId === state.currentPageId) return state;
      return { ...state, currentPageId: action.pageId };

    case 'demo/reset':
      return createInitialDemoState(state.currentPageId, state.enabledModules, state.trade);
    case 'demo/start':
      return createInitialDemoState(action.pageId, action.enabledModules, action.trade);

    case 'cart/add':
    case 'cart/inc':
      return addToCart(state, action.productId);
    case 'cart/dec':
      return changeQuantity(state, action.productId, -1);
    case 'cart/remove':
      return { ...state, cart: state.cart.filter((line) => line.productId !== action.productId) };
    case 'cart/clear':
      if (state.cart.length === 0 && state.discount === null) return state;
      return { ...state, cart: [], discount: null };
    case 'cart/setDiscount':
      return { ...state, discount: normaliseDiscount(state, action.discount) };
    case 'cart/hold':
      return holdCart(state);
    case 'cart/recall':
      return recallCart(state);
    case 'cart/setAutoPrint':
      if (state.autoPrint === action.value) return state;
      return { ...state, autoPrint: action.value };
    case 'cart/setNote':
      return setNote(state, action.productId, action.note);

    case 'order/sendToKitchen':
      return sendToKitchen(state);
    case 'order/setTable':
      return setTable(state, action.table, action.covers);

    case 'catalog/setCategory':
      if (state.selectedCategory === action.category) return state;
      return { ...state, selectedCategory: action.category };
    case 'catalog/setSearch':
      if (state.searchQuery === action.query) return state;
      return { ...state, searchQuery: action.query };

    case 'stock/set':
      return setStock(state, action.productId, action.quantity);
    case 'stock/adjust':
      return adjustStock(state, action.productId, action.delta);
    case 'stock/restock':
      return restockProduct(state, action.productId);
    case 'product/setThreshold':
      return setThreshold(state, action.productId, action.threshold);

    case 'keypad/press':
      return { ...state, keypad: pressKey(state.keypad, action.key) };

    case 'pay/setMethod':
      if (state.paymentMethod === action.method) return state;
      return { ...state, paymentMethod: action.method };
    case 'pay/checkout':
      // A « pay by card » button carries its method: set and paid in one step.
      return checkout(action.method ? { ...state, paymentMethod: action.method } : state, action.time);
    case 'pay/split':
      return checkout(state, action.time, action.parts);

    case 'receipt/close':
      if (!state.receiptOpen) return state;
      return { ...state, receiptOpen: false };

    case 'rbac/switchUser':
      return switchUser(state, action.userId, action.landingPageId);
    case 'user/create':
      return createUser(state, action.name, action.email, action.role, action.permissions);
    case 'user/update':
      return updateUser(state, action);
    case 'user/setPermissions':
      return setUserPermissions(state, action.userId, action.permissions);
    case 'user/delete':
      return deleteUser(state, action.userId);

    default:
      return state;
  }
}

/**
 * "Voir en tant que": the preview now runs as `userId` and opens their landing
 * page. An inactive account cannot log in, so it cannot be picked. The new ticket
 * starts empty, as after a log-in.
 */
function switchUser(state: DemoState, userId: string, landingPageId: string | null): DemoState {
  const target = state.users.find((user) => user.id === userId);
  if (!target) return state;
  if (!target.active) return withNotice(state, 'user-inactive');
  if (state.currentUserId === userId) return state;
  return {
    ...state,
    currentUserId: userId,
    currentPageId: landingPageId ?? state.currentPageId,
    cart: [],
    discount: null,
    receiptOpen: false,
  };
}

function nextUserId(users: readonly DemoUser[]): string {
  const max = users.reduce((highest, user) => Math.max(highest, Number.parseInt(user.id.slice(1), 10) || 0), 0);
  return `u${max + 1}`;
}

function createUser(
  state: DemoState,
  name: string,
  email: string,
  role: Role,
  permissions: readonly string[] | undefined,
): DemoState {
  const actor = selectCurrentUser(state);
  if (!canManageUsers(actor)) return withNotice(state, 'cannot-manage-users');
  if (!canAssignRole(actor, role)) return withNotice(state, 'role-not-allowed');
  const error = validateUserFields(state.users, { name, email });
  if (error) return withNotice(state, error);
  const user: DemoUser = {
    id: nextUserId(state.users),
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role,
    active: true,
    permissions: permissions ? normalisePermissions(permissions) : roleDefaultPermissions(role),
  };
  return withNotice({ ...state, users: [...state.users, user] }, 'user-created');
}

/** Why `actor` may not change `target`, or null when they may. */
function refusalFor(state: DemoState, targetId: string): DemoNoticeCode | null {
  const actor = selectCurrentUser(state);
  const target = state.users.find((user) => user.id === targetId);
  if (!canManageUsers(actor)) return 'cannot-manage-users';
  if (!target) return 'protected-user';
  if (target.id === actor!.id) return 'cannot-change-self';
  if (target.role === 'superadmin' || !canManageUser(actor, target)) return 'protected-user';
  return null;
}

function updateUser(state: DemoState, action: Extract<DemoAction, { type: 'user/update' }>): DemoState {
  const refused = refusalFor(state, action.userId);
  if (refused) return withNotice(state, refused);
  const actor = selectCurrentUser(state);
  const target = state.users.find((user) => user.id === action.userId)!;
  if (action.role !== undefined && action.role !== target.role && !canAssignRole(actor, action.role)) {
    return withNotice(state, 'role-not-allowed');
  }
  const name = action.name ?? target.name;
  const email = action.email ?? target.email;
  const error = validateUserFields(state.users, { name, email }, target.id);
  if (error) return withNotice(state, error);
  const roleChanged = action.role !== undefined && action.role !== target.role;
  const next: DemoUser = {
    ...target,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role: action.role ?? target.role,
    active: action.active ?? target.active,
    permissions: roleChanged ? roleDefaultPermissions(action.role!) : target.permissions,
  };
  if (JSON.stringify(next) === JSON.stringify(target)) return state;
  return withNotice({ ...state, users: state.users.map((user) => (user.id === target.id ? next : user)) }, 'user-updated');
}

function setUserPermissions(state: DemoState, userId: string, permissions: readonly string[]): DemoState {
  const refused = refusalFor(state, userId);
  if (refused) return withNotice(state, refused);
  const normalised = normalisePermissions(permissions);
  const target = state.users.find((user) => user.id === userId)!;
  if (normalised.join() === target.permissions.join()) return state;
  return withNotice(
    { ...state, users: state.users.map((user) => (user.id === userId ? { ...user, permissions: normalised } : user)) },
    'permissions-saved',
  );
}

/** Removes a user. Never yourself, never the super admin (the last super admin is always kept). */
function deleteUser(state: DemoState, userId: string): DemoState {
  const refused = refusalFor(state, userId);
  if (refused) return withNotice(state, refused);
  const remaining = state.users.filter((user) => user.id !== userId);
  if (!remaining.some((user) => user.role === 'superadmin')) return withNotice(state, 'protected-user');
  return withNotice({ ...state, users: remaining }, 'user-deleted');
}

/** Writes a fresh notice, bumping its sequence so a watcher fires once. */
function withNotice(state: DemoState, code: DemoNoticeCode): DemoState {
  return { ...state, notice: { code, seq: (state.notice?.seq ?? 0) + 1 } };
}

function addToCart(state: DemoState, productId: string): DemoState {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return state;
  if (product.stock <= 0) return withNotice(state, 'out-of-stock');

  const line = state.cart.find((item) => item.productId === productId);
  const nextQuantity = (line?.quantity ?? 0) + 1;
  if (nextQuantity > product.stock) return withNotice(state, 'stock-limit');

  const cart = line
    ? state.cart.map((item) =>
        item.productId === productId ? { ...item, quantity: item.quantity + 1 } : item,
      )
    : [
        ...state.cart,
        {
          productId: product.id,
          name: product.name,
          emoji: product.emoji,
          unitPriceCents: product.priceCents,
          quantity: 1,
        },
      ];
  return { ...state, cart };
}

function changeQuantity(state: DemoState, productId: string, delta: number): DemoState {
  const line = state.cart.find((item) => item.productId === productId);
  if (!line) return state;
  const quantity = line.quantity + delta;
  const cart =
    quantity <= 0
      ? state.cart.filter((item) => item.productId !== productId)
      : state.cart.map((item) => (item.productId === productId ? { ...item, quantity } : item));
  return { ...state, cart };
}

/**
 * Sets a product's stock to an exact quantity. A non-integer or negative value is
 * a REFUSAL, not a clamp: the operator typed something the shelf cannot hold, so
 * the demo says so (`invalid-quantity`) and leaves the stock as it was.
 */
function setStock(state: DemoState, productId: string, quantity: number): DemoState {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 9999) return withNotice(state, 'invalid-quantity');
  return writeStock(state, productId, quantity);
}

/** Steps stock by a signed delta; going below zero or above 9999 is refused, not clamped. */
function adjustStock(state: DemoState, productId: string, delta: number): DemoState {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return state;
  if (!Number.isInteger(delta)) return withNotice(state, 'invalid-quantity');
  const next = product.stock + delta;
  if (next < 0 || next > 9999) return withNotice(state, 'invalid-quantity');
  return writeStock(state, productId, next);
}

function restockProduct(state: DemoState, productId: string): DemoState {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return state;
  const quantity = product.lowStockThreshold * RESTOCK_MULTIPLIER;
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 9999) {
    return withNotice(state, 'invalid-quantity');
  }
  return writeStock(state, productId, quantity);
}

function setThreshold(state: DemoState, productId: string, threshold: number): DemoState {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return state;
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 9999) return withNotice(state, 'invalid-quantity');
  return {
    ...state,
    products: state.products.map((item) =>
      item.id === productId ? { ...item, lowStockThreshold: threshold } : item,
    ),
  };
}

/** Replaces one product's stock, leaving every other product untouched. */
function writeStock(state: DemoState, productId: string, quantity: number): DemoState {
  return {
    ...state,
    products: state.products.map((product) =>
      product.id === productId ? { ...product, stock: quantity } : product,
    ),
  };
}

function normaliseDiscount(state: DemoState, discount: DemoDiscount | null): DemoDiscount | null {
  if (!discount) return null;
  const gross = sumCents(state.cart.map((line) => line.unitPriceCents * line.quantity));
  if (discount.type === 'percent') {
    const value = Math.max(0, Math.min(100, Math.round(discount.value)));
    return value === 0 ? null : { type: 'percent', value };
  }
  const value = Math.max(0, Math.min(gross, Math.round(discount.value)));
  return value === 0 ? null : { type: 'amount', value };
}

function discountCents(state: DemoState): number {
  if (!state.discount) return 0;
  const gross = sumCents(state.cart.map((line) => line.unitPriceCents * line.quantity));
  if (state.discount.type === 'percent') return Math.round((gross * state.discount.value) / 100);
  return Math.min(gross, state.discount.value);
}

function holdCart(state: DemoState): DemoState {
  if (state.cart.length === 0) return state;
  if (state.heldCarts.length >= HOLD_CART_LIMIT) return withNotice(state, 'hold-limit');
  return {
    ...state,
    heldCarts: [...state.heldCarts, state.cart],
    cart: [],
    discount: null,
  };
}

function recallCart(state: DemoState): DemoState {
  if (state.heldCarts.length === 0) return withNotice(state, 'no-held');
  const held = [...state.heldCarts];
  const recalled = held.pop()!;
  // A ticket already in progress is parked rather than discarded, so recalling
  // can never lose work — as long as there is room.
  const parkedLine = state.cart.length > 0 && held.length < HOLD_CART_LIMIT ? [state.cart] : [];
  return {
    ...state,
    heldCarts: [...held, ...parkedLine],
    cart: recalled,
    discount: null,
  };
}

/**
 * A kitchen note on one line: trimmed, capped at {@link NOTE_MAX_LENGTH}; an empty
 * note removes it.
 */
function setNote(state: DemoState, productId: string, note: string): DemoState {
  const line = state.cart.find((item) => item.productId === productId);
  if (!line) return state;
  const value = note.trim().slice(0, NOTE_MAX_LENGTH);
  if ((line.note ?? '') === value) return state;
  const cart = state.cart.map((item) => {
    if (item.productId !== productId) return item;
    const { note: _previous, ...rest } = item;
    return value ? { ...rest, note: value } : rest;
  });
  return { ...state, cart };
}

/**
 * Sends the order to the kitchen: every line is marked as sent up to its current
 * quantity, so a line added (or increased) afterwards shows what is still to go.
 * Confirmed by a notice, since a real POS would print a kitchen ticket here.
 */
function sendToKitchen(state: DemoState): DemoState {
  if (state.cart.length === 0) return withNotice(state, 'empty-cart');
  if (state.cart.every((line) => (line.sent ?? 0) >= line.quantity)) return withNotice(state, 'nothing-to-send');
  const cart = state.cart.map((line) => ({ ...line, sent: line.quantity }));
  return withNotice({ ...state, cart }, 'sent-to-kitchen');
}

function setTable(state: DemoState, table: number, covers: number): DemoState {
  const valid = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max;
  if (!valid(table, TABLE_NUMBER_MAX) || !valid(covers, TABLE_COVERS_MAX)) return withNotice(state, 'invalid-quantity');
  if (state.table.number === table && state.table.covers === covers) return state;
  return { ...state, table: { number: table, covers } };
}

/**
 * `total` split into `parts` payments that differ by at most one cent and sum
 * exactly to it; the first payments carry the leftover cents.
 */
export function splitCents(total: number, parts: number): readonly number[] {
  const count = Math.max(1, Math.floor(parts));
  const base = Math.floor(total / count);
  const rest = total - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < rest ? 1 : 0));
}

/**
 * Pays the ticket. With `parts` > 1 the bill is SPLIT: one sale per equal part
 * (same time, same method), so the transactions list shows each payment, while
 * the order itself (stock, best sellers, the order count, covers) is counted
 * once. The parts always add up to the total.
 */
function checkout(state: DemoState, time: string, parts = 1): DemoState {
  if (state.cart.length === 0) return withNotice(state, 'empty-cart');

  const totals = selectCartTotals(state);
  const amounts = splitCents(totals.totalCents, parts);
  const firstNumber = nextSaleNumber(state.sales);
  // Newest first, like the seed: the last payment heads the list.
  const payments: DemoSale[] = amounts
    .map((amountCents, index) => ({
      id: `#${firstNumber + index}`,
      time,
      items: totals.itemCount,
      payment: state.paymentMethod,
      amountCents,
    }))
    .reverse();
  const sale = payments[0]!;

  // Decrement stock by what was actually sold, never below zero.
  const products = state.products.map((product) => {
    const line = state.cart.find((item) => item.productId === product.id);
    return line ? { ...product, stock: Math.max(0, product.stock - line.quantity) } : product;
  });

  const register: DemoRegister = {
    ...state.register,
    cashCents:
      state.register.cashCents + (state.paymentMethod === 'cash' ? totals.totalCents : 0),
    cardCents: state.register.cardCents + (state.paymentMethod === 'card' ? totals.totalCents : 0),
  };

  const baseline: DemoBaseline = {
    ...state.baseline,
    revenueCents: state.baseline.revenueCents + totals.totalCents,
    orders: state.baseline.orders + 1,
    clients: state.baseline.clients + 1,
    profitCents:
      state.baseline.profitCents + Math.round((totals.totalCents * PROFIT_MARGIN_PERCENT) / 100),
    covers: state.baseline.covers + state.table.covers,
  };

  const receipt: DemoReceipt = {
    id: sale.id,
    time,
    method: state.paymentMethod,
    totalCents: totals.totalCents,
    lines: state.cart,
    ...(amounts.length > 1 ? { parts: amounts } : {}),
  };

  const paid: DemoState = {
    ...state,
    products,
    sales: [...payments, ...state.sales],
    register,
    baseline,
    revenueSeries: bumpRevenueSeries(state.revenueSeries, totals.totalCents),
    intraday: state.intraday.map((point, index) =>
      index === state.intraday.length - 1
        ? {
            ...point,
            revenueCents: point.revenueCents + totals.totalCents,
            orders: point.orders + 1,
            clients: point.clients + 1,
            profitCents: point.profitCents + Math.round((totals.totalCents * PROFIT_MARGIN_PERCENT) / 100),
          }
        : point,
    ),
    bestSellers: bumpBestSellers(state.bestSellers, state.cart),
    cart: [],
    discount: null,
    lastReceipt: receipt,
    receiptOpen: state.autoPrint,
  };
  return amounts.length > 1 ? withNotice(paid, 'split-paid') : paid;
}

/**
 * Adds a sale to every period's LAST bucket — the one the sale actually lands in
 * (the current hour, week, month, year). The chart's last bar therefore moves on
 * every sale, which is what the preview's "today" tab is there to show.
 */
function bumpRevenueSeries(
  series: DemoState['revenueSeries'],
  totalCents: number,
): DemoState['revenueSeries'] {
  const bump = (points: readonly DemoRevenuePoint[]): readonly DemoRevenuePoint[] =>
    points.map((point, index) =>
      index === points.length - 1 ? { ...point, valueCents: point.valueCents + totalCents } : point,
    );
  return {
    today: bump(series.today),
    week: bump(series.week),
    month: bump(series.month),
    year: bump(series.year),
  };
}

/** Adds each sold line to its best-seller row, then re-ranks by units sold. */
function bumpBestSellers(
  bestSellers: readonly DemoBestSeller[],
  cart: readonly DemoCartLine[],
): readonly DemoBestSeller[] {
  return bestSellers
    .map((row) => {
      const line = cart.find((item) => item.productId === row.id);
      if (!line) return row;
      return {
        ...row,
        sold: row.sold + line.quantity,
        revenueCents: row.revenueCents + line.unitPriceCents * line.quantity,
      };
    })
    .slice()
    .sort((a, b) => b.sold - a.sold);
}

/** The next sequential ticket number, e.g. 6 (`#6`) after the five seed sales. */
function nextSaleNumber(sales: readonly DemoSale[]): number {
  let max = 0;
  for (const sale of sales) {
    const match = /#(\d+)/.exec(sale.id);
    if (match) max = Math.max(max, Number.parseInt(match[1]!, 10));
  }
  return max + 1;
}

function pressKey(pad: DemoKeypad, key: DemoKeypadKey): DemoKeypad {
  const normalised = key === '−' ? '-' : key;

  if (normalised === 'C') return EMPTY_KEYPAD;

  // On error the NEXT key clears the pad and is then applied, so `8 + 0 ÷ 8` can
  // be recovered with a single press rather than a mandatory `C` first.
  if (pad.error) return normalised === '=' ? EMPTY_KEYPAD : pressKey(EMPTY_KEYPAD, key);

  if (normalised >= '0' && normalised <= '9') {
    const base = pad.settled ? EMPTY_KEYPAD : pad;
    if (base.entry.replace('.', '').length >= 10) return base;
    return { ...base, entry: `${base.entry}${normalised}`, settled: false };
  }

  if (normalised === '.') {
    const base = pad.settled ? EMPTY_KEYPAD : pad;
    if (base.entry.includes('.')) return base;
    return { ...base, entry: `${base.entry || '0'}.`, settled: false };
  }

  if (normalised === '+' || normalised === '-' || normalised === '×' || normalised === '÷') {
    const value = pad.entry === '' ? null : toCents(pad.entry);
    let accumulator = pad.accumulator;
    if (accumulator === null) {
      accumulator = value ?? 0;
    } else if (pad.operator && pad.entry !== '') {
      const applied = applyOperator(accumulator, toCents(pad.entry), pad.operator);
      if (applied === null) return { ...EMPTY_KEYPAD, error: true };
      return { ...pad, entry: '', accumulator: applied, operator: normalised, settled: false };
    }
    return { entry: '', accumulator, operator: normalised, error: false, settled: false };
  }

  if (normalised === '=') {
    const value = pad.entry === '' ? null : toCents(pad.entry);
    let result: number;
    if (pad.accumulator === null) {
      result = value ?? 0;
    } else if (pad.operator && value !== null) {
      const applied = applyOperator(pad.accumulator, value, pad.operator);
      if (applied === null) return { ...EMPTY_KEYPAD, error: true };
      result = applied;
    } else {
      result = pad.accumulator;
    }
    return { entry: fromCents(result), accumulator: null, operator: null, error: false, settled: true };
  }

  return pad;
}

/** Integer-safe arithmetic on cents. Returns `null` for a division by zero. */
function applyOperator(left: number, right: number, operator: DemoKeypadOperator): number | null {
  switch (operator) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '×':
      return Math.round((left * right) / 100);
    case '÷':
      return right === 0 ? null : Math.round(left / right);
    default:
      return left;
  }
}

export function selectProducts(state: DemoState): readonly DemoProduct[] {
  return state.products;
}

export function selectSales(state: DemoState): readonly DemoSale[] {
  return state.sales;
}

export function selectRegister(state: DemoState): DemoRegister {
  return state.register;
}

export function selectCategories(state?: DemoState): readonly string[] {
  const own = tradeFamilies(state?.trade ?? null);
  return own ? [DEMO_CATEGORIES[0]!, ...own] : DEMO_CATEGORIES;
}

/** The selected category, defaulting to the "all" pill's label. */
export function selectSelectedCategory(state: DemoState): string {
  return state.selectedCategory;
}

export function selectSearchQuery(state: DemoState): string {
  return state.searchQuery;
}

export function selectCart(state: DemoState): readonly DemoCartLine[] {
  return state.cart;
}

export function selectHeldCarts(state: DemoState): readonly (readonly DemoCartLine[])[] {
  return state.heldCarts;
}

export function selectAutoPrint(state: DemoState): boolean {
  return state.autoPrint;
}

export function selectDiscount(state: DemoState): DemoDiscount | null {
  return state.discount;
}

export function selectPaymentMethod(state: DemoState): DemoPaymentMethod {
  return state.paymentMethod;
}

export function selectLastReceipt(state: DemoState): DemoReceipt | null {
  return state.lastReceipt;
}

export function selectReceiptOpen(state: DemoState): boolean {
  return state.receiptOpen;
}

export function selectNotice(state: DemoState): DemoNotice | null {
  return state.notice;
}

export function selectTable(state: DemoState): DemoTable {
  return state.table;
}

export function selectIntraday(state: DemoState): readonly DemoIntradayPoint[] {
  return state.intraday;
}

/** Lowercase, accents folded, so "the" matches "Thé". */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** The catalogue filtered by the active category pill and the search box. */
export function selectFilteredProducts(state: DemoState): readonly DemoProduct[] {
  const allLabel = DEMO_CATEGORIES[0] ?? '';
  const byCategory =
    state.selectedCategory === '' || state.selectedCategory === allLabel
      ? state.products
      : state.products.filter((product) => product.category === state.selectedCategory);

  const query = fold(state.searchQuery.trim());
  if (query === '') return byCategory;
  return byCategory.filter((product) => fold(product.name).includes(query));
}

/** Products at or below their threshold but still on the shelf (stock > 0). */
export function selectLowStock(state: DemoState): readonly DemoProduct[] {
  return state.products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold);
}

/** Products with no units left (stock === 0). */
export function selectOutOfStock(state: DemoState): readonly DemoProduct[] {
  return state.products.filter((p) => p.stock === 0);
}

export function selectBestSellers(state: DemoState): readonly DemoBestSeller[] {
  return state.bestSellers;
}

export function selectRevenueSeries(
  state: DemoState,
  period: RevenuePeriod,
): readonly DemoRevenuePoint[] {
  return state.revenueSeries[period];
}

/** The ticket's money, all in integer cents. */
export interface DemoCartTotals {
  readonly itemCount: number;
  /** Net of tax, matching the reference cart's "Sous-total". */
  readonly subtotalCents: number;
  readonly discountCents: number;
  /** The embedded tax; `total − subtotal`. */
  readonly taxCents: number;
  /** Tax-inclusive, discount applied. */
  readonly totalCents: number;
}

export function selectCartTotals(state: DemoState): DemoCartTotals {
  const gross = sumCents(state.cart.map((line) => line.unitPriceCents * line.quantity));
  const itemCount = state.cart.reduce((count, line) => count + line.quantity, 0);
  const discount = discountCents(state);
  const total = gross - discount;
  const subtotal = Math.round(total / (1 + TAX_RATE_PERCENT / 100));
  return {
    itemCount,
    subtotalCents: subtotal,
    discountCents: discount,
    taxCents: total - subtotal,
    totalCents: total,
  };
}

/** The keypad's display: the numeric text, or an error flag the widget translates. */
export interface DemoKeypadDisplay {
  readonly error: boolean;
  readonly text: string;
}

export function selectKeypadDisplay(state: DemoState): DemoKeypadDisplay {
  if (state.keypad.error) return { error: true, text: '' };
  if (state.keypad.entry !== '') return { error: false, text: state.keypad.entry };
  if (state.keypad.accumulator !== null) {
    return { error: false, text: fromCents(state.keypad.accumulator) };
  }
  return { error: false, text: '0' };
}

/**
 * The catalogue-level inventory the dashboard "Inventaire" card and the
 * low-stock KPI summarise.
 *
 * The live figure is the seed-derived count PLUS the matching `DEMO_INVENTORY`
 * offset (see that constant), so a sale or a restock moves the figure while a
 * fresh preview still resolves to the reference numbers.
 */
export interface DemoInventorySummary {
  readonly totalProducts: number;
  /** Total stock value, in integer cents. */
  readonly valueCents: number;
  readonly lowStock: number;
  readonly outOfStock: number;
}

export function selectInventory(state: DemoState): DemoInventorySummary {
  const stockValueCents = sumCents(state.products.map((p) => p.stock * p.priceCents));
  return {
    totalProducts: state.products.length + DEMO_INVENTORY.totalProductsOffset,
    valueCents: stockValueCents + DEMO_INVENTORY.valueOffsetCents,
    lowStock: selectLowStock(state).length + DEMO_INVENTORY.lowStockOffset,
    outOfStock: selectOutOfStock(state).length + DEMO_INVENTORY.outOfStockOffset,
  };
}

/** The dashboard KPI row, in integer cents. Mirrors the fidelity reference. */
export interface DemoKpis {
  readonly revenueCents: number;
  readonly orders: number;
  /** Rounded cents; `0` when there are no orders. */
  readonly averageTicketCents: number;
  readonly profitCents: number;
  readonly clients: number;
  readonly lowStock: number;
  /** Guests served today. */
  readonly covers: number;
  /** Tables seated and unpaid, the order in progress included. */
  readonly tablesOpen: number;
}

export function selectKpis(state: DemoState): DemoKpis {
  const { revenueCents, orders, clients, profitCents, covers, tablesOpen } = state.baseline;
  return {
    revenueCents,
    orders,
    averageTicketCents: orders > 0 ? Math.round(revenueCents / orders) : 0,
    profitCents,
    clients,
    lowStock: selectInventory(state).lowStock,
    covers,
    tablesOpen: tablesOpen + (state.cart.length > 0 ? 1 : 0),
  };
}
