import '@/i18n/config';

import type { ComponentType } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { createInitialDemoState } from '../../demo/demoState';
import { registerBuilderI18n } from '../../i18n/register';
import { contrastRatio } from '../../utils/contrast';
import type { CartProps } from '../Cart';
import type { ProductGridProps } from '../ProductGrid';
import { demoSalesView, SalesContext, type SalesView } from '../salesData';
import { CartBill, CartDense, CartInk, CartLine } from './CartSkins';
import { CategoryBarCarte } from './CategoryBarCarte';
import { CategoryBarColumn } from './CategoryBarColumn';
import { CATEGORY_PALETTE, categoryColor } from './palette';
import { ProductGridButtons } from './ProductGridButtons';
import { ProductGridDense } from './ProductGridDense';
import { ProductGridGlow } from './ProductGridGlow';
import { ProductGridKeys } from './ProductGridKeys';
import { ProductGridMenu } from './ProductGridMenu';
import { ProductGridPhoto } from './ProductGridPhoto';
import { ProductGridTiles } from './ProductGridTiles';

beforeAll(() => registerBuilderI18n());
afterEach(cleanup);

const FAMILIES = Array.from({ length: 12 }, (_, index) => `Famille ${index + 1}`);
const PRODUCTS = Array.from({ length: 60 }, (_, index) => ({
  id: String(index + 1),
  name: `Produit ${index + 1}`,
  category: FAMILIES[index % FAMILIES.length]!,
  priceCents: 250,
  emoji: '',
  stock: index === 59 ? 0 : 99_999,
  lowStockThreshold: 1,
}));

function live(overrides: Partial<SalesView> = {}) {
  const dispatch = vi.fn();
  const base = demoSalesView(createInitialDemoState('sales'), dispatch);
  return { dispatch, view: { ...base, source: 'live', products: PRODUCTS, filteredProducts: PRODUCTS, categories: FAMILIES, cart: [], ...overrides } as SalesView };
}
const grid: ProductGridProps = { columns: 4, showPrices: true, showGlyphs: true, showOutOfStock: true, currency: 'TND', currencyPosition: 'after' };

describe.each([
  ['menu', ProductGridMenu],
  ['photo', ProductGridPhoto],
  ['dense', ProductGridDense],
  ['glow', ProductGridGlow],
  ['keys', ProductGridKeys],
  ['tiles', ProductGridTiles],
  ['buttons', ProductGridButtons],
] as ReadonlyArray<[string, ComponentType<ProductGridProps>]>)('product style %s', (variant, Grid) => {
  it('lists all sixty products, adds one to the ticket and refuses the one out of stock', () => {
    const { view, dispatch } = live();
    render(<SalesContext.Provider value={view}><Grid {...grid} /></SalesContext.Provider>);
    expect(screen.getByTestId('product-grid')).toHaveAttribute('data-pb-variant', variant);
    expect(screen.getAllByTestId(/^product-card-/)).toHaveLength(60);
    fireEvent.click(screen.getByTestId('product-card-42'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'cart/add', productId: '42' });
    fireEvent.click(screen.getByTestId('product-card-60'));
    expect(dispatch).toHaveBeenCalledTimes(1);
    // 99999 is "stock not counted", never a figure to show.
    expect(screen.getByTestId('product-grid').textContent).not.toContain('99999');
  });

  it('shows what is already in the ticket', () => {
    const { view } = live({ cart: [{ productId: '3', name: 'Produit 3', emoji: '', unitPriceCents: 250, quantity: 7 }] });
    render(<SalesContext.Provider value={view}><Grid {...grid} /></SalesContext.Provider>);
    expect(screen.getByTestId('product-in-cart-3').textContent).toContain('7');
  });
});

it('the photo style shows the shop\'s own picture, and an icon when there is none', () => {
  const { view } = live({ images: { 1: { src: 'data:image/png;base64,AAAA', fit: 'cover' } } });
  render(<SalesContext.Provider value={view}><ProductGridPhoto {...grid} /></SalesContext.Provider>);
  expect(screen.getByTestId('product-card-1').querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
  expect(screen.getByTestId('product-card-2').querySelector('img')).toBeNull();
  expect(screen.getByTestId('product-card-2').querySelector('svg')).not.toBeNull();
});

it.each([['column', CategoryBarColumn], ['carte', CategoryBarCarte]] as const)('family bar %s reaches every family', (_, Bar) => {
  const { view, dispatch } = live();
  render(<SalesContext.Provider value={view}><Bar showGlyphs maxItems={4} /></SalesContext.Provider>);
  for (const family of FAMILIES) expect(screen.getByTestId(`category-pill-${family}`)).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('category-pill-Famille 12'));
  expect(dispatch).toHaveBeenCalled();
});

it.each([['bill', CartBill], ['ink', CartInk], ['dense', CartDense], ['line', CartLine]] as ReadonlyArray<[string, ComponentType<CartProps>]>)(
  'ticket %s: line, quantity and payment all work',
  (skin, Ticket) => {
    const { view, dispatch } = live({ cart: [{ productId: '3', name: 'Produit 3', emoji: '', unitPriceCents: 250, quantity: 2 }] });
    const { container } = render(
      <SalesContext.Provider value={view}>
        <Ticket showTotals showGlyphs={false} showEmptyState showAutoPrint={false} currency="TND" currencyPosition="after" />
      </SalesContext.Provider>,
    );
    expect(container.querySelector(`[data-pb-variant="${skin}"]`)).not.toBeNull();
    expect(within(container).getByText('Produit 3')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('comptoir-pay-card'));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'pay/checkout', method: 'card' }));
  },
);

describe('the family colours', () => {
  it('carry white text (AA) and differ for neighbours in the shop\'s list', () => {
    for (const color of CATEGORY_PALETTE) expect([color, contrastRatio('#FFFFFF', color)! >= 4.5]).toEqual([color, true]);
    const first = FAMILIES.slice(0, CATEGORY_PALETTE.length).map((family) => categoryColor(family, ['Tout', ...FAMILIES]));
    expect(new Set(first).size).toBe(CATEGORY_PALETTE.length);
  });
});
