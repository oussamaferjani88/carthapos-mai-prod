import { ANALYTIQUE } from './analytique';
import { BISTROT } from './bistrot';
import { CLASSIQUE } from './classique';
import { COMPTOIR } from './comptoir';
import type { Design } from './designTypes';
import { EPURE } from './epure';
import { EXPRESS } from './express';
import { GALERIE } from './galerie';
import { NUIT } from './nuit';
import { SERVICE } from './service';
import { TUILES } from './tuiles';

/**
 * Every model, in gallery order (neighbours are deliberately far apart). A model is a
 * whole style: where things are, how products and ticket are drawn, the frame, the type
 * and a palette of its own. A theme afterwards recolours any of them.
 */
export const DESIGNS: readonly Design[] = [COMPTOIR, BISTROT, EXPRESS, GALERIE, NUIT, TUILES, SERVICE, EPURE, ANALYTIQUE, CLASSIQUE];

export function designById(id: string): Design | undefined {
  return DESIGNS.find((design) => design.id === id);
}
