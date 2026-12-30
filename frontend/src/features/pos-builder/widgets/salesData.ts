import { createContext, useContext, useMemo, type Dispatch } from 'react';

import type { DemoProduct, DemoRegister, DemoSale } from '../demo/demoData';
import { useDemo } from '../demo/demoContext';
import { articlesOf, lineCents, roundQuantity } from '../demo/quantity';
import {
  selectAutoPrint,
  selectCart,
  selectCartTotals,
  selectCategories,
  selectDiscount,
  selectFilteredProducts,
  selectHeldCarts,
  selectKeypadDisplay,
  selectLastReceipt,
  selectPaymentMethod,
  selectProducts,
  selectReceiptOpen,
  selectRegister,
  selectSales,
  selectSearchQuery,
  selectSelectedCategory,
  selectTable,
  type DemoAction,
  type DemoCartLine,
  type DemoCartTotals,
  type DemoDiscount,
  type DemoKeypadDisplay,
  type DemoPaymentMethod,
  type DemoReceipt,
  type DemoState,
} from '../demo/demoState';

/**
 * The data-provider interface the Sales widgets read and act through (product grid,
 * category bar, search, cart, payment pad and their variants). Same pattern as
 * `dashboardData.ts`:
 *  - the editor's demo: with a `DemoProvider` mounted and no Sales provider, the view
 *    is derived from the demo state with the selectors the widgets used before, and
 *    actions go to the demo reducer, so the Preview is unchanged;
 *  - the generated POS: its layout renderer publishes a live view (products, stock and
 *    the register from SQLite, a renderer cart, checkout through checked IPC).
 * With neither, `useSales()` is `null` and each widget keeps its static sample.
 *
 * Actions keep the demo's vocabulary (`DemoAction`); a live provider may refuse one
 * it cannot honour (a split bill) with a notice instead of faking it, and says so in
 * `capabilities` so the widget can show the control as unavailable.
 */
export interface TicketTable {
  readonly number: number | string;
  readonly covers: number;
}

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

/** How the order on screen leaves the shop, and for whom. */
export interface TicketOrder {
  readonly type: OrderType;
  readonly name: string;
  readonly phone: string;
  readonly address: string;
}

/** The ticket's customer, as the bar above the ticket shows them. */
export interface TicketCustomerView {
  readonly name: string;
  readonly points: number;
  /** How many rewards their points and this ticket allow now. */
  readonly rewards: number;
  /** The reward used on this ticket, and what it takes off (already written as money). */
  readonly reward: { readonly name: string; readonly amount: string } | null;
}

export interface TicketCustomerActions {
  readonly choose: () => void;
  readonly clear: () => void;
  readonly chooseReward: () => void;
  readonly clearReward: () => void;
}

/** The promotions on the ticket, as the line above it shows them. */
export interface TicketOffersView {
  readonly names: readonly string[];
  /** What they take off together, written as money; '' when nothing. */
  readonly amount: string;
  /** The code typed on this ticket, and whether something on it takes it. */
  readonly coupon: { readonly code: string; readonly used: boolean } | null;
}

/** The units of a product on the ticket, whatever was chosen with it (« 12 », « 12~3.7 », a size of it). */
export function unitsInCart(cart: readonly DemoCartLine[], productId: string): number {
  return cart.reduce((sum, line) => ((line.itemId ?? line.productId.split('~')[0]) === productId ? sum + articlesOf(line.quantity, line.unit) : sum), 0);
}

/** The units the kitchen should have and does not yet. */
export function unitsToSend({ cart, products }: Pick<SalesView, 'cart' | 'products'>): number {
  return cart.reduce((sum, line) => {
    const product = products.find((candidate) => candidate.id === line.productId.split('~')[0]);
    return product?.kitchen === false ? sum : sum + articlesOf(Math.max(0, roundQuantity(line.quantity - (line.sent ?? 0))), line.unit);
  }, 0);
}

