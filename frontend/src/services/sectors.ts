/**
 * Sector ids (MODULES_AUDIT.md item 5). THE canonical ids are the wizard's, from the
 * module catalogue (backend/config/moduleCatalog.json `sectors`): restaurant, fast-food, cafe,
 * bakery, retail, pharmacy, beauty. The editor's sector templates have their own ids
 * (frontend/src/features/pos-builder/templates/sectorTemplates.ts: restaurant, cafe,
 * retail, grocery, services, pharmacy); each canonical sector names the template it
 * opens (`editorTemplate`). Ids stored by older code are mapped, never rejected.
 */

export const SECTOR_IDS = ['restaurant', 'fast-food', 'cafe', 'bakery', 'retail', 'pharmacy', 'beauty'] as const;
export type SectorId = (typeof SECTOR_IDS)[number];

/** Canonical sector -> the editor template it opens (the catalogue's `editorTemplate`). */
export const EDITOR_TEMPLATE_BY_SECTOR: Readonly<Record<SectorId, string>> = {
  restaurant: 'restaurant',
  'fast-food': 'cafe',
  cafe: 'cafe',
  bakery: 'grocery',
  retail: 'retail',
  pharmacy: 'pharmacy',
  beauty: 'services',
};

/** Older stored ids -> canonical (the catalogue's `legacySectorIds`). */
export const LEGACY_SECTOR_IDS: Readonly<Record<string, SectorId>> = {
  grocery: 'bakery',
  services: 'beauty',
  boulangerie: 'bakery',
  fastfood: 'fast-food',
  salon: 'beauty',
  commerce: 'retail',
  boutique: 'retail',
};

/** Any stored sector value -> a canonical id, or null when unknown. */
export function normalizeSectorId(value: unknown): SectorId | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  if ((SECTOR_IDS as readonly string[]).includes(key)) return key as SectorId;
  return LEGACY_SECTOR_IDS[key] ?? null;
}

/**
 * The editor template for a sector: the sector row's own `editorTemplate` (from the API)
 * when present, else the catalogue mapping; `cafe` (the editor's default) otherwise.
 */
export function editorTemplateFor(sectorId: unknown, sectors: ReadonlyArray<{ id: string; editorTemplate?: string }> = []): string {
  const canonical = normalizeSectorId(sectorId);
  const row = sectors.find((s) => s.id === canonical || s.id === sectorId);
  return row?.editorTemplate ?? (canonical ? EDITOR_TEMPLATE_BY_SECTOR[canonical] : 'cafe');
}
