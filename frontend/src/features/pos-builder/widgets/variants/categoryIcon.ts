import {
  Baby, Beef, Beer, BookOpen, Cake, CakeSlice, Candy, Carrot, Cigarette, Coffee, Cookie, Croissant, CupSoda, Droplets, Fish, Flower2, Gem,
  Gift, GlassWater, Hand, IceCreamCone, LayoutGrid, Martini, Milk, Package, PencilLine, Pill, Pizza, Salad, Sandwich, Scissors, Shirt,
  ShoppingBag, ShoppingBasket, Smartphone, Soup, Sparkles, Stethoscope, Tag, Utensils, Wheat, Wine, type LucideIcon,
} from 'lucide-react';

/** Recognised by the words shops really use (French first), accents and case ignored. */
const RULES: readonly (readonly [RegExp, LucideIcon])[] = [
  [/^(tout|tous|all)\b/, LayoutGrid],
  [/cafe|coffee|expresso|espresso|\bthes?\b|infusion|boissons? chaude|hot drink/, Coffee],
  [/biere|beer|pression/, Beer],
  [/\bvins?\b|wine|champagne/, Wine],
  [/cocktail|mocktail|alcool|spiritueux|aperitif/, Martini],
  [/\bjus\b|smoothie|juice|limonade/, GlassWater],
  [/boisson|soda|drink|soft|\beaux?\b/, CupSoda],
  [/viennois|croissant/, Croissant],
  [/papeter|stylo|cahier|scolaire|fourniture|stationer/, PencilLine],
  [/\blivres?\b|librair|roman|\bbd\b|manga|revue|magazine|journal|book/, BookOpen],
  [/pain|boulang|bread|bakery|farine|cereale/, Wheat],
  [/gateau|entremet|anniversaire/, Cake],
  [/patisser|tarte|pastr/, CakeSlice],
  [/glace|ice cream|sorbet/, IceCreamCone],
  [/biscuit|cookie|fruits? secs?/, Cookie],
  [/dessert|sucre|sweet/, CakeSlice],
  [/bonbon|confiserie|chocolat|candy/, Candy],
  [/sandwich|burger|panini|wrap|tacos|chapati|makloub/, Sandwich],
  [/pizza/, Pizza],
  [/salade|entree|starter/, Salad],
  [/soupe|soup|chorba/, Soup],
  [/poisson|fish|fruits de mer|seafood|sushi/, Fish],
  [/viande|grillade|meat|boucher|poulet/, Beef],
  [/legume|fruit|vegetable/, Carrot],
  [/lait|milk|fromage|cremerie|dairy/, Milk],
  [/plat|\bmains?\b|menu|petit.?dej|brunch|repas/, Utensils],
  [/tabac|cigar/, Cigarette],
  [/medic|pharma|pill|antibio|antalg|vitamin|complement/, Pill],
  [/soin.*(medic|infirm)|ordonnance|parapharm|materiel medical/, Stethoscope],
  [/bebe|baby|enfant/, Baby],
  [/coiff|coupe|cheveu|hair|barb/, Scissors],
  [/ongle|manucure|nail|massage/, Hand],
  [/parfum|fleur|flower/, Flower2],
  [/maquill|beaute|soin|visage|\bspa\b|beauty/, Sparkles],
  [/hygiene|savon|shampo|entretien|menage|clean/, Droplets],
  [/vetement|\bmode\b|textile|chauss|cloth/, Shirt],
  [/bijou|montre|jewel/, Gem],
  [/telephon|electron|phone|chargeur/, Smartphone],
  [/accessoire|\bsacs?\b|maroquin/, ShoppingBag],
  [/cadeau|gift/, Gift],
  [/epicer|alimentation|grocery|courses/, ShoppingBasket],
  [/divers|autre|other/, Package],
];

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The line icon of a product family, from its name; a tag when nothing matches. */
export function categoryIcon(category: string): LucideIcon {
  const name = fold(category);
  return RULES.find(([pattern]) => pattern.test(name))?.[1] ?? Tag;
}