export interface SalesCapabilities {
  /** Pay one ticket in several payments. */
  readonly splitBill: boolean;
  /** Send the order to the kitchen before payment. */
  readonly sendToKitchen: boolean;
  /** The shop has tables (the licence's module); absent = yes. Without it no ticket shows one. */
  readonly tables?: boolean;
  /** The shop takes takeaway and delivery orders (the licence's module). */
  readonly takeaway?: boolean;
  /** The shop keeps its customers (the licence's module). */
  readonly customers?: boolean;
  /** They earn points and use rewards (the licence's module). */
  readonly loyalty?: boolean;
  /** The shop has promotions and coupon codes (the licence's module). */
  readonly promotions?: boolean;
  /** The shop follows its batches and their expiry dates. */
  readonly batches?: boolean;
  /** The shop follows its suppliers (the licence's module); absent = yes. */
  readonly suppliers?: boolean;
}

/** A product's photo, as framed on the Produits page. */
export interface ProductImage {
  readonly src: string;
  readonly fit?: 'cover' | 'contain' | 'fill';
  readonly zoom?: number;
  readonly posX?: number;
  readonly posY?: number;
}

export interface SalesView {
  readonly source: 'demo' | 'live';
  readonly products: readonly DemoProduct[];
  /** The products the grid shows: the selected category and the search applied. */
  readonly filteredProducts: readonly DemoProduct[];
  /** The shop's product photos by product id (live only; loaded once, after the catalogue). */
  readonly images?: Readonly<Record<string, ProductImage>>;
  /** The category pills; the first one is the "all" pill. */
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly searchQuery: string;
  readonly cart: readonly DemoCartLine[];
  readonly totals: DemoCartTotals;
  readonly discount: DemoDiscount | null;
  readonly heldCount: number;
  readonly autoPrint: boolean;
  /** The till's tables have names (« T4 »), the demo's have numbers. */
  readonly table: TicketTable;
  readonly paymentMethod: DemoPaymentMethod;
  readonly keypadDisplay: DemoKeypadDisplay;
  /** The till of the signed-in cashier (live) or the demo's. */
  readonly register: DemoRegister;
  /** Recent sales (history dialog). */
  readonly sales: readonly DemoSale[];
  /** The number the next ticket will carry. */
  readonly nextTicketNumber: number;
  readonly lastReceipt: DemoReceipt | null;
  readonly receiptOpen: boolean;
  /** A payment is being recorded: the pay buttons wait. */
  readonly busy: boolean;
  readonly capabilities: SalesCapabilities;
  /** The order's type and customer (live only, with the takeaway module). */
  readonly order?: TicketOrder;
  /** Asks for the customer's name, phone and address. */
  readonly onOrderContact?: () => void;
  /** Live only, with the customers module. */
  readonly customer?: TicketCustomerView | null;
  readonly customerActions?: TicketCustomerActions;
  /** Live only, with the promotions module. */
  readonly offers?: TicketOffersView;
  readonly onCoupon?: () => void;
  readonly onCouponClear?: () => void;
  /** Opens the till's own table choice (live only); absent: the widgets' small form. */
  readonly onPickTable?: () => void;
  /** Gives a past ticket back, by its number (live only, when the cashier may). */
  readonly onRefund?: (receiptNumber: string) => void;
  /** Prints the last receipt (live only). */
  readonly onPrintReceipt?: () => void;
  readonly dispatch: Dispatch<DemoAction>;
}

export const SalesContext = createContext<SalesView | null>(null);

const DEMO_CAPABILITIES: SalesCapabilities = { splitBill: true, sendToKitchen: true };

/** The demo's view: exactly what the widgets read from the demo state before. */
export function demoSalesView(state: DemoState, dispatch: Dispatch<DemoAction>): SalesView {
  return {
    source: 'demo',
    products: selectProducts(state),
    filteredProducts: selectFilteredProducts(state),
    categories: selectCategories(state),
    selectedCategory: selectSelectedCategory(state),
    searchQuery: selectSearchQuery(state),
    cart: selectCart(state),
    totals: selectCartTotals(state),
    discount: selectDiscount(state),
    heldCount: selectHeldCarts(state).length,
    autoPrint: selectAutoPrint(state),
    table: selectTable(state),
    paymentMethod: selectPaymentMethod(state),
    keypadDisplay: selectKeypadDisplay(state),
    register: selectRegister(state),
    sales: selectSales(state),
    nextTicketNumber: selectSales(state).length + 1,
    lastReceipt: selectLastReceipt(state),
    receiptOpen: selectReceiptOpen(state),
    busy: false,
    capabilities: DEMO_CAPABILITIES,
    dispatch,
  };
}

