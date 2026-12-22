import { describe, expect, it } from 'vitest';

import { DEMO_PRODUCTS } from './demoData';
import {
  createInitialDemoState,
  demoReducer,
  selectBestSellers,
  selectCart,
  selectCartTotals,
  selectFilteredProducts,
  selectHeldCarts,
  selectInventory,
  selectKeypadDisplay,
  selectKpis,
  selectLastReceipt,
  selectLowStock,
  selectOutOfStock,
  selectProducts,
  selectReceiptOpen,
  selectRevenueSeries,
  selectSales,
  type DemoAction,
  type DemoState,
} from './demoState';

/** Runs a list of actions from a fresh state, like a live session. */
function run(...actions: DemoAction[]): DemoState {
  return actions.reduce<DemoState>((state, action) => demoReducer(state, action), createInitialDemoState());
}

/** The quantity of a product in the cart, `0` when absent. */
function quantityOf(state: DemoState, productId: string): number {
  return state.cart.find((line) => line.productId === productId)?.quantity ?? 0;
}

describe('createInitialDemoState', () => {
  it('seeds the reference day', () => {
    const state = createInitialDemoState();
    expect(state.currentPageId).toBe('dashboard');
    expect(state.products).toHaveLength(20);
    expect(state.sales).toHaveLength(5);
    expect(state.register).toEqual({
      status: 'open',
      openingFloatCents: 15000,
      cashCents: 42350,
      cardCents: 82400,
    });
  });

  it('deep-clones the seed so a session cannot mutate the module constant', () => {
    const state = createInitialDemoState();
    expect(state.products).not.toBe(DEMO_PRODUCTS);
    expect(state.products[0]).not.toBe(DEMO_PRODUCTS[0]);
  });

  it('honours an initial page id', () => {
    expect(createInitialDemoState('sales').currentPageId).toBe('sales');
  });
});

describe('demoReducer', () => {
  it('navigates with nav/goto', () => {
    const next = demoReducer(createInitialDemoState(), { type: 'nav/goto', pageId: 'sales' });
    expect(next.currentPageId).toBe('sales');
  });

  it('returns the same state when navigating to the current page', () => {
    const state = createInitialDemoState();
    expect(demoReducer(state, { type: 'nav/goto', pageId: 'dashboard' })).toBe(state);
  });

  it('restores the seed on reset while keeping the current page', () => {
    const dirty = demoReducer(createInitialDemoState(), { type: 'nav/goto', pageId: 'sales' });
    const reset = demoReducer(dirty, { type: 'demo/reset' });
    expect(reset.currentPageId).toBe('sales');
    expect(reset.sales).toHaveLength(5);
    // A fresh clone, not the same array the input held.
    expect(reset.sales).not.toBe(dirty.sales);
  });

  it('is pure — the input state is untouched', () => {
    const state = createInitialDemoState();
    demoReducer(state, { type: 'nav/goto', pageId: 'sales' });
    expect(state.currentPageId).toBe('dashboard');
  });
});

describe('demo selectors', () => {
  const state = createInitialDemoState();

  it('exposes the catalogue and its derived stock buckets', () => {
    expect(selectProducts(state)).toHaveLength(20);
    // Exactly two low (0 < stock <= threshold) and one out of stock.
    expect(state.products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold)).toHaveLength(2);
    expect(state.products.filter((p) => p.stock === 0)).toHaveLength(1);
  });

  it('lists the low-stock and out-of-stock products', () => {
    expect(selectLowStock(state).map((p) => p.id).sort()).toEqual(['p10', 'p6']);
    expect(selectOutOfStock(state).map((p) => p.id)).toEqual(['p11']);
  });

  it('reads the day KPIs exactly as the reference shows them', () => {
    const kpis = selectKpis(state);
    expect(kpis.revenueCents).toBe(124750);
    expect(kpis.orders).toBe(23);
    expect(state.baseline.revenueCents).toBe(124750);
  });

  it('reports the full KPI row', () => {
    const kpis = selectKpis(state);
    expect(kpis).toEqual({
      revenueCents: 124750,
      orders: 23,
      averageTicketCents: 5424,
      profitCents: 31280,
      clients: 19,
      lowStock: 8,
      covers: 41,
      tablesOpen: 6,
    });
  });

  it('lists five best sellers, most sold first', () => {
    const best = state.bestSellers;
    expect(selectBestSellers(state)).toHaveLength(5);
    expect(best[0]!.sold).toBe(42);
    expect(state.bestSellers[0]!.revenueCents).toBe(33600);
  });

  it('exposes the month revenue series with the reference peak', () => {
    const month = selectRevenueSeries(state, 'month');
    expect(month).toHaveLength(6);
    expect(Math.max(...month.map((point) => point.valueCents))).toBe(260000);
  });

  it('lists the five seed sales most recent first', () => {
    expect(selectSales(state).map((sale) => sale.time)).toEqual([
      '14:32',
      '14:15',
      '13:58',
      '13:45',
      '13:22',
    ]);
  });
});

