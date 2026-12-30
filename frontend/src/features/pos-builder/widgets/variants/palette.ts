import { DEMO_CATEGORIES } from '../../demo/demoData';

/**
 * The product families' colours. One quiet, harmonised set (same depth, same warmth) so a
 * screen full of them still looks like one design. Fixed on purpose: a family keeps its
 * colour whatever the theme, so a cashier learns "terracotta = pastries". Every swatch
 * carries white text at AA (checked in variants.test).
 */
export const CATEGORY_PALETTE = [
  '#1F6F78',
  '#B4491F',
  '#3D7A3A',
  '#9B3B6A',
  '#5B4BB5',
  '#2563A8',
  '#8A6414',
  '#A83232',
] as const;

/**
 * The colour of a family: its place in the shop's own list when known (`categories`, the
 * first entry being « Tout »), so two families of one shop never share a colour before
 * the palette runs out; else its place in the demo's list; else a stable hash.
 */
export function categoryColor(category: string, categories?: readonly string[]): string {
  let index = categories ? categories.indexOf(category) - 1 : -1;
  if (index < 0) index = DEMO_CATEGORIES.filter((entry) => entry !== DEMO_CATEGORIES[0]).indexOf(category);
  if (index < 0) index = [...category].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  return CATEGORY_PALETTE[index % CATEGORY_PALETTE.length]!;
}

/** The same families, brighter: whole tiles of colour (Mosaïque, Initiales…). White text at AA too. */
export const VIVID_PALETTE = ['#0E7490', '#C8400C', '#15803D', '#A3278C', '#5B45C9', '#1459E8', '#92590A', '#B4203A'] as const;

/** The bright shade of a family's colour. */
export function vivid(color: string): string {
  const index = CATEGORY_PALETTE.findIndex((entry) => entry === color);
  return VIVID_PALETTE[index] ?? color;
}
