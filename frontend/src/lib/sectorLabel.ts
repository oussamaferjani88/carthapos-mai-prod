import catalog from "../../../backend/config/moduleCatalog.json";

type Names = { fr: string; en: string };
const names = new Map((catalog.sectors as { id: string; name: Names }[]).map((sector) => [sector.id, sector.name]));
const legacy = catalog.legacySectorIds as Record<string, string>;

/** A stored activity id (`fast-food`) as people say it. */
export const sectorLabel = (id: string | null | undefined, language = "fr"): string => {
  const name = names.get(id ?? "") ?? names.get(legacy[id ?? ""] ?? "");
  return name ? (language.startsWith("en") ? name.en : name.fr) : (id ?? "");
};
