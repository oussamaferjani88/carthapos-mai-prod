import { describe, expect, it, vi, beforeAll, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import '@/i18n/config';

import { SalesContext, type SalesView } from '../salesData';
import { CartComptoir } from './CartComptoir';
import { CategoryBarComptoir } from './CategoryBarComptoir';
import { ProductGridComptoir } from './ProductGridComptoir';
import { initialsOf } from './initials';
import { createInitialDemoState } from '../../demo/demoState';
import { POS_BUILDER_NAMESPACE, registerBuilderI18n } from '../../i18n/register';
import i18next from 'i18next';

/** A till with ten families, 30 products and one line in the ticket. */
function view(overrides: Partial<SalesView> = {}): SalesView {
  const products = Array.from({ length: 30 }, (_, i) => ({
    id: `p${i}`, name: `Produit ${i}`, category: 'Cafés', emoji: '', priceCents: 250, stock: i === 1 ? 0 : 9, lowStockThreshold: 2,
  }));
  return {
    source: 'live',
    products,
    filteredProducts: products,
    categories: ['Tout', ...Array.from({ length: 9 }, (_, i) => `Famille ${i + 1}`)],
    selectedCategory: 'Tout',
    cart: [{ productId: 'p0', name: 'Produit 0', emoji: '', unitPriceCents: 250, quantity: 2 }],
    totals: { subtotalCents: 420, discountCents: 0, taxCents: 80, totalCents: 500 },
    table: createInitialDemoState('sales').table,
    discount: null,
    receiptOpen: false,
    lastReceipt: null,
    capabilities: { splitBill: false, sendToKitchen: false },
    dispatch: vi.fn(),
    ...overrides,
  } as unknown as SalesView;
}

beforeAll(async () => {
  registerBuilderI18n();
  await i18next.changeLanguage('fr');
  expect(i18next.exists('widgets.variants.comptoirCash', { ns: POS_BUILDER_NAMESPACE })).toBe(true);
});
afterEach(cleanup);

describe('the Comptoir till blocks', () => {
  it('lists EVERY family, past the maxItems hint, and opens the one tapped', () => {
    const sales = view();
    render(<SalesContext.Provider value={sales}><CategoryBarComptoir maxItems={6} showGlyphs={false} {...({} as object)} /></SalesContext.Provider>);
    expect(screen.getAllByRole('button')).toHaveLength(10);
    fireEvent.click(screen.getByTestId('category-pill-Famille 9'));
    expect(sales.dispatch).toHaveBeenCalledWith({ type: 'catalog/setCategory', category: 'Famille 9' });
  });

  it('lists every product, shows how many are in the ticket, and refuses one out of stock', () => {
    const sales = view();
    render(<SalesContext.Provider value={sales}><ProductGridComptoir columns={4} showPrices showGlyphs={false} showOutOfStock currency="TND" currencyPosition="after" /></SalesContext.Provider>);
    expect(screen.getAllByTestId(/^product-card-/)).toHaveLength(30);
    expect(screen.getByTestId('product-in-cart-p0').textContent).toBe('2');
    expect(screen.getByTestId('product-card-p1')).toBeDisabled();
    fireEvent.click(screen.getByTestId('product-card-p29'));
    expect(sales.dispatch).toHaveBeenCalledWith({ type: 'cart/add', productId: 'p29' });
  });

  it('Espèces and Carte each pay at once with their own method; nothing to pay, nothing to press', () => {
    const sales = view();
    const ticket = (value: SalesView) => (
      <SalesContext.Provider value={value}>
        <CartComptoir showTotals showGlyphs={false} showEmptyState showAutoPrint={false} currency="TND" currencyPosition="after" />
      </SalesContext.Provider>
    );
    const { rerender } = render(ticket(sales));
    expect(screen.getByTestId('ticket-total').textContent).toBe('5.00 DT');
    fireEvent.click(screen.getByTestId('comptoir-pay-cash'));
    fireEvent.click(screen.getByTestId('comptoir-pay-card'));
    expect(vi.mocked(sales.dispatch).mock.calls.map(([action]) => (action as { method?: string }).method)).toEqual(['cash', 'card']);
    rerender(ticket(view({ cart: [] })));
    expect(screen.getByTestId('comptoir-pay-cash')).toBeDisabled();
    expect(screen.getByTestId('comptoir-pay-card')).toBeDisabled();
  });

  it('marks a product with its initials', () => {
    expect(['Café crème', 'Espresso', 'Jus d’orange', '7up', '!!'].map(initialsOf)).toEqual(['CC', 'ES', 'JD', '7U', '?']);
  });
});
