import { createContext, useContext } from 'react';

import {
  MOCK_CART,
  MOCK_CATEGORIES,
  MOCK_PRODUCTS,
  MOCK_RANKED_ITEMS,
  MOCK_STOCK_ROWS,
  type MockCartLine,
  type MockProduct,
  type MockRankedItem,
  type MockStockRow,
} from './mockData';

/**
 * Sample products that look like the shop's own: a bookshop designing its till should see
 * pens and books, not coffees. Only the words change (names, families, emoji): prices,
 * quantities and stock stay the fixed ones every sample total is computed from, but for the
 * few products whose own price is given here (a dress is not sold for the price of a coffee).
 *
 * Keyed by the editor template the business type opens. A café, and any unknown trade,
 * keeps the original samples. The till never uses them: it sells its real products.
 */
interface SampleFamily {
  readonly category: string;
  readonly glyph: string;
  /** A name, or a name with its own price in cents. */
  readonly names: readonly (string | readonly [string, number])[];
}

/** Eight products in the first family, four in each other: `p1` to `p20`, in order. */
const FAMILIES: Readonly<Record<string, readonly SampleFamily[]>> = {
  restaurant: [
    { category: 'Boissons', glyph: '🥤', names: ['Eau minérale', 'Citronnade', 'Café crème', 'Cappuccino', 'Thé glacé', 'Eau gazeuse', 'Citron menthe', "Jus d'orange"] },
    { category: 'Entrées', glyph: '🥗', names: ["Brik à l'œuf", 'Soupe du jour', 'Salade composée', 'Frites'] },
    { category: 'Plats', glyph: '🍲', names: ['Burger classique', ['Pizza du chef', 1450], ['Poulet grillé', 1690], ['Saumon grillé', 2800]] },
    { category: 'Desserts', glyph: '🍰', names: [['Tiramisu', 750], ['Gâteau au chocolat', 800], ['Crème brûlée', 700], 'Glace deux boules'] },
  ],
  retail: [
    { category: 'Vêtements', glyph: '👕', names: ['Chaussettes', ["Robe d'été", 8900], ['T-shirt coton', 2900], ['Veste en cuir', 18900], ['Jean', 6900], ['Bonnet', 1500], ['Casquette', 2500], ['Chaussures en cuir', 12000]] },
    { category: 'Accessoires', glyph: '🎒', names: [['Sac à main', 9500], ['Lunettes de soleil', 4500], ['Montre', 15900], 'Porte-clés'] },
    { category: 'Papeterie', glyph: '✏️', names: ['Cahier 96 pages', 'Stylos de couleur', 'Trousse', 'Carnet de poche'] },
    { category: 'Livres', glyph: '📚', names: ['Roman de poche', 'Bande dessinée', 'Conte pour enfants', 'Cahier de vacances'] },
  ],
  grocery: [
    { category: 'Boulangerie', glyph: '🥖', names: ['Baguette', 'Pain complet', 'Pain de campagne', 'Pain aux olives', 'Tabouna', 'Pain de mie', 'Focaccia', 'Pain burger'] },
    { category: 'Viennoiseries', glyph: '🥐', names: ['Croissant', 'Pain au chocolat', 'Chausson aux pommes', 'Donuts'] },
    { category: 'Gâteaux', glyph: '🎂', names: ['Millefeuille', 'Gâteau au chocolat', 'Tiramisu', 'Tarte au citron'] },
    { category: 'Boissons', glyph: '🥤', names: ['Café', 'Jus de fruits', 'Thé', 'Eau minérale'] },
  ],
  pharmacy: [
    { category: 'Médicaments', glyph: '💊', names: ['Paracétamol 500 mg', 'Sirop pour la toux', 'Spray nasal', 'Pastilles gorge', 'Antiacide', 'Ibuprofène 200 mg', 'Vitamine C', 'Sérum physiologique'] },
    { category: 'Hygiène', glyph: '🧼', names: ['Savon doux', 'Gel hydroalcoolique', 'Dentifrice', 'Shampooing doux'] },
    { category: 'Soins du visage', glyph: '🧴', names: ['Crème hydratante', 'Crème solaire', 'Eau micellaire', 'Baume à lèvres'] },
    { category: 'Bébé', glyph: '🍼', names: ['Lait infantile', 'Couches', 'Biberon', 'Lingettes'] },
  ],
  services: [
    { category: 'Coiffure', glyph: '✂️', names: ['Coupe homme', 'Brushing', 'Coupe femme', 'Coupe enfant', 'Barbe', 'Shampooing', 'Chignon', 'Frange'] },
    { category: 'Ongles', glyph: '💅', names: ['Pose de vernis', 'Manucure', 'Pédicure', 'Limage'] },
    { category: 'Soins du visage', glyph: '✨', names: ['Soin hydratant', 'Masque', 'Gommage', 'Modelage'] },
    { category: 'Produits beauté', glyph: '🧴', names: ['Huile capillaire', 'Crème mains', 'Laque', 'Peigne'] },
  ],
};

