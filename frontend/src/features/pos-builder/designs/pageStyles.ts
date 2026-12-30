import type { DesignTokens } from '../contract/designTokens';

/**
 * How the pages that are not made of blocks (Produits, Clients, Caisse, Rapports, Paramètres…)
 * are drawn for each model, so that they continue its character and not only its colours.
 *
 * Each part has a few drawings; a model picks one of each and no two models pick the same set
 * (`pageStyles.test.ts`). The values become `data-pg-*` attributes on <html> in the till and on
 * the device frame in the editor; `page-styles.css` draws them on the parts marked `data-pg`.
 * A saved layout only keeps its model's id, so this also applies to designs already made. A
 * document without a known model keeps the plain pages.
 */
export interface PageStyle {
  /** The page's title and its actions. */
  readonly head: 'plain' | 'large' | 'light' | 'rule' | 'small' | 'ruled' | 'over' | 'center' | 'carte' | 'initial' | 'tag' | 'bar' | 'accent' | 'glow' | 'panel' | 'band-ink' | 'band-primary' | 'band-soft';
  /** The row of figures. */
  readonly stats: 'strip' | 'solid' | 'pastel' | 'figures' | 'figures-center' | 'edge' | 'chips' | 'dense' | 'ink' | 'big' | 'register' | 'dotted' | 'float' | 'glow' | 'block' | 'loud' | 'cells';
  readonly tabs: 'pills' | 'underline' | 'round' | 'blocks' | 'folder' | 'ink' | 'soft' | 'caps' | 'outline';
  /** Tables and lists. */
  readonly list: 'lines' | 'striped' | 'zebra' | 'inkhead' | 'softhead' | 'cards' | 'bare' | 'dotted' | 'edge';
  /** The other framed boxes. */
  readonly box: 'line' | 'shadow' | 'flat' | 'bare' | 'thick' | 'top' | 'paper' | 'glow';
  /** One product of the Produits page. */
  readonly product: 'top' | 'clean' | 'solid' | 'pastel' | 'photo' | 'framed' | 'cover' | 'poster' | 'glow' | 'letters' | 'keys' | 'press' | 'row' | 'carte';
  /** The Produits page opens on pictures or on a table (the owner can still switch). */
  readonly view: 'cards' | 'table';
  /** The sections of Paramètres. */
  readonly menu: 'grid' | 'rows' | 'solid' | 'pastel' | 'center' | 'ink' | 'bare' | 'flat' | 'press' | 'glow';
  readonly button: 'normal' | 'pill' | 'square' | 'flat' | 'line';
  readonly density: 'tight' | 'normal' | 'airy';
  /** The box that matters most on a page (what is in the drawer). */
  readonly hero: 'none' | 'primary' | 'ink' | 'soft';
  /** The floor of « Tables ». */
  readonly room: 'plain' | 'grid' | 'paper' | 'tint' | 'dots' | 'open' | 'boards';
  /** Corners in px, as long as the owner keeps the model's own corners. */
  readonly radius: number;
  readonly corners: DesignTokens['shape']['borderRadius'];
}

