import burger from '@/assets/samples/burger.webp';
import cafe from '@/assets/samples/cafe.webp';
import capp from '@/assets/samples/capp.webp';
import chapeau from '@/assets/samples/chapeau.webp';
import croissant from '@/assets/samples/croissant.webp';
import donuts from '@/assets/samples/donuts.webp';
import frites from '@/assets/samples/frites.webp';
import gateau from '@/assets/samples/gateau.webp';
import glace from '@/assets/samples/glace.webp';
import jean from '@/assets/samples/jean.webp';
import jus from '@/assets/samples/jus.webp';
import lunettes from '@/assets/samples/lunettes.webp';
import mojito from '@/assets/samples/mojito.webp';
import montre from '@/assets/samples/montre.webp';
import pizza from '@/assets/samples/pizza.webp';
import poisson from '@/assets/samples/poisson.webp';
import poulet from '@/assets/samples/poulet.webp';
import robe from '@/assets/samples/robe.webp';
import sac from '@/assets/samples/sac.webp';
import salade from '@/assets/samples/salade.webp';
import sandwich from '@/assets/samples/sandwich.webp';
import shoes from '@/assets/samples/shoes.webp';
import soupe from '@/assets/samples/soupe.webp';
import tee from '@/assets/samples/tee.webp';
import the from '@/assets/samples/the.webp';
import tiramisu from '@/assets/samples/tiramisu.webp';
import veste from '@/assets/samples/veste.webp';

/**
 * The editor's photos of its sample products (`scripts/home/samples.mjs`), by name. Provided by
 * `BuilderProvider`; the till has none of them. A product without a photo shows its plain tile,
 * as it will in a shop that has not photographed everything.
 */
export const SAMPLE_PHOTOS: Readonly<Record<string, string>> = {
  'Café Latte': cafe,
  Cappuccino: capp,
  "Jus d'Orange": jus,
  Croissant: croissant,
  'Croque-monsieur': sandwich,
  'Salade César': salade,
  'Café crème': cafe,
  'Thé glacé': the,
  'Citron menthe': mojito,
  "Jus d'orange": jus,
  'Soupe du jour': soupe,
  'Salade composée': salade,
  Frites: frites,
  'Burger classique': burger,
  'Pizza du chef': pizza,
  'Poulet grillé': poulet,
  'Saumon grillé': poisson,
  Tiramisu: tiramisu,
  'Gâteau au chocolat': gateau,
  'Glace deux boules': glace,
  "Robe d'été": robe,
  'T-shirt coton': tee,
  'Veste en cuir': veste,
  Jean: jean,
  Casquette: chapeau,
  'Chaussures en cuir': shoes,
  'Sac à main': sac,
  'Lunettes de soleil': lunettes,
  Montre: montre,
  Donuts: donuts,
  Café: cafe,
  'Jus de fruits': jus,
};