interface SampleWord {
  readonly name: string;
  readonly category: string;
  readonly glyph: string;
  readonly priceCents?: number;
}

const WORDS: Readonly<Record<string, ReadonlyMap<string, SampleWord>>> = Object.fromEntries(
  Object.entries(FAMILIES).map(([trade, families]) => [
    trade,
    new Map(
      families
        .flatMap((family) => family.names.map((entry): SampleWord => {
          const words = { category: family.category, glyph: family.glyph };
          return typeof entry === 'string' ? { name: entry, ...words } : { name: entry[0], priceCents: entry[1], ...words };
        }))
        .map((word, index) => [`p${index + 1}`, word] as const),
    ),
  ]),
);

/** The product each ranked row of the sample stands for. */
const RANKED_PRODUCTS = ['p1', 'p13', 'p8', 'p9', 'p20'];

export interface SampleShop {
  readonly products: readonly MockProduct[];
  readonly stockRows: readonly MockStockRow[];
  readonly cart: readonly MockCartLine[];
  readonly ranked: readonly MockRankedItem[];
  /** `label` is set when the family is the trade's own; otherwise `key` is translated. */
  readonly categories: readonly { readonly key: string; readonly glyph: string; readonly label?: string }[];
}

const CAFE: SampleShop = {
  products: MOCK_PRODUCTS,
  stockRows: MOCK_STOCK_ROWS,
  cart: MOCK_CART,
  ranked: MOCK_RANKED_ITEMS,
  categories: MOCK_CATEGORIES,
};

const SHOPS: Readonly<Record<string, SampleShop>> = Object.fromEntries(
  Object.entries(FAMILIES).map(([trade, families]) => {
    const words = WORDS[trade]!;
    return [
      trade,
      {
        products: MOCK_PRODUCTS.map((product) => {
          const { priceCents, ...word } = words.get(product.id)!;
          return { ...product, ...word, price: priceCents === undefined ? product.price : (priceCents / 100).toFixed(2) };
        }),
        stockRows: MOCK_STOCK_ROWS.map((row) => {
          const word = words.get(row.id)!;
          return { ...row, name: word.name, category: word.category };
        }),
        cart: MOCK_CART.map((line) => {
          const word = words.get(line.id)!;
          return { ...line, name: word.name, glyph: word.glyph };
        }),
        ranked: MOCK_RANKED_ITEMS.map((row, index) => ({ ...row, name: words.get(RANKED_PRODUCTS[index]!)!.name })),
        categories: MOCK_CATEGORIES.map((item, index) =>
          index === 0 ? item : { key: item.key, glyph: families[index - 1]!.glyph, label: families[index - 1]!.category },
        ),
      } satisfies SampleShop,
    ];
  }),
);

/** The trade being designed for; null outside the editor. */
export const TradeContext = createContext<string | null>(null);

export function sampleShop(trade: string | null): SampleShop {
  return (trade === null ? undefined : SHOPS[trade]) ?? CAFE;
}

export function useSampleShop(): SampleShop {
  return sampleShop(useContext(TradeContext));
}

/** The same words on the trial till's products (`demo/demoState.ts`). */
export function tradeWord(trade: string | null, productId: string): SampleWord | undefined {
  return trade === null ? undefined : WORDS[trade]?.get(productId);
}

/** The trial till's family bar, after « Tout ». */
export function tradeFamilies(trade: string | null): readonly string[] | undefined {
  return trade === null ? undefined : FAMILIES[trade]?.map((family) => family.category);
}
