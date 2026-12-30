import type { Design } from './designTypes';

/**
 * The models that suit a trade best, first in the gallery. Keyed by the editor template the
 * business type opens (`tokens.locale.sector`). An unknown trade keeps the usual order.
 */
const ADVISED: Readonly<Record<string, readonly string[]>> = {
  restaurant: ['mosaique', 'minute', 'service'],
  cafe: ['nocturne', 'mosaique', 'comptoir'],
  grocery: ['rayon', 'initiales', 'galerie'],
  retail: ['vitrine', 'studio', 'initiales'],
  pharmacy: ['officine', 'rayon', 'analytique'],
  services: ['rendezvous', 'studio', 'galerie'],
};

export function isAdvised(design: Design, sector: string): boolean {
  return ADVISED[sector]?.includes(design.id) ?? false;
}

export function byTrade(designs: readonly Design[], sector: string): readonly Design[] {
  const order = ADVISED[sector] ?? [];
  const first = order.flatMap((id) => designs.filter((design) => design.id === id));
  return [...first, ...designs.filter((design) => !order.includes(design.id))];
}
