// The real app i18n config first, so `useTranslation` binds exactly as it does
// in the running app. Same reason as `renderMatrix.test.tsx`.
import '@/i18n/config';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { act } from 'react';

import { DEFAULT_GUTTER_PX } from './tokens';
import { ProductGrid } from './ProductGrid';
import {
  PRODUCT_CARD_MIN_WIDTH_PX,
  PRODUCT_GRID_GAP_PX,
  PRODUCT_GRID_MAX_COLUMNS,
  columnsForWidth,
} from './productGridLayout';

/**
 * `ProductGrid` reflows its column count from its OWN measured width.
 *
 * Phase 4 shipped a fixed `repeat(${columns}, …)` template under a comment
 * claiming `auto-fill`, so six requested columns in a narrow box produced six
 * unreadable 60px cards. These tests pin the fix at three widths — the narrowest
 * box that can hold one card, a default box, and a box wide enough for the
 * maximum — plus the rule that the measured width is a cap and never a floor.
 *
 * jsdom has no layout engine, so `getBoundingClientRect` returns 0. The observer
 * is therefore stubbed and driven explicitly, which is also what proves the
 * component reacts to a RESIZE rather than only to its first paint.
 */

/** Captures every `observe`d element so a width change can be simulated. */
type Observer = { callback: ResizeObserverCallback; elements: Set<Element>; disconnect: () => void };

let observers: Observer[] = [];
let originalResizeObserver: typeof globalThis.ResizeObserver;

beforeEach(() => {
  observers = [];
  originalResizeObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    callback: ResizeObserverCallback;
    elements = new Set<Element>();
    disconnect = vi.fn();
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
  } as unknown as typeof globalThis.ResizeObserver;
});

afterEach(() => {
  cleanup();
  observers = [];
  globalThis.ResizeObserver = originalResizeObserver;
});

/** Emits a `contentRect` for every registered observer. */
function emitWidth(width: number): void {
  const entry = {
    target: observers[0]?.elements.values().next().value,
    contentRect: { width },
    contentBoxSize: [{ inlineSize: width }],
  } as unknown as ResizeObserverEntry;
  act(() => {
    for (const observer of observers) {
      observer.callback([entry], observer as unknown as ResizeObserver);
    }
  });
}

function renderGrid(columns = PRODUCT_GRID_MAX_COLUMNS) {
  return render(
    <ProductGrid columns={columns} showPrices showGlyphs showOutOfStock />,
  );
}

function resolvedColumns(): number {
  return Number(screen.getByTestId('product-grid').getAttribute('data-pb-columns'));
}

describe('columnsForWidth', () => {
  it('returns 1 for a box narrower than one card, never 0', () => {
    // A 1-column grid is the honest answer: returning 0 would emit
    // `repeat(0, …)`, which the browser treats as an invalid track list.
    expect(columnsForWidth(1)).toBe(1);
    expect(columnsForWidth(PRODUCT_CARD_MIN_WIDTH_PX - 1)).toBe(1);
    expect(columnsForWidth(0)).toBe(1);
    expect(columnsForWidth(Number.NaN)).toBe(1);
  });

  it('fits two cards exactly when the box accounts for the single gap', () => {
    const exact = 2 * PRODUCT_CARD_MIN_WIDTH_PX + PRODUCT_GRID_GAP_PX;
    expect(columnsForWidth(exact)).toBe(2);
    expect(columnsForWidth(exact - 1)).toBe(1);
  });

  it('caps at the registry ceiling however wide the box is', () => {
    expect(columnsForWidth(10_000)).toBe(PRODUCT_GRID_MAX_COLUMNS);
  });

  it('honours explicit overrides', () => {
    expect(columnsForWidth(600, { minCardWidthPx: 100, gapPx: 0, maxColumns: 2 })).toBe(2);
  });
});

describe('ProductGrid column reflow', () => {
  it('keeps the CSS gap and the column maths on the same number', () => {
    // If these drift, the JS predicts a column count the stylesheet does not
    // render, and the card width stops being what `columnsForWidth` assumed.
    expect(PRODUCT_GRID_GAP_PX).toBe(DEFAULT_GUTTER_PX);
  });

  it('uses the declared count before the first measurement lands', () => {
    // First paint must not flash a single column.
    renderGrid(3);
    expect(resolvedColumns()).toBe(3);
  });

  it('reflows down to one column at the minimum box width', () => {
    renderGrid(PRODUCT_GRID_MAX_COLUMNS);
    emitWidth(PRODUCT_CARD_MIN_WIDTH_PX);
    expect(resolvedColumns()).toBe(1);
  });

  it('keeps the declared count at the default box width', () => {
    renderGrid(3);
    emitWidth(640);
    expect(resolvedColumns()).toBe(3);
  });

  it('reflows to six columns at the widest box width', () => {
    renderGrid(PRODUCT_GRID_MAX_COLUMNS);
    emitWidth(1280);
    expect(resolvedColumns()).toBe(PRODUCT_GRID_MAX_COLUMNS);
  });

  it('treats the measured width as a cap, never a floor', () => {
    // A very wide box must NOT inflate a 2-column design to 6 columns.
    renderGrid(2);
    emitWidth(4_000);
    expect(resolvedColumns()).toBe(2);
  });

  it('follows a later resize, which is what a breakpoint switch does', () => {
    renderGrid(PRODUCT_GRID_MAX_COLUMNS);
    emitWidth(1_280);
    expect(resolvedColumns()).toBe(6);

    emitWidth(220);
    expect(resolvedColumns()).toBe(1);

    emitWidth(1_280);
    expect(resolvedColumns()).toBe(6);
  });

  it('writes the resolved count into grid-template-columns', () => {
    renderGrid(PRODUCT_GRID_MAX_COLUMNS);
    // 200px: one card plus one gap is 128px, two is 256px, so this fits exactly
    // one column and the emitted template has to say so.
    emitWidth(200);
    const style = screen.getByTestId('product-grid').getAttribute('style') ?? '';
    expect(style).toContain('grid-template-columns: repeat(1, minmax(0, 1fr))');
  });

  it('disconnects its observer on unmount', () => {
    const { unmount } = renderGrid(3);
    const observer = observers[0]!;
    expect(observer.elements.size).toBe(1);
    unmount();
    expect(observer.disconnect).toHaveBeenCalled();
  });

  it('keeps the declared count when ResizeObserver is unavailable', () => {
    // Old browsers / a server-rendered pass. The hook must degrade to the
    // designer's intent rather than collapsing to one column.
    globalThis.ResizeObserver = undefined as unknown as typeof globalThis.ResizeObserver;
    renderGrid(4);
    expect(resolvedColumns()).toBe(4);
  });

  it('clamps an out-of-range declared count', () => {
    renderGrid(99);
    expect(Number(screen.getByTestId('product-grid').getAttribute('data-pb-requested-columns'))).toBe(
      PRODUCT_GRID_MAX_COLUMNS,
    );
  });
});