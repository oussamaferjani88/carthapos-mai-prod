/**
 * How each model signs people in: the same three screens (who are you, password, first
 * account) in the character of the model the shop chose. No two models share a scene
 * (tests/unit/authStyles.test.js).
 *
 *   layout  where the shop's side is: start | end (half the screen), band (along the top),
 *           foot (along the bottom), center (all around a card), sheet (a printed menu),
 *           bare (no side at all: a line and the time)
 *   art     what is drawn there (components/AuthArt.jsx)
 *   tone    its colour: primary, ink (black), soft (the shop's colour, very pale), page
 *   people  how a colleague is shown: card, solid, row, tile, line, badge
 *   face    their initials: round, square, soft, ring
 *   time    how the clock is written: big, light, tag, small
 */
const AUTH_STYLES = Object.freeze({
  classique: { layout: 'start', art: 'waves', tone: 'primary', people: 'card', face: 'round', time: 'big' },
  mosaique: { layout: 'start', art: 'mosaic', tone: 'ink', people: 'solid', face: 'soft', time: 'tag' },
  vitrine: { layout: 'end', art: 'arches', tone: 'page', people: 'line', face: 'square', time: 'light' },
  rayon: { layout: 'band', art: 'barcode', tone: 'primary', people: 'row', face: 'soft', time: 'tag' },
  nocturne: { layout: 'center', art: 'posters', tone: 'page', people: 'solid', face: 'round', time: 'big' },
  rendezvous: { layout: 'end', art: 'petals', tone: 'soft', people: 'badge', face: 'round', time: 'light' },
  minute: { layout: 'foot', art: 'speed', tone: 'primary', people: 'card', face: 'soft', time: 'big' },
  initiales: { layout: 'start', art: 'initial', tone: 'primary', people: 'tile', face: 'square', time: 'small' },
  studio: { layout: 'center', art: 'grid', tone: 'page', people: 'row', face: 'soft', time: 'small' },
  officine: { layout: 'band', art: 'crosses', tone: 'soft', people: 'card', face: 'round', time: 'small' },
  comptoir: { layout: 'start', art: 'cups', tone: 'soft', people: 'badge', face: 'round', time: 'big' },
  bistrot: { layout: 'sheet', art: 'ornament', tone: 'primary', people: 'line', face: 'ring', time: 'small' },
  express: { layout: 'end', art: 'checker', tone: 'primary', people: 'tile', face: 'soft', time: 'tag' },
  galerie: { layout: 'center', art: 'frames', tone: 'soft', people: 'badge', face: 'ring', time: 'light' },
  nuit: { layout: 'end', art: 'lamps', tone: 'ink', people: 'card', face: 'ring', time: 'light' },
  tuiles: { layout: 'center', art: 'confetti', tone: 'primary', people: 'solid', face: 'round', time: 'tag' },
  service: { layout: 'foot', art: 'plates', tone: 'ink', people: 'tile', face: 'square', time: 'tag' },
  epure: { layout: 'bare', art: 'none', tone: 'page', people: 'line', face: 'ring', time: 'light' },
  analytique: { layout: 'band', art: 'curve', tone: 'ink', people: 'row', face: 'square', time: 'small' },
});

/** The style of the shop's model; a design without a known model signs in like Classique. */
export function authStyleOf(config) {
  const id = config?.layout?.document?.design?.id;
  return typeof id === 'string' && Object.hasOwn(AUTH_STYLES, id) ? AUTH_STYLES[id] : AUTH_STYLES.classique;
}

export { AUTH_STYLES };
