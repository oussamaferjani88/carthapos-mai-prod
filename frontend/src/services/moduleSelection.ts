/**
 * Step 2 of the POS generator: the module selection, as pure functions over the module
 * rows the API returns (GET /api/modules/by-category, MODULES_AUDIT.md items 2 and 3).
 *
 * THE KEY. A selection is a list of database row ids (`row.id`, a cuid): that is what
 * the grid ticks and what the licence request sends. Sector presets and stored projects
 * name modules by catalogue id (`row.name`, e.g. `kitchen`) or by an old name; every
 * entry is resolved to its row id here, so ticks, counts, the editor's enabled modules
 * and the licence all agree.
 *
 * The catalogue (backend/config/moduleCatalog.json) sends, per row: `mandatory`,
 * `availability` (only `real` can be sold), `dependencies` (catalogue ids). A row
 * without them (an older backend) is treated as available, with the mandatory set below.
 */

export interface ModuleRow {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  mandatory?: boolean;
  availability?: 'real' | 'demo' | 'unavailable';
  dependencies?: string[];
}

export type ModulesByCategory = Record<string, ModuleRow[]>;

/** The catalogue's mandatory set, for rows that do not carry the flag. */
export const FALLBACK_MANDATORY = ['pos-core', 'inventory', 'reports', 'user-management'];

/** Old stored names -> catalogue id (the catalogue's `legacyModuleNames`). */
export const LEGACY_MODULE_NAMES: Readonly<Record<string, string>> = {
  'loyalty-program': 'loyalty',
  'kitchen-printer': 'kitchen',
  'table-management': 'tables',
  customers: 'customer-management',
  menu: 'menu-management',
  gift_cards: 'gift-cards',
  products: 'inventory',
  sales: 'pos-core',
  caisse: 'pos-core',
  pos: 'pos-core',
  users: 'user-management',
};

export const flattenModules = (byCategory: ModulesByCategory | null | undefined): ModuleRow[] =>
  Object.values(byCategory && typeof byCategory === 'object' ? byCategory : {}).flat().filter(Boolean);

export const isRequiredRow = (row: ModuleRow | undefined): boolean =>
  Boolean(row && (row.mandatory ?? FALLBACK_MANDATORY.includes(row.name)));

/** Only a module with a real page behind it can be selected (owner decision b). */
export const isAvailableRow = (row: ModuleRow | undefined): boolean =>
  Boolean(row && (row.availability ?? 'real') === 'real');

/** Selectable by a click: available and not locked. */
export const isSelectableRow = (row: ModuleRow | undefined): boolean => isAvailableRow(row) && !isRequiredRow(row);

/** A row id, a catalogue id or an old name -> the row. */
export function findRow(rows: ModuleRow[], key: string): ModuleRow | undefined {
  return (
    rows.find((row) => row.id === key) ??
    rows.find((row) => row.name === key) ??
    rows.find((row) => row.name === LEGACY_MODULE_NAMES[key])
  );
}

const rowLabel = (row: ModuleRow | undefined, fallback: string) => row?.displayName || row?.name || fallback;

/** `ids` (row ids) plus every dependency, transitively. */
function withDependencies(rows: ModuleRow[], ids: string[]): string[] {
  const out = new Set<string>();
  const visit = (id: string) => {
    if (out.has(id)) return;
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    out.add(id);
    for (const dep of row.dependencies ?? []) {
      const target = findRow(rows, dep);
      if (target) visit(target.id);
    }
  };
  ids.forEach(visit);
  return [...out];
}

/** Row ids of the mandatory modules. */
export const requiredIds = (rows: ModuleRow[]): string[] => rows.filter(isRequiredRow).map((row) => row.id);

/**
 * Any stored selection (row ids, catalogue ids, old names, unknown values) -> a clean
 * selection: row ids only, in catalogue (row) order, the mandatory set and every
 * dependency included, unavailable modules dropped.
 */
