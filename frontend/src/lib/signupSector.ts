import type { SectorId } from "@/services/sectors";

/** The activities offered at sign-up, and the generator's business type each one opens. */
export const SIGNUP_ACTIVITIES = [
  { id: "restaurant", sector: "restaurant" },
  { id: "fastFood", sector: "fast-food" },
  { id: "cafe", sector: "cafe" },
  { id: "bakery", sector: "bakery" },
  { id: "clothing", sector: "retail" },
  { id: "bookshop", sector: "retail" },
  { id: "supermarket", sector: "retail" },
  { id: "pharmacy", sector: "pharmacy" },
  { id: "beauty", sector: "beauty" },
  { id: "retail", sector: "retail" },
] as const satisfies ReadonlyArray<{ id: string; sector: SectorId }>;

const KEY = "signupSector";

/** Remembered in this browser, for that account only: it preselects the generator's first step. */
export function rememberSignupSector(email: string, activity: string): void {
  const sector = SIGNUP_ACTIVITIES.find((a) => a.id === activity)?.sector;
  try {
    if (sector) localStorage.setItem(KEY, JSON.stringify({ email: email.trim().toLowerCase(), sector }));
  } catch { /* storage refused: the owner chooses in the generator */ }
}

export function signupSectorOf(email: string | undefined | null): SectorId | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return saved && email && saved.email === email.trim().toLowerCase() ? saved.sector : null;
  } catch {
    return null;
  }
}
