// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `renderMatrix.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import i18n from 'i18next';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { Cart } from './Cart';
import { CategoryBar } from './CategoryBar';
import { PaymentPad } from './PaymentPad';
import { ProductGrid } from './ProductGrid';
import { SearchBarcode } from './SearchBarcode';
import { MOCK_CATEGORIES, MOCK_PRODUCTS } from './mockData';
import {
  PAYMENT_PAD_KEY_GAP_PX,
  PAYMENT_PAD_KEY_MAX_PX,
  PAYMENT_PAD_KEY_MIN_PX,
  PAYMENT_PAD_QUICK_ACTIONS_MIN_PX,
  keyHeightFor,
  quickActionsFit,
} from './paymentPadLayout';
import { PRODUCT_CARD_HEIGHT_PX, PRODUCT_GRID_GAP_PX, gridRowsThatFit } from './productGridLayout';

/**
 * The Sales-column widgets: `payment-pad`, `search-barcode`, `category-bar`,
 * `product-grid` and `cart`.
 *
 * Three things are pinned here that the render matrix cannot see:
 *   1. The pure layout maths (`quickActionsFit`, `keyHeightFor`, `gridRowsThatFit`)
 *      tested directly, so the degradation rule is asserted as arithmetic.
 *   2. The measured-box behaviour — jsdom has no layout engine, so the observer is
 *      stubbed and driven explicitly, which proves the widgets react to a real
 *      measurement rather than only to their first paint.
 *   3. Accessibility + hostile props: every card is a named landmark, and a
 *      title/status shaped like HTML stays inert text.
 */

beforeAll(() => {
  registerBuilderI18n();
});

const originalResizeObserver = globalThis.ResizeObserver;

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
  globalThis.ResizeObserver = originalResizeObserver;
});

type Observer = { callback: ResizeObserverCallback; elements: Set<Element> };

let observers: Observer[] = [];

beforeEach(() => {
  observers = [];
  globalThis.ResizeObserver = class {
    callback: ResizeObserverCallback;
    elements = new Set<Element>();
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
      observers.push(this);
    }
    observe(element: Element): void {
      this.elements.add(element);
    }
    unobserve(element: Element): void {
      this.elements.delete(element);
    }
    disconnect(): void {}
  } as unknown as typeof globalThis.ResizeObserver;
});

/** Fires a width+height measurement at one specific observed element. */
function emitBox(target: Element, width: number, height: number): void {
  const entry = {
    target,
    contentRect: { width, height },
    contentBoxSize: [{ inlineSize: width, blockSize: height }],
  } as unknown as ResizeObserverEntry;
  act(() => {
    for (const observer of observers) {
      if (observer.elements.has(target)) {
        observer.callback([entry], observer as unknown as ResizeObserver);
      }
    }
  });
}

describe('paymentPadLayout unit tests', () => {
  it('keeps the min/max key heights ordered around the reference 44px', () => {
    expect(PAYMENT_PAD_KEY_MIN_PX).toBeLessThan(PAYMENT_PAD_KEY_MAX_PX);
    expect(PAYMENT_PAD_KEY_MAX_PX).toBe(44);
    expect(PAYMENT_PAD_KEY_MIN_PX).toBe(36);
  });

  it('quickActionsFit keeps an unmeasured box and drops a too-short one', () => {
    // Unmeasured (jsdom, first paint): the designed full card.
    expect(quickActionsFit(0)).toBe(true);
    expect(quickActionsFit(-1)).toBe(true);
    expect(quickActionsFit(Number.NaN)).toBe(true);
    // Just under the threshold the block is the first thing dropped.
    expect(quickActionsFit(PAYMENT_PAD_QUICK_ACTIONS_MIN_PX - 1)).toBe(false);
    expect(quickActionsFit(PAYMENT_PAD_QUICK_ACTIONS_MIN_PX)).toBe(true);
    expect(quickActionsFit(1000)).toBe(true);
  });

  it('keyHeightFor returns the reference height when unmeasured', () => {
    expect(keyHeightFor(0)).toBe(PAYMENT_PAD_KEY_MAX_PX);
    expect(keyHeightFor(-1)).toBe(PAYMENT_PAD_KEY_MAX_PX);
    expect(keyHeightFor(Number.NaN)).toBe(PAYMENT_PAD_KEY_MAX_PX);
    expect(keyHeightFor(500, 0)).toBe(PAYMENT_PAD_KEY_MAX_PX);
  });

  it('keyHeightFor clamps to [min, max] and floors to a whole pixel', () => {
    // Plenty of room: never past the reference 44px.
    expect(keyHeightFor(10_000)).toBe(PAYMENT_PAD_KEY_MAX_PX);
    // Exact fit for four 44px keys and the three gaps.
    expect(keyHeightFor(4 * 44 + 3 * PAYMENT_PAD_KEY_GAP_PX)).toBe(44);
    // Exact fit for four 36px keys.
    expect(keyHeightFor(4 * 36 + 3 * PAYMENT_PAD_KEY_GAP_PX)).toBe(36);
    // Below the touch floor: clipped to 36, never smaller.
    expect(keyHeightFor(150)).toBe(PAYMENT_PAD_KEY_MIN_PX);
    // Fractional space is floored, not rounded up into an overlapping key.
    expect(keyHeightFor(4 * 40 + 3 * PAYMENT_PAD_KEY_GAP_PX + 3)).toBe(40);
  });
});

describe('gridRowsThatFit unit tests', () => {
  const ROW = PRODUCT_CARD_HEIGHT_PX;
  const GAP = PRODUCT_GRID_GAP_PX;

  it('treats an unmeasured box as "render everything"', () => {
    expect(gridRowsThatFit(0)).toBe(Number.POSITIVE_INFINITY);
    expect(gridRowsThatFit(-1)).toBe(Number.POSITIVE_INFINITY);
    expect(gridRowsThatFit(Number.NaN)).toBe(Number.POSITIVE_INFINITY);
  });

  it('treats a bogus row height the same way, so a bad constant cannot empty the grid', () => {
    expect(gridRowsThatFit(500, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(gridRowsThatFit(500, Number.NaN)).toBe(Number.POSITIVE_INFINITY);
  });

  it('fits whole rows and never slices a partial one', () => {
    expect(gridRowsThatFit(ROW, ROW, GAP)).toBe(1);
    expect(gridRowsThatFit(ROW + GAP + ROW, ROW, GAP)).toBe(2);
    expect(gridRowsThatFit(ROW + GAP + ROW + (ROW - 1), ROW, GAP)).toBe(2);
    expect(gridRowsThatFit(2 * ROW + GAP + 1, ROW, GAP)).toBe(2);
  });

  it('still shows at least one row in a short box', () => {
    expect(gridRowsThatFit(1, ROW, GAP)).toBe(1);
  });
});

describe('sales widgets expose a named landmark', () => {
  const cases: ReadonlyArray<readonly [string, () => unknown]> = [
    [
      'paymentPad',
      () => (
        <PaymentPad columns={2} showTotal title="" quickActions showOperators />
      ),
    ],
    ['searchBarcode', () => <SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />],
    ['categoryBar', () => <CategoryBar showGlyphs maxItems={5} />],
    [
      'productGrid',
      () => (
        <ProductGrid columns={3} showPrices showGlyphs showOutOfStock currency="EUR" currencyPosition="before" />
      ),
    ],
    [
      'cart',
      () => (
        <Cart
          showTotals
          showGlyphs
          showEmptyState={false}
          showAutoPrint
          currency="EUR"
          currencyPosition="before"
        />
      ),
    ],
  ];

  it.each(cases)('names the %s card', (name, renderWidget) => {
    const { container } = render(renderWidget() as React.ReactElement);
    expect(container.firstElementChild?.getAttribute('aria-label')).toBe(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.${name}.name`),
    );
  });
});

describe('payment-pad: composition and degradation', () => {
  function renderPad(overrides: Partial<React.ComponentProps<typeof PaymentPad>> = {}) {
    return render(
      <PaymentPad
        columns={2}
        showTotal
        title=""
        quickActions
        showOperators
        {...overrides}
      />,
    );
  }

  it('draws the quick actions, display and operator row by default', () => {
    renderPad();
    expect(screen.getByTestId('payment-pad-quick-actions')).toBeInTheDocument();
    expect(screen.getByTestId('payment-pad-display')).toBeInTheDocument();
    expect(screen.getByTestId('payment-pad-operators')).toBeInTheDocument();
  });

  it('honours quickActions / showOperators / showTotal off', () => {
    renderPad({ quickActions: false });
    expect(screen.queryByTestId('payment-pad-quick-actions')).toBeNull();
    cleanup();

    renderPad({ showOperators: false });
    expect(screen.queryByTestId('payment-pad-operators')).toBeNull();
    cleanup();

    renderPad({ showTotal: false });
    expect(screen.queryByTestId('payment-pad-display')).toBeNull();
  });

  it('uses the title override but falls back to the locale heading', () => {
    const named = renderPad({ title: 'Pavé caisse' });
    expect(named.container.textContent).toContain('Pavé caisse');
    cleanup();

    const fallback = renderPad({ title: '' });
    expect(fallback.container.textContent).toContain(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.paymentPad.title`),
    );
  });

  it('drops the quick actions first when the measured card is short, then restores them', () => {
    const { container } = renderPad();
    const root = container.firstElementChild!;
    expect(screen.getByTestId('payment-pad-quick-actions')).toBeInTheDocument();

    emitBox(root, 260, PAYMENT_PAD_QUICK_ACTIONS_MIN_PX - 1);
    expect(screen.queryByTestId('payment-pad-quick-actions')).toBeNull();
    // The display and digits are what settle a ticket: they survive.
    expect(screen.getByTestId('payment-pad-display')).toBeInTheDocument();

    emitBox(root, 260, 800);
    expect(screen.getByTestId('payment-pad-quick-actions')).toBeInTheDocument();
  });

  it('shrinks the keys toward the 36px floor as the keypad measure shrinks', () => {
    const { container } = renderPad();
    const root = container.firstElementChild!;
    // The keypad is the second observed element (the root is the first).
    const keypad = [...(observers.find((o) => o.elements.has(root))?.elements ?? [])].length
      ? [...observers.flatMap((o) => [...o.elements])].find((el) => el !== root)
      : undefined;
    expect(keypad).toBeDefined();

    expect(screen.getByText('7').getAttribute('style')).toContain('min-height: 44px');
    emitBox(keypad!, 260, 150);
    expect(screen.getByText('7').getAttribute('style')).toContain('min-height: 36px');
  });
});

describe('search-barcode: status chip', () => {
  it('shows the till-open chip by default and hides it when asked', () => {
    const { unmount } = render(
      <SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />,
    );
    expect(screen.getByTestId('search-status-chip')).toBeInTheDocument();
    expect(screen.getByTestId('search-status-chip').textContent).toContain(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.searchBarcode.status`),
    );
    unmount();

    render(<SearchBarcode placeholder="" showScanButton statusChip={false} statusLabel="" />);
    expect(screen.queryByTestId('search-status-chip')).toBeNull();
  });

  it('uses the statusLabel override', () => {
    render(<SearchBarcode placeholder="" showScanButton statusChip statusLabel="Caisse fermée" />);
    expect(screen.getByTestId('search-status-chip').textContent).toContain('Caisse fermée');
  });

  it('keeps the form non-interactive (aria-disabled, no focusable control)', () => {
    const { container } = render(<SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />);
    const form = container.querySelector('form');
    expect(form).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('category-bar: active pill', () => {
  it('marks the first pill active and the rest inactive', () => {
    render(<CategoryBar showGlyphs maxItems={MOCK_CATEGORIES.length} />);
    const pills = screen.getAllByText((_, el) => el?.getAttribute('data-active') !== null);
    // The active flag rides the pill spans; the first is active.
    expect(pills[0]?.getAttribute('data-active')).toBe('true');
    expect(pills.slice(1).every((pill) => pill.getAttribute('data-active') === 'false')).toBe(true);
  });

  it('drops the glyphs when showGlyphs is off, and caps the count at maxItems', () => {
    const without = render(<CategoryBar showGlyphs={false} maxItems={3} />);
    expect(without.container.textContent).not.toContain(MOCK_CATEGORIES[0]!.glyph);
    cleanup();

    const capped = render(<CategoryBar showGlyphs maxItems={2} />);
    const active = capped.container.querySelectorAll('[data-active]');
    expect(active).toHaveLength(2);
  });
});

describe('product-grid: measured rows and formatting', () => {
  function renderGrid(props: Partial<React.ComponentProps<typeof ProductGrid>> = {}) {
    return render(
      <ProductGrid
        columns={3}
        showPrices
        showGlyphs
        showOutOfStock
        currency="EUR"
        currencyPosition="before"
        {...props}
      />,
    );
  }

  it('renders every product when unmeasured', () => {
    renderGrid();
    expect(screen.getAllByRole('article')).toHaveLength(MOCK_PRODUCTS.length);
  });

  it('culls to whole rows when the measured height cannot hold them all', () => {
    const { container } = renderGrid();
    const root = container.firstElementChild!;
    // 200px fits two 96px cards + one gap; three requested columns → 6 cards.
    emitBox(root, 640, 2 * PRODUCT_CARD_HEIGHT_PX + PRODUCT_GRID_GAP_PX);
    expect(root.getAttribute('data-pb-columns')).toBe('3');
    expect(screen.getAllByRole('article')).toHaveLength(6);
  });

  it('formats the price with the brand currency, before or after', () => {
    const before = renderGrid();
    expect(before.container.textContent).toContain('€2.50');
    cleanup();

    const after = renderGrid({ currency: '€', currencyPosition: 'after' });
    expect(after.container.textContent).toContain('2.50 €');
  });

  it('hides out-of-stock products when asked', () => {
    const { container } = renderGrid({ showOutOfStock: false });
    const out = MOCK_PRODUCTS.filter((p) => !p.inStock);
    expect(out.length).toBeGreaterThan(0);
    for (const product of out) {
      expect(container.textContent).not.toContain(product.name);
    }
  });
});

describe('cart: empty state, actions and formatting', () => {
  function renderCart(overrides: Partial<React.ComponentProps<typeof Cart>> = {}) {
    return render(
      <Cart
        showTotals
        showGlyphs
        showEmptyState={false}
        showAutoPrint
        currency="EUR"
        currencyPosition="before"
        {...overrides}
      />,
    );
  }

  it('shows the sample lines, totals, auto-print and the two actions by default', () => {
    const { container } = renderCart();
    expect(screen.queryByTestId('cart-empty')).toBeNull();
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.subtotal`));
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.autoPrint`));
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.pay`));
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.clear`));
  });

  it('swaps the lines for the empty state when showEmptyState is on', () => {
    const { container } = renderCart({ showEmptyState: true });
    expect(screen.getByTestId('cart-empty')).toBeInTheDocument();
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.empty`));
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.emptyHint`));
    // The bottom block (TOTAL + actions) never disappears with the lines.
    expect(container.textContent).toContain(i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.pay`));
  });

  it('drops the totals and the auto-print row on request', () => {
    const noTotals = renderCart({ showTotals: false });
    expect(noTotals.container.textContent).not.toContain(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.subtotal`),
    );
    cleanup();

    const noPrint = renderCart({ showAutoPrint: false });
    expect(noPrint.container.textContent).not.toContain(
      i18n.t(`${POS_BUILDER_NAMESPACE}:widgets.cart.autoPrint`),
    );
  });

  it('formats the TOTAL bar with the brand currency', () => {
    const before = renderCart();
    expect(before.container.textContent).toContain('€22.44');
    cleanup();

    const after = renderCart({ currency: '€', currencyPosition: 'after' });
    expect(after.container.textContent).toContain('22.44 €');
  });
});

describe('sales widgets resist hostile text props', () => {
  const HOSTILE = '<img src=x onerror="alert(1)">';
  const RTL = 'مرحبا بالعالم';
  const EMOJI = '🍕🥖☕';

  it('renders an HTML-shaped pad title as inert text', () => {
    const { container } = render(
      <PaymentPad columns={2} showTotal title={HOSTILE} quickActions showOperators />,
    );
    expect(container.textContent).toContain(HOSTILE);
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders an HTML-shaped status label as inert text', () => {
    const { container } = render(
      <SearchBarcode placeholder={HOSTILE} showScanButton statusChip statusLabel={HOSTILE} />,
    );
    expect(container.textContent).toContain(HOSTILE);
    expect(container.querySelector('img')).toBeNull();
  });

  it('survives RTL and emoji strings in the pad title and status label', () => {
    for (const value of [RTL, EMOJI]) {
      const pad = render(<PaymentPad columns={2} showTotal title={value} quickActions showOperators />);
      expect(pad.container.textContent).toContain(value);
      pad.unmount();

      const search = render(
        <SearchBarcode placeholder={value} showScanButton statusChip statusLabel={value} />,
      );
      expect(search.container.textContent).toContain(value);
      search.unmount();
    }
  });
});