/** The Sales view: a mounted provider's, else the demo's, else `null` (static sample). */
export function useSales(): SalesView | null {
  const live = useContext(SalesContext);
  const demo = useDemo();
  const state = demo?.state ?? null;
  const dispatch = demo?.dispatch ?? null;
  const demoView = useMemo(() => (state && dispatch && !live ? demoSalesView(state, dispatch) : null), [state, dispatch, live]);
  return live ?? demoView;
}

/** One priced line: unit price in cents, VAT rate in percent, VAT included or added. */
export interface PricedLine {
  readonly unitPriceCents: number;
  readonly quantity: number;
  /** Sold by measure: one article, whatever it weighs. */
  readonly unit?: string;
  readonly vatRate: number;
  readonly priceType: 'ttc' | 'ht';
  /** For a reward only: the product, the item it is a size of, its price without supplements. */
  readonly productId?: string;
  readonly parentId?: string | null;
  readonly ownPriceCents?: number;
  /** What a promotion takes off this line. */
  readonly offerCents?: number;
}

/** A loyalty reward: an amount (cents), a percentage, or one unit of a product for free. */
export interface TicketReward {
  readonly type: 'amount' | 'percent' | 'product';
  readonly value: number;
  readonly productId: string | null;
}

/** What a reward takes off the ticket, as the main process's `rewardCents` (sales/loyalty.cjs). */
export function rewardCents(reward: TicketReward, lines: readonly PricedLine[], remainingCents: number): number {
  let worth = 0;
  if (reward.type === 'percent') worth = Math.round((remainingCents * reward.value) / 100);
  else if (reward.type === 'amount') worth = reward.value;
  else {
    for (const line of lines) {
      if (reward.productId === null || (line.productId !== reward.productId && line.parentId !== reward.productId)) continue;
      const own = line.ownPriceCents ?? 0;
      worth = Math.max(worth, line.vatRate && line.priceType === 'ht' ? own + Math.round((own * line.vatRate) / 100) : own);
    }
  }
  return Math.max(0, Math.min(worth, remainingCents));
}

/**
 * The ticket's figures, the POS's tax rule (VAT extracted from a 'ttc' price, added to
 * an 'ht' one; the discount off the VAT-inclusive gross, the VAT shrinking in
 * proportion; a line's promotion before it, a loyalty reward off what is left, all counted
 * in `discountCents`). The SAME arithmetic as the main process's `ticketTotals`
 * (pos-template/src/electron/sales/pricing.cjs), which re-computes and checks it at
 * checkout; tests/layout-renderer pins the two together.
 */
export function ticketTotals(lines: readonly PricedLine[], discount: DemoDiscount | null, reward: TicketReward | null = null, ticketOfferCents = 0): DemoCartTotals & { readonly rewardCents?: number; readonly offerCents?: number } {
  let grossCents = 0;
  let netCents = 0;
  let vatCents = 0;
  let itemCount = 0;
  for (const line of lines) {
    const base = lineCents(line);
    let lineTotal = base;
    let lineVat = 0;
    if (line.vatRate) {
      if (line.priceType === 'ht') {
        lineVat = Math.round((base * line.vatRate) / 100);
        lineTotal = base + lineVat;
      } else {
        lineVat = Math.round((base * line.vatRate) / (100 + line.vatRate));
      }
    }
    const net = lineTotal - (line.offerCents ?? 0);
    grossCents += lineTotal;
    netCents += net;
    vatCents += line.offerCents ? Math.round((lineVat * net) / lineTotal) : lineVat;
    itemCount += articlesOf(line.quantity, line.unit);
  }
  const offerCents = grossCents - netCents + ticketOfferCents;
  const remaining = grossCents - offerCents;
  let discountCents = offerCents;
  if (discount?.type === 'percent') discountCents += Math.round((remaining * discount.value) / 100);
  if (discount?.type === 'amount') discountCents += Math.min(discount.value, remaining);
  const offered = reward ? rewardCents(reward, lines, grossCents - discountCents) : 0;
  discountCents += offered;
  const totalCents = grossCents - discountCents;
  const taxCents = netCents > 0 ? Math.round((vatCents * totalCents) / netCents) : 0;
  return { itemCount, subtotalCents: totalCents - taxCents, discountCents, taxCents, totalCents, ...(reward ? { rewardCents: offered } : {}), ...(offerCents > 0 ? { offerCents } : {}) };
}
