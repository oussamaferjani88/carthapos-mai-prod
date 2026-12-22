// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `salesWidgets.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import type { ReactNode } from 'react';

import { POS_BUILDER_NAMESPACE, registerBuilderI18n, resetBuilderI18nForTests } from '../i18n/register';
import { DemoProvider } from '../demo/DemoProvider';
import { useDemoState } from '../demo/demoContext';
import { selectCartTotals } from '../demo/demoState';
import { BuilderProvider } from '../store/BuilderProvider';
import { useBuilderState } from '../store/builderContext';
import { createEmptyDocument } from '../test/fixtures';
import { Cart } from './Cart';
import { CategoryBar } from './CategoryBar';
import { PaymentPad } from './PaymentPad';
import { ProductGrid } from './ProductGrid';
import { SearchBarcode } from './SearchBarcode';

/**
 * The preview-only wiring of the Sales widgets.
 *
 * These tests mount a `DemoProvider` (what `BuilderDeviceFrame` does in preview)
 * and drive the widgets with real DOM events. They pin the contract the editor
 * must never break: a click reaches the demo reducer, and the reducer — not the
 * widget — is the single source of truth. The static editor paths are covered by
 * `salesWidgets.test.tsx`, which mounts no provider.
 */

beforeAll(() => {
  registerBuilderI18n();
});

afterEach(() => {
  resetBuilderI18nForTests();
  cleanup();
});

const t = (key: string): string => i18n.t(key, { ns: POS_BUILDER_NAMESPACE });

/** Reads the demo state so a test can assert what an interaction actually did. */
function DemoProbe() {
  const state = useDemoState();
  return (
    <>
      <span data-testid="probe-items">{state.cart.reduce((count, line) => count + line.quantity, 0)}</span>
      <span data-testid="probe-sales">{state.sales.length}</span>
      <span data-testid="probe-receipt">{String(state.receiptOpen)}</span>
      <span data-testid="probe-total">{selectCartTotals(state).totalCents}</span>
      <span data-testid="probe-notice">{state.notice?.code ?? ''}</span>
    </>
  );
}

/** Reads the builder document's dirty flag: a sale must never be an edit. */
function DirtyProbe() {
  return <span data-testid="probe-dirty">{String(useBuilderState().ui.dirty)}</span>;
}

function renderDemo(children: ReactNode) {
  return render(
    <DemoProvider initialPageId="sales">
      <DemoProbe />
      {children}
    </DemoProvider>,
  );
}

const grid = <ProductGrid columns={4} showPrices showGlyphs showOutOfStock />;

function cardCount(): number {
  return screen.queryAllByTestId(/^product-card-/).length;
}

describe('category-bar drives the preview catalogue', () => {
  it('filters the grid to the tapped category', () => {
    renderDemo(
      <>
        <CategoryBar showGlyphs maxItems={5} />
        {grid}
      </>,
    );
    expect(cardCount()).toBe(20);

    fireEvent.click(screen.getByTestId('category-pill-Boissons'));

    expect(screen.getByTestId('category-pill-Boissons')).toHaveAttribute('data-active', 'true');
    expect(cardCount()).toBe(8);
  });
});

describe('search-barcode drives the preview catalogue', () => {
  it('filters as the operator types, folding accents', () => {
    renderDemo(
      <>
        <SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />
        {grid}
      </>,
    );

    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'the' } });

    // "Thé Vert" and "Thé Noir": the accent is folded, the case ignored.
    expect(cardCount()).toBe(2);
  });
});

describe('product-grid sells', () => {
  it('adds a unit per tap', () => {
    renderDemo(grid);

    fireEvent.click(screen.getByTestId('product-card-p1'));
    expect(screen.getByTestId('probe-items').textContent).toBe('1');

    fireEvent.click(screen.getByTestId('product-card-p1'));
    expect(screen.getByTestId('probe-items').textContent).toBe('2');
  });

  it('never sells an out-of-stock product', () => {
    renderDemo(grid);

    // The card is inert and announces the rupture, so tapping it changes nothing.
    expect(screen.getByTestId('product-card-p11')).toHaveAttribute('data-in-stock', 'false');
    fireEvent.click(screen.getByTestId('product-card-p11'));

    expect(screen.getByTestId('probe-items').textContent).toBe('0');
    expect(screen.getByTestId('probe-notice').textContent).toBe('');
  });

  it('tags a low-stock product', () => {
    renderDemo(grid);
    expect(screen.getByTestId('product-low-stock-p6')).toBeTruthy();
  });
});

