/**
 * Feature flag for the visual POS builder.
 *
 * The builder replaces the legacy tab-based customizer at exactly two render
 * sites in `src/pages/pos/POSGeneratorPage.tsx`. Until Phase 8 the flag
 * defaults to OFF so no client ever sees a half-built builder; set
 * `VITE_POS_BUILDER_V1=false` to force the legacy customizer back on even after
 * the default flips.
 *
 * `import.meta.env` is read once at module load so the flag cannot change
 * mid-session.
 */

const RAW = import.meta.env.VITE_POS_BUILDER_V1;

/**
 * Parses a raw env string against an explicit allowlist.
 *
 * Fail-safe by design: only `true`, `1`, `yes` and `on` enable the builder.
 * Anything else — including an empty string, a typo like `ture`, or an absent
 * var — leaves it OFF, because the legacy customizer is a working screen and
 * the builder is not until Phase 8.
 */
export function parseBuilderFlag(raw: string | boolean | undefined): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on';
}

export const POS_BUILDER_V1 = parseBuilderFlag(RAW as string | undefined);