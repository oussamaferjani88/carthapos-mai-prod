import { describe, expect, it } from 'vitest';

import { createInitialDemoState, demoReducer, selectCategories, selectFilteredProducts } from '../demo/demoState';
import { SECTOR_IDS } from '../templates/sectorTemplates';
import { categoryIcon } from './variants/categoryIcon';
import { Tag } from 'lucide-react';
import { sampleShop } from './tradeSamples';

describe('sample products of each trade', () => {
  it.each(SECTOR_IDS)('%s: every family of the trial till opens on its products', (trade) => {
    const state = createInitialDemoState('sales', [], trade);
    const [, ...families] = selectCategories(state);
    expect(families).toHaveLength(4);
    for (const category of families) {
      const shown = selectFilteredProducts(demoReducer(state, { type: 'catalog/setCategory', category }));
      expect(shown.length, category).toBeGreaterThan(0);
      expect(categoryIcon(category), category).not.toBe(Tag);
    }
    expect(new Set(state.products.map((product) => product.name)).size).toBe(state.products.length);
  });

  it('a bookshop sees no coffee, and keeps the same prices and stock', () => {
    const shop = sampleShop('retail');
    const cafe = sampleShop('cafe');
    const words = JSON.stringify([shop.products, shop.cart, shop.ranked, shop.stockRows]);
    expect(words).not.toMatch(/caf|croissant|thé/i);
    expect(shop.cart.map((line) => [line.price, line.quantity])).toEqual(cafe.cart.map((line) => [line.price, line.quantity]));
    expect(shop.stockRows.map((row) => row.stock)).toEqual(cafe.stockRows.map((row) => row.stock));
  });

  it('keeps the original samples without a trade', () => {
    expect(sampleShop(null)).toBe(sampleShop('cafe'));
  });
});