export const PAGE_STYLES = {
  classique: { head: 'plain', stats: 'strip', tabs: 'pills', list: 'lines', box: 'line', product: 'top', view: 'cards', menu: 'grid', button: 'normal', density: 'normal', hero: 'none', room: 'plain', radius: 12, corners: 'medium' },
  tuiles: { head: 'panel', stats: 'pastel', tabs: 'soft', list: 'cards', box: 'shadow', product: 'pastel', view: 'cards', menu: 'pastel', button: 'pill', density: 'normal', hero: 'soft', room: 'tint', radius: 20, corners: 'xl' },
  service: { head: 'bar', stats: 'ink', tabs: 'ink', list: 'inkhead', box: 'thick', product: 'keys', view: 'cards', menu: 'ink', button: 'square', density: 'normal', hero: 'ink', room: 'boards', radius: 8, corners: 'medium' },
  epure: { head: 'rule', stats: 'figures', tabs: 'underline', list: 'bare', box: 'bare', product: 'clean', view: 'table', menu: 'bare', button: 'line', density: 'airy', hero: 'none', room: 'open', radius: 4, corners: 'small' },
  analytique: { head: 'small', stats: 'dense', tabs: 'underline', list: 'zebra', box: 'top', product: 'row', view: 'table', menu: 'rows', button: 'normal', density: 'tight', hero: 'none', room: 'grid', radius: 5, corners: 'small' },
  comptoir: { head: 'large', stats: 'float', tabs: 'round', list: 'lines', box: 'line', product: 'clean', view: 'cards', menu: 'center', button: 'pill', density: 'normal', hero: 'soft', room: 'plain', radius: 16, corners: 'large' },
  bistrot: { head: 'carte', stats: 'dotted', tabs: 'caps', list: 'dotted', box: 'paper', product: 'carte', view: 'cards', menu: 'rows', button: 'line', density: 'normal', hero: 'none', room: 'paper', radius: 3, corners: 'small' },
  express: { head: 'tag', stats: 'big', tabs: 'blocks', list: 'cards', box: 'line', product: 'press', view: 'cards', menu: 'press', button: 'normal', density: 'airy', hero: 'primary', room: 'boards', radius: 10, corners: 'medium' },
  galerie: { head: 'light', stats: 'float', tabs: 'soft', list: 'cards', box: 'shadow', product: 'framed', view: 'cards', menu: 'center', button: 'pill', density: 'airy', hero: 'soft', room: 'tint', radius: 18, corners: 'large' },
  nuit: { head: 'glow', stats: 'glow', tabs: 'outline', list: 'lines', box: 'glow', product: 'glow', view: 'cards', menu: 'glow', button: 'pill', density: 'normal', hero: 'none', room: 'dots', radius: 16, corners: 'large' },
  mosaique: { head: 'large', stats: 'solid', tabs: 'blocks', list: 'edge', box: 'flat', product: 'solid', view: 'cards', menu: 'solid', button: 'flat', density: 'normal', hero: 'primary', room: 'grid', radius: 8, corners: 'large' },
  vitrine: { head: 'center', stats: 'figures-center', tabs: 'caps', list: 'bare', box: 'flat', product: 'photo', view: 'cards', menu: 'flat', button: 'square', density: 'airy', hero: 'none', room: 'open', radius: 0, corners: 'large' },
  rayon: { head: 'ruled', stats: 'register', tabs: 'folder', list: 'striped', box: 'top', product: 'row', view: 'table', menu: 'rows', button: 'normal', density: 'tight', hero: 'ink', room: 'grid', radius: 6, corners: 'large' },
  nocturne: { head: 'accent', stats: 'edge', tabs: 'soft', list: 'cards', box: 'flat', product: 'poster', view: 'cards', menu: 'solid', button: 'flat', density: 'normal', hero: 'primary', room: 'dots', radius: 14, corners: 'large' },
  rendezvous: { head: 'band-soft', stats: 'chips', tabs: 'round', list: 'softhead', box: 'line', product: 'row', view: 'cards', menu: 'rows', button: 'pill', density: 'airy', hero: 'soft', room: 'tint', radius: 18, corners: 'large' },
  minute: { head: 'band-ink', stats: 'loud', tabs: 'round', list: 'cards', box: 'shadow', product: 'cover', view: 'cards', menu: 'center', button: 'pill', density: 'airy', hero: 'ink', room: 'plain', radius: 18, corners: 'large' },
  initiales: { head: 'initial', stats: 'block', tabs: 'ink', list: 'zebra', box: 'thick', product: 'letters', view: 'cards', menu: 'solid', button: 'square', density: 'normal', hero: 'primary', room: 'boards', radius: 4, corners: 'large' },
  studio: { head: 'over', stats: 'cells', tabs: 'underline', list: 'bare', box: 'flat', product: 'photo', view: 'cards', menu: 'flat', button: 'flat', density: 'airy', hero: 'none', room: 'dots', radius: 10, corners: 'large' },
  officine: { head: 'band-primary', stats: 'chips', tabs: 'folder', list: 'softhead', box: 'top', product: 'row', view: 'table', menu: 'grid', button: 'normal', density: 'normal', hero: 'soft', room: 'plain', radius: 10, corners: 'large' },
} as const satisfies Record<string, PageStyle>;

/** Anything that carries a model's id: a layout document. */
interface Styled {
  readonly design?: { readonly id?: string };
  readonly tokens?: { readonly shape?: { readonly borderRadius?: string } };
}

export function pageStyleOf(document: Styled | null | undefined): PageStyle | null {
  const id = document?.design?.id;
  return id && Object.prototype.hasOwnProperty.call(PAGE_STYLES, id) ? PAGE_STYLES[id as keyof typeof PAGE_STYLES] : null;
}

const PARTS = ['head', 'stats', 'tabs', 'list', 'box', 'product', 'menu', 'button', 'density', 'hero', 'room'] as const;

/** The attributes `page-styles.css` reads; every part without a model, so that a change of model clears them. */
export function pageStyleAttributes(style: PageStyle | null): Record<string, string | undefined> {
  return Object.fromEntries([
    ['data-pg-model', style ? 'true' : undefined],
    ...PARTS.map((part) => [`data-pg-${part}`, style?.[part]]),
  ]);
}

const CORNERS: Record<string, number> = { none: 0, small: 4, medium: 8, large: 12, xl: 18, full: 24 };

/** The pages' corners in px: the model's, or the owner's when they changed them. */
export function pageRadius(document: Styled | null | undefined): number | null {
  const style = pageStyleOf(document);
  if (!style) return null;
  const chosen = document?.tokens?.shape?.borderRadius;
  return chosen && chosen !== style.corners ? CORNERS[chosen] ?? style.radius : style.radius;
}
