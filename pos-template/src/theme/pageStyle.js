/**
 * The pages that are not made of blocks (Produits, Clients, Caisse, Rapports, Paramètres…) in
 * the character of the model the shop chose. What each model looks like is shared with the
 * editor: vendor/pos-ui/…/designs/pageStyles.ts (the choices) and page-styles.css (the drawing).
 * Set on <html>, so that windows opened over a page follow too.
 */
import { pageRadius, pageStyleAttributes, pageStyleOf } from '../vendor/pos-ui/features/pos-builder/designs/pageStyles';
import { VIVID_PALETTE } from '../vendor/pos-ui/features/pos-builder/widgets/variants/palette';
import { fontStackFor } from '../vendor/pos-ui/features/pos-builder/widgets/tokens';
import '../vendor/pos-ui/features/pos-builder/page-styles.css';
import '../vendor/pos-ui/features/pos-builder/fonts/fonts.css';

let current = null;

export function applyPageStyle(config, root = document.documentElement) {
  const design = config?.layout?.document;
  current = pageStyleOf(design);
  for (const [name, value] of Object.entries(pageStyleAttributes(current))) {
    if (value) root.setAttribute(name, value);
    else root.removeAttribute(name);
  }
  // The model's letters from the first screen on: signing in comes before the design's frame.
  const font = fontStackFor(design?.tokens?.typography?.fontFamily ?? 'Inter');
  root.style.setProperty('--font-family', font);
  if (root === document.documentElement) document.body.style.fontFamily = font;
  const radius = pageRadius(design);
  for (const name of ['--radius', '--pg-radius']) {
    if (radius === null) root.style.removeProperty(name);
    else root.style.setProperty(name, `${radius}px`);
  }
}

/** Produits opens on pictures or on a table, as the model wants. */
export const productsView = () => current?.view ?? 'cards';

/** The colour of a product's family: the same one as on the Stock page (ProductCards.tsx). */
export function familyTone(family, families) {
  const used = families.filter((entry) => entry.product_count > 0).map((entry) => entry.name).sort((a, b) => a.localeCompare(b));
  const index = used.indexOf(family);
  return VIVID_PALETTE[(index < 0 ? used.length : index) % VIVID_PALETTE.length];
}

/** Two letters standing for a product without a photo: « CC » for Café crème, « Ex » for Express. */
export function lettersOf(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? '').slice(0, 2);
}