describe('demo cart', () => {
  it('adds a line, then bumps its quantity on a second tap', () => {
    const once = run({ type: 'cart/add', productId: 'p1' });
    expect(selectCart(once)).toHaveLength(1);
    expect(quantityOf(once, 'p1')).toBe(1);

    const twice = demoReducer(once, { type: 'cart/add', productId: 'p1' });
    expect(selectCart(twice)).toHaveLength(1);
    expect(quantityOf(twice, 'p1')).toBe(2);
  });

  it('refuses an out-of-stock product and never changes the cart', () => {
    const next = run({ type: 'cart/add', productId: 'p11' });
    expect(selectCart(next)).toHaveLength(0);
    expect(next.notice?.code).toBe('out-of-stock');
  });

  it('refuses to sell past the stock on hand', () => {
    const three = run(
      { type: 'cart/add', productId: 'p6' },
      { type: 'cart/add', productId: 'p6' },
      { type: 'cart/add', productId: 'p6' },
    );
    expect(quantityOf(three, 'p6')).toBe(3);

    const capped = demoReducer(three, { type: 'cart/add', productId: 'p6' });
    expect(quantityOf(capped, 'p6')).toBe(3);
    expect(capped.notice?.code).toBe('stock-limit');
  });

  it('decrements and drops the line at zero', () => {
    const two = run({ type: 'cart/add', productId: 'p1' }, { type: 'cart/add', productId: 'p1' });
    const one = demoReducer(two, { type: 'cart/dec', productId: 'p1' });
    expect(quantityOf(one, 'p1')).toBe(1);
    const none = demoReducer(one, { type: 'cart/dec', productId: 'p1' });
    expect(selectCart(none)).toHaveLength(0);
  });

  it('removes and clears lines', () => {
    const two = run({ type: 'cart/add', productId: 'p1' }, { type: 'cart/add', productId: 'p9' });
    expect(selectCart(demoReducer(two, { type: 'cart/remove', productId: 'p1' }))).toHaveLength(1);
    expect(selectCart(demoReducer(two, { type: 'cart/clear' }))).toHaveLength(0);
  });
});

describe('demo cart money', () => {
  it('splits a 20% VAT out of the tax-inclusive total', () => {
    // A 22.44 gross reproduces the reference cart's 18.70 / 3.74 / 22.44 exactly.
    const seeded: DemoState = {
      ...createInitialDemoState(),
      cart: [
        { productId: 'p1', name: 'Café Espresso', emoji: '☕', unitPriceCents: 2244, quantity: 1 },
      ],
    };
    expect(selectCartTotals(seeded)).toEqual({
      itemCount: 1,
      subtotalCents: 1870,
      discountCents: 0,
      taxCents: 374,
      totalCents: 2244,
    });
  });

  it('applies a percentage discount to the total', () => {
    const cart = run({ type: 'cart/add', productId: 'p1' }, { type: 'cart/add', productId: 'p9' });
    const discounted = demoReducer(cart, {
      type: 'cart/setDiscount',
      discount: { type: 'percent', value: 10 },
    });
    // (250 + 180) = 430 gross, 10% = 43 off.
    expect(selectCartTotals(discounted).discountCents).toBe(43);
    expect(selectCartTotals(discounted).totalCents).toBe(387);
  });

  it('clamps an amount discount to the gross', () => {
    const cart = run({ type: 'cart/add', productId: 'p1' });
    const discounted = demoReducer(cart, {
      type: 'cart/setDiscount',
      discount: { type: 'amount', value: 9999 },
    });
    expect(discounted.discount).toEqual({ type: 'amount', value: 250 });
    expect(selectCartTotals(discounted).totalCents).toBe(0);
  });

  it('ignores a zero discount', () => {
    const cart = run({ type: 'cart/add', productId: 'p1' });
    const cleared = demoReducer(cart, {
      type: 'cart/setDiscount',
      discount: { type: 'percent', value: 0 },
    });
    expect(cleared.discount).toBeNull();
  });
});

describe('demo catalog filters', () => {
  it('filters by category', () => {
    const boissons = demoReducer(createInitialDemoState(), {
      type: 'catalog/setCategory',
      category: 'Boissons',
    });
    expect(selectFilteredProducts(boissons)).toHaveLength(8);
  });

  it('folds accents and case when searching', () => {
    const searched = demoReducer(createInitialDemoState(), { type: 'catalog/setSearch', query: 'the' });
    expect(selectFilteredProducts(searched).map((product) => product.id).sort()).toEqual(['p5', 'p6']);
  });

  it('combines the category and the search', () => {
    const state = run(
      { type: 'catalog/setCategory', category: 'Pâtisseries' },
      { type: 'catalog/setSearch', query: 'sal' },
    );
    expect(selectFilteredProducts(state)).toHaveLength(0);
  });
});

describe('demo held carts', () => {
  it('parks a ticket then recalls it', () => {
    const parked = demoReducer(run({ type: 'cart/add', productId: 'p1' }), { type: 'cart/hold' });
    expect(selectHeldCarts(parked)).toHaveLength(1);
    expect(selectCart(parked)).toHaveLength(0);

    const recalled = demoReducer(parked, { type: 'cart/recall' });
    expect(selectHeldCarts(recalled)).toHaveLength(0);
    expect(quantityOf(recalled, 'p1')).toBe(1);
  });

  it('refuses to recall with nothing held', () => {
    const next = demoReducer(createInitialDemoState(), { type: 'cart/recall' });
    expect(next.notice?.code).toBe('no-held');
  });

  it('refuses a hold once the cap is reached', () => {
    let state = createInitialDemoState();
    for (let i = 0; i < 5; i += 1) {
      state = demoReducer(state, { type: 'cart/add', productId: 'p1' });
      state = demoReducer(state, { type: 'cart/hold' });
    }
    expect(selectHeldCarts(state)).toHaveLength(5);

    state = demoReducer(state, { type: 'cart/add', productId: 'p1' });
    const refused = demoReducer(state, { type: 'cart/hold' });
    expect(refused.notice?.code).toBe('hold-limit');
    expect(selectHeldCarts(refused)).toHaveLength(5);
  });
});

describe('demo checkout', () => {
  it('records a sale, decrements stock and clears the cart', () => {
    const cart = run({ type: 'cart/add', productId: 'p1' }, { type: 'cart/add', productId: 'p1' });
    const paid = demoReducer(demoReducer(cart, { type: 'pay/setMethod', method: 'card' }), {
      type: 'pay/checkout',
      time: '15:00',
    });

    expect(paid.sales[0]).toEqual({ id: '#6', time: '15:00', items: 2, payment: 'card', amountCents: 500 });
    expect(paid.sales).toHaveLength(6);
    expect(selectCart(paid)).toHaveLength(0);
    expect(selectProducts(paid).find((product) => product.id === 'p1')?.stock).toBe(118);
  });

  it('adds the total to the right register bucket and the KPIs', () => {
    const paid = demoReducer(run({ type: 'cart/add', productId: 'p1' }), {
      type: 'pay/checkout',
      time: '15:00',
    });
    expect(paid.register.cashCents).toBe(42350 + 250);
    expect(paid.register.cardCents).toBe(82400);
    expect(paid.baseline.revenueCents).toBe(124750 + 250);
    expect(paid.baseline.orders).toBe(24);
    expect(paid.baseline.clients).toBe(20);
    expect(paid.baseline.profitCents).toBe(31280 + 63);
  });

  it('opens a receipt when auto-print is on, and not otherwise', () => {
    const paid = demoReducer(run({ type: 'cart/add', productId: 'p1' }), {
      type: 'pay/checkout',
      time: '15:00',
    });
    expect(selectReceiptOpen(paid)).toBe(true);
    expect(selectLastReceipt(paid)?.totalCents).toBe(250);

    const quiet = demoReducer(
      demoReducer(run({ type: 'cart/add', productId: 'p1' }), { type: 'cart/setAutoPrint', value: false }),
      { type: 'pay/checkout', time: '15:00' },
    );
    expect(selectReceiptOpen(quiet)).toBe(false);
    expect(selectLastReceipt(quiet)?.totalCents).toBe(250);
  });

  it('refuses an empty checkout', () => {
    const next = demoReducer(createInitialDemoState(), { type: 'pay/checkout', time: '15:00' });
    expect(next.notice?.code).toBe('empty-cart');
    expect(next.sales).toHaveLength(5);
  });
});

describe('demo keypad', () => {
  it('adds without float drift', () => {
    let state = createInitialDemoState();
    for (const key of ['0', '.', '1', '+', '0', '.', '2', '='] as const) {
      state = demoReducer(state, { type: 'keypad/press', key });
    }
    expect(selectKeypadDisplay(state).text).toBe('0.30');
  });

  it('flags a division by zero', () => {
    let state = createInitialDemoState();
    for (const key of ['8', '÷', '0', '='] as const) {
      state = demoReducer(state, { type: 'keypad/press', key });
    }
    expect(selectKeypadDisplay(state).error).toBe(true);
  });

  it('recovers from an error with the next key', () => {
    let state = createInitialDemoState();
    for (const key of ['8', '÷', '0', '=', '5'] as const) {
      state = demoReducer(state, { type: 'keypad/press', key });
    }
    expect(selectKeypadDisplay(state)).toEqual({ error: false, text: '5' });
  });

  it('rejects a second decimal point', () => {
    let state = createInitialDemoState();
    for (const key of ['1', '.', '5', '.', '2'] as const) {
      state = demoReducer(state, { type: 'keypad/press', key });
    }
    expect(selectKeypadDisplay(state).text).toBe('1.52');
  });
});

describe('demo inventory', () => {
  it('resolves the reference inventory totals from the seed plus the offsets', () => {
    const inventory = selectInventory(createInitialDemoState());
    expect(inventory.totalProducts).toBe(156);
    expect(inventory.valueCents).toBe(1842000);
    expect(inventory.lowStock).toBe(8);
    expect(selectOutOfStock(createInitialDemoState())).toHaveLength(1);
    expect(selectInventory(createInitialDemoState()).outOfStock).toBe(3);
  });

  it('moves the value and the buckets when stock changes', () => {
    const next = demoReducer(createInitialDemoState(), {
      type: 'stock/set',
      productId: 'p1',
      quantity: 5,
    });
    // p1 (price 250) drops from 120 to 5 units: 115 × 250 off the shelf value.
    expect(selectInventory(next).valueCents).toBe(1842000 - 115 * 250);
    // The summary's low bucket counts p1 as well as the two seeded ones.
    expect(selectInventory(next).lowStock).toBe(9);
  });

  it('moves a product out of stock and back with adjust', () => {
    const emptied = demoReducer(createInitialDemoState(), {
      type: 'stock/adjust',
      productId: 'p6',
      delta: -3,
    });
    expect(emptied.products.find((p) => p.id === 'p6')?.stock).toBe(0);
    expect(selectOutOfStock(emptied)).toHaveLength(2);

    const refilled = demoReducer(emptied, { type: 'stock/restock', productId: 'p6' });
    // p6's low-stock threshold is 15, so a restock rests at 4x that.
    expect(refilled.products.find((p) => p.id === 'p6')?.stock).toBe(60);
  });

  it('refuses a negative or fractional stock with a notice', () => {
    const negative = demoReducer(createInitialDemoState(), {
      type: 'stock/set',
      productId: 'p1',
      quantity: -1,
    });
    expect(negative.notice?.code).toBe('invalid-quantity');
    expect(negative.products.find((p) => p.id === 'p1')?.stock).toBe(120);

    const fractional = demoReducer(createInitialDemoState(), {
      type: 'stock/set',
      productId: 'p1',
      quantity: 1.5,
    });
    expect(fractional.notice?.code).toBe('invalid-quantity');
  });

  it('refuses an adjust below zero and a bad threshold', () => {
    const below = demoReducer(createInitialDemoState(), {
      type: 'stock/adjust',
      productId: 'p1',
      delta: -121,
    });
    expect(below.notice?.code).toBe('invalid-quantity');

    const badThreshold = demoReducer(createInitialDemoState(), {
      type: 'product/setThreshold',
      productId: 'p6',
      threshold: -2,
    });
    expect(badThreshold.notice?.code).toBe('invalid-quantity');

    const moved = demoReducer(createInitialDemoState(), {
      type: 'product/setThreshold',
      productId: 'p6',
      threshold: 0,
    });
    // p6 (stock 3) is no longer low once its threshold is 0.
    expect(selectLowStock(moved).map((p) => p.id)).not.toContain('p6');
  });

  it('accepts the stock boundaries 0 and 9999 and refuses past them', () => {
    const seed = createInitialDemoState();

    const zero = demoReducer(seed, { type: 'stock/set', productId: 'p1', quantity: 0 });
    expect(zero.notice).toBeNull();
    expect(zero.products.find((p) => p.id === 'p1')?.stock).toBe(0);

    const maximum = demoReducer(seed, { type: 'stock/set', productId: 'p1', quantity: 9999 });
    expect(maximum.notice).toBeNull();
    expect(maximum.products.find((p) => p.id === 'p1')?.stock).toBe(9999);

    const above = demoReducer(seed, { type: 'stock/set', productId: 'p1', quantity: 10000 });
    expect(above.notice?.code).toBe('invalid-quantity');
    expect(above.products.find((p) => p.id === 'p1')?.stock).toBe(120);

    const negative = demoReducer(seed, { type: 'stock/set', productId: 'p1', quantity: -1 });
    expect(negative.notice?.code).toBe('invalid-quantity');

    const fractional = demoReducer(seed, { type: 'stock/set', productId: 'p1', quantity: 1.5 });
    expect(fractional.notice?.code).toBe('invalid-quantity');
  });

  it('refuses an adjust whose RESULT exceeds 9999, but allows one landing on it', () => {
    const seed = createInitialDemoState();
    const toCeiling = demoReducer(seed, { type: 'stock/adjust', productId: 'p1', delta: 9879 });
    expect(toCeiling.notice).toBeNull();
    expect(toCeiling.products.find((p) => p.id === 'p1')?.stock).toBe(9999);

    const pastCeiling = demoReducer(seed, { type: 'stock/adjust', productId: 'p1', delta: 9880 });
    expect(pastCeiling.notice?.code).toBe('invalid-quantity');
    expect(pastCeiling.products.find((p) => p.id === 'p1')?.stock).toBe(120);
  });

  it('enforces the same ceiling on a restock and on a threshold', () => {
    const seed = createInitialDemoState();
    // p6's threshold is 15, so a restock rests at 60 — well inside the ceiling.
    const restocked = demoReducer(seed, { type: 'stock/restock', productId: 'p6' });
    expect(restocked.notice).toBeNull();

    // A threshold whose restock would overshoot (2500 × 4 = 10 000) is refused.
    const raised = demoReducer(seed, { type: 'product/setThreshold', productId: 'p6', threshold: 2500 });
    expect(raised.notice).toBeNull();
    const overshoot = demoReducer(raised, { type: 'stock/restock', productId: 'p6' });
    expect(overshoot.notice?.code).toBe('invalid-quantity');
    expect(overshoot.products.find((p) => p.id === 'p6')?.stock).toBe(3);

    // The threshold itself cannot leave the range either.
    const tooBig = demoReducer(seed, { type: 'product/setThreshold', productId: 'p6', threshold: 10000 });
    expect(tooBig.notice?.code).toBe('invalid-quantity');
    const fractional = demoReducer(seed, { type: 'product/setThreshold', productId: 'p6', threshold: 1.5 });
    expect(fractional.notice?.code).toBe('invalid-quantity');
  });
});