export function normalizeSelection(selection: readonly string[], rows: ModuleRow[]): string[] {
  if (rows.length === 0) return [...selection];
  const picked = selection
    .map((key) => findRow(rows, key))
    .filter((row): row is ModuleRow => isAvailableRow(row))
    .map((row) => row.id);
  const ids = new Set(withDependencies(rows, [...requiredIds(rows), ...picked]));
  return rows.filter((row) => ids.has(row.id)).map((row) => row.id);
}

/** A sector's preselection as row ids (its `defaultModules` are catalogue ids). */
export function sectorPresetIds(sector: { defaultModules?: string[] } | null | undefined, rows: ModuleRow[]): string[] {
  return normalizeSelection(sector?.defaultModules ?? [], rows);
}

export interface ToggleResult {
  selection: string[];
  /** Why nothing changed, for the toast; absent when the toggle applied. */
  refusal?: string;
}

/**
 * Ticks or unticks one module. Ticking adds what it needs; unticking a module another
 * selected module needs is refused with the reason, as is anything mandatory or not
 * available yet.
 */
export function toggleModule(selection: readonly string[], id: string, rows: ModuleRow[]): ToggleResult {
  const row = rows.find((r) => r.id === id);
  const current = normalizeSelection(selection, rows);
  if (!row) return { selection: current };
  if (!isAvailableRow(row)) {
    return { selection: current, refusal: `« ${rowLabel(row, id)} » sera bientôt disponible : il ne peut pas encore être choisi.` };
  }
  if (!current.includes(id)) return { selection: normalizeSelection([...current, id], rows) };
  if (isRequiredRow(row)) {
    return { selection: current, refusal: `« ${rowLabel(row, id)} » est inclus dans toutes les caisses et ne peut pas être retiré.` };
  }
  const needing = rows.filter(
    (other) => current.includes(other.id) && (other.dependencies ?? []).some((dep) => findRow(rows, dep)?.id === id),
  );
  if (needing.length > 0) {
    const names = needing.map((other) => `« ${rowLabel(other, other.id)} »`).join(', ');
    return { selection: current, refusal: `« ${rowLabel(row, id)} » est nécessaire pour ${names} : retirez d'abord ${needing.length > 1 ? 'ces modules' : 'ce module'}.` };
  }
  return { selection: normalizeSelection(current.filter((x) => x !== id), rows) };
}

/** "Tout sélectionner" over `group`: only modules that can be selected (not locked, available). */
export function selectAllIn(selection: readonly string[], group: ModuleRow[], rows: ModuleRow[]): string[] {
  return normalizeSelection([...selection, ...group.filter(isSelectableRow).map((row) => row.id)], rows);
}

/**
 * "Tout désélectionner" over `group`: removes the selectable ones, except those still
 * needed by a selected module outside the group.
 */
export function deselectAllIn(selection: readonly string[], group: ModuleRow[], rows: ModuleRow[]): string[] {
  const removable = new Set(group.filter(isSelectableRow).map((row) => row.id));
  let next = normalizeSelection(selection, rows).filter((id) => !removable.has(id));
  next = normalizeSelection(next, rows); // dependencies of what stays come back
  return next;
}

/** Catalogue ids of a selection (what the generated POS and the editor gate on). */
export const selectionSlugs = (selection: readonly string[], rows: ModuleRow[]): string[] =>
  normalizeSelection(selection, rows)
    .map((id) => rows.find((row) => row.id === id)?.name)
    .filter((name): name is string => Boolean(name));

/** « N sur M sélectionnés »: selected modules over the modules that can be in a licence. */
export function selectionCount(selection: readonly string[], rows: ModuleRow[]): { selected: number; total: number; soon: number } {
  const available = rows.filter(isAvailableRow);
  const clean = new Set(normalizeSelection(selection, rows));
  return {
    selected: available.filter((row) => clean.has(row.id)).length,
    total: available.length,
    soon: rows.length - available.length,
  };
}