describe('cart settles the ticket', () => {
  const cart = (
    <Cart
      showTotals
      showGlyphs
      showEmptyState
      showAutoPrint
      currency="EUR"
      currencyPosition="before"
    />
  );

  it('steps the quantity and removes a line', () => {
    renderDemo(
      <>
        {grid}
        {cart}
      </>,
    );
    fireEvent.click(screen.getByTestId('product-card-p1'));

    const line = screen.getByTestId('cart-line-p1');
    fireEvent.click(within(line).getByLabelText(t('widgets.cart.increase')));
    expect(screen.getByTestId('probe-items').textContent).toBe('2');

    fireEvent.click(within(line).getByLabelText(t('widgets.cart.decrease')));
    expect(screen.getByTestId('probe-items').textContent).toBe('1');

    fireEvent.click(screen.getByTestId('cart-remove-p1'));
    expect(screen.queryByTestId('cart-line-p1')).toBeNull();
    expect(screen.getByTestId('cart-empty')).toBeTruthy();
  });

  it('checks out, opens the receipt and empties the cart', () => {
    renderDemo(
      <>
        {grid}
        {cart}
      </>,
    );
    fireEvent.click(screen.getByTestId('product-card-p1'));
    expect(screen.getByTestId('probe-total').textContent).toBe('250');

    fireEvent.click(screen.getByTestId('cart-pay'));

    expect(screen.getByTestId('probe-sales').textContent).toBe('6');
    expect(screen.getByTestId('probe-receipt').textContent).toBe('true');
    expect(screen.getByTestId('probe-items').textContent).toBe('0');
    expect(screen.getByTestId('cart-empty')).toBeTruthy();
  });

  it('parks a ticket and recalls it', () => {
    renderDemo(
      <>
        {grid}
        {cart}
      </>,
    );
    fireEvent.click(screen.getByTestId('product-card-p1'));

    fireEvent.click(screen.getByTestId('cart-waiting'));
    expect(screen.getByTestId('cart-held-count').textContent).toBe('1');
    expect(screen.getByTestId('cart-empty')).toBeTruthy();

    fireEvent.click(screen.getByTestId('cart-waiting'));
    expect(screen.getByTestId('cart-line-p1')).toBeTruthy();
  });

  it('never dirties the builder document', () => {
    render(
      <BuilderProvider document={createEmptyDocument()}>
        <DemoProvider initialPageId="sales">
          <DemoProbe />
          <DirtyProbe />
          {grid}
          {cart}
        </DemoProvider>
      </BuilderProvider>,
    );
    expect(screen.getByTestId('probe-dirty').textContent).toBe('false');

    fireEvent.click(screen.getByTestId('product-card-p1'));
    fireEvent.click(screen.getByTestId('cart-pay'));

    expect(screen.getByTestId('probe-sales').textContent).toBe('6');
    expect(screen.getByTestId('probe-dirty').textContent).toBe('false');
  });
});

describe('payment-pad keypad', () => {
  it('enters a number through the live keys', () => {
    renderDemo(
      <PaymentPad columns={2} showTotal title="" quickActions showOperators />,
    );

    fireEvent.click(screen.getByTestId('payment-pad-key-1'));
    fireEvent.click(screen.getByTestId('payment-pad-key-.'));
    fireEvent.click(screen.getByTestId('payment-pad-key-5'));

    expect(screen.getByTestId('payment-pad-display').textContent).toBe('1.5');
  });

  it('flags a division by zero on the display', () => {
    renderDemo(
      <PaymentPad columns={2} showTotal title="" quickActions showOperators />,
    );

    fireEvent.click(screen.getByTestId('payment-pad-key-8'));
    fireEvent.click(screen.getByTestId('payment-pad-key-÷'));
    fireEvent.click(screen.getByTestId('payment-pad-key-0'));
    // Pressing the next operator settles `8 ÷ 0`, which is refused on the display.
    fireEvent.click(screen.getByTestId('payment-pad-key-+'));

    expect(screen.getByTestId('payment-pad-display').textContent).toBe(t('widgets.paymentPad.error'));
  });
});

describe('sales widgets are safe without a demo', () => {
  it('renders every widget with no provider, on its static sample', () => {
    render(
      <>
        <CategoryBar showGlyphs maxItems={5} />
        <SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />
        <ProductGrid columns={4} showPrices showGlyphs showOutOfStock />
        <Cart showTotals showGlyphs showEmptyState={false} showAutoPrint currency="EUR" currencyPosition="before" />
        <PaymentPad columns={2} showTotal title="" quickActions showOperators />
      </>,
    );

    // Nothing interactive is drawn: the editor canvas stays a picture.
    expect(screen.queryByTestId('search-input')).toBeNull();
    expect(screen.queryByTestId('cart-pay')).toBeNull();
    expect(screen.queryByTestId('payment-pad-key-1')).toBeNull();
    expect(screen.getByTestId('product-grid')).toBeTruthy();
  });
});

describe('sales widgets leak no raw i18n keys', () => {
  it('renders only translated copy in preview', () => {
    const { container } = renderDemo(
      <>
        <CategoryBar showGlyphs maxItems={5} />
        <SearchBarcode placeholder="" showScanButton statusChip statusLabel="" />
        {grid}
        <Cart showTotals showGlyphs showEmptyState showAutoPrint currency="EUR" currencyPosition="before" />
        <PaymentPad columns={2} showTotal title="" quickActions showOperators />
      </>,
    );

    const text = container.textContent ?? '';
    expect(text).not.toContain('widgets.');
    expect(text).not.toContain('demo.');
    expect(text).not.toContain('chrome.');
  });
});
