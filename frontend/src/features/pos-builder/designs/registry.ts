import { ANALYTIQUE } from './analytique';
import { BISTROT } from './bistrot';
import { CLASSIQUE } from './classique';
import { COMPTOIR } from './comptoir';
import type { Design } from './designTypes';
import { EPURE } from './epure';
import { EXPRESS } from './express';
import { GALERIE } from './galerie';
import { INITIALES } from './initiales';
import { MINUTE } from './minute';
import { MOSAIQUE } from './mosaique';
import { NOCTURNE } from './nocturne';
import { NUIT } from './nuit';
import { OFFICINE } from './officine';
import { RAYON } from './rayon';
import { RENDEZVOUS } from './rendezvous';
import { SERVICE } from './service';
import { STUDIO } from './studio';
import { TUILES } from './tuiles';
import { VITRINE } from './vitrine';

/**
 * Every model, in gallery order (neighbours are deliberately far apart). A model is a
 * whole style: where things are, how products and ticket are drawn, the frame, the type
 * and a palette of its own. The nine bright ones (`bright.ts`) come first. A theme afterwards recolours any of them.
 */
export const DESIGNS: readonly Design[] = [
  MOSAIQUE, VITRINE, RAYON, NOCTURNE, RENDEZVOUS, MINUTE, INITIALES, STUDIO, OFFICINE,
  COMPTOIR, BISTROT, EXPRESS, GALERIE, NUIT, TUILES, SERVICE, EPURE, ANALYTIQUE, CLASSIQUE,
];

export function designById(id: string): Design | undefined {
  return DESIGNS.find((design) => design.id === id);
}
