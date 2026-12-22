import { designTokensSchema, type DesignTokens } from '../contract/designTokens';
import { AA_CONTRAST, themeContrastChecks } from '../utils/contrast';

/**
 * Theme presets: twelve looks (the six sector looks plus six general-purpose
 * palettes) applied as partial token overrides.
 *
 * SCOPE. A preset names the VISUAL groups only (`color`, `shape`, `motion`,
 * `shell`, `typography`, `controls`). It never touches `business`, `locale`,
 * `receipt`, `feature` or `nav` layout flags — those are decisions, not look.
 *
 * APPLY. A preset is a PARTIAL per group, merged over the CURRENT tokens
 * (`applyPreset`), and the panel dispatches the whole thing with ONE gesture id
 * so the entire apply is a single undo step (see `store/reducer` `gestureOf`).
 * The merged result is schema-validated and every palette is AA-checked on the
 * four main pairs in `templates.test.ts`.
 *
 * DARK. These are LIGHT looks. When the Theme panel previews dark (a UI-only
 * `ui/setPreviewMode`), `widgets/tokens.ts` `withDarkPalette` overrides the
 * color group at render time; applying a preset still writes light tokens.
 *
 * Colour choices: primaries are deliberately darker than the default `#3B82F6`
 * so white on-primary text (LogoImage chip, HeaderBar identity chip, KPI
 * accents) clears AA normal text. Hexes were verified with
 * `utils/contrast.ts`; see the failures caught in `templates.test.ts`.
 */

export const THEME_PRESET_IDS = [
  'warm-cafe',
  'minimal-boutique',
  'modern-dark',
  'fresh-pharmacy',
  'vibrant-restaurant',
  'classic-bakery',
  'ocean-blue',
  'forest-green',
  'royal-plum',
  'sunset-orange',
  'mono-studio',
  'rose-boutique',
] as const;

export type ThemePresetId = (typeof THEME_PRESET_IDS)[number];

/** The groups a preset may name — the visual surface, never business/feature. */
export type ThemePresetGroup =
  | 'color'
  | 'shape'
  | 'motion'
  | 'shell'
  | 'typography'
  | 'controls';

export interface ThemePreset {
  readonly id: ThemePresetId;
  /** i18n suffix under `posBuilder.panels.theme.presets.<id>`. */
  readonly labelKey: string;
  readonly descriptionKey: string;
  /** Partial per-group overrides, merged over the current tokens on apply. */
  readonly overrides: {
    readonly [Group in ThemePresetGroup]?: Partial<DesignTokens[Group]>;
  };
}

const caf = (primary: string): DesignTokens['color'] => ({
  primary,
  secondary: '#B45309',
  accent: '#D97706',
  background: '#FDF6EC',
  text: '#29211B',
  muted: '#735E4D',
  cardBackground: '#FFFFFF',
  cardBorder: '#EADFD2',
});

/** A near-black look authored as the light palette (modern SaaS "dark" style). */
const dark = (): DesignTokens['color'] => ({
  primary: '#312E81',
  secondary: '#4F46E5',
  accent: '#22D3EE',
  background: '#0B0F19',
  text: '#F8FAFC',
  muted: '#94A3B8',
  cardBackground: '#111827',
  cardBorder: '#1E293B',
});

/** A light palette on a tinted background with white cards. */
const light = (
  primary: string,
  secondary: string,
  accent: string,
  background: string,
  text: string,
  muted: string,
  cardBorder: string,
): DesignTokens['color'] => ({
  primary,
  secondary,
  accent,
  background,
  text,
  muted,
  cardBackground: '#FFFFFF',
  cardBorder,
});

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'warm-cafe',
    labelKey: 'warmCafe',
    descriptionKey: 'warmCafeDesc',
    overrides: {
      color: caf('#7C2D12'),
      shape: { borderRadius: 'large' },
      motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Georgia' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'minimal-boutique',
    labelKey: 'minimalBoutique',
    descriptionKey: 'minimalBoutiqueDesc',
    overrides: {
      color: caf('#111827'),
      shape: { borderRadius: 'small' },
      motion: { shadows: false, shadowIntensity: 'none', animations: true, animationSpeed: 'fast' },
      shell: { compactMode: true },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'small' },
    },
  },
  {
    id: 'modern-dark',
    labelKey: 'modernDark',
    descriptionKey: 'modernDarkDesc',
    overrides: {
      color: dark(),
      shape: { borderRadius: 'full' },
      motion: { shadows: true, shadowIntensity: 'heavy', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: true },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'fresh-pharmacy',
    labelKey: 'freshPharmacy',
    descriptionKey: 'freshPharmacyDesc',
    overrides: {
      color: caf('#0F766E'),
      shape: { borderRadius: 'medium' },
      motion: { shadows: false, shadowIntensity: 'none', animations: false, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Helvetica' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'vibrant-restaurant',
    labelKey: 'vibrantRestaurant',
    descriptionKey: 'vibrantRestaurantDesc',
    overrides: {
      color: caf('#991B1B'),
      shape: { borderRadius: 'xl' },
      motion: { shadows: true, shadowIntensity: 'medium', animations: true, animationSpeed: 'fast' },
      shell: { compactMode: false },
      // Was 'Courier New': a typewriter face, so applying this look turned the whole
      // POS preview monospace. A bold restaurant look wants a clean sans.
      typography: { fontFamily: 'Helvetica' },
      controls: { buttonSize: 'large' },
    },
  },
  {
    id: 'classic-bakery',
    labelKey: 'classicBakery',
    descriptionKey: 'classicBakeryDesc',
    overrides: {
      color: caf('#92400E'),
      shape: { borderRadius: 'large' },
      motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'slow' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Georgia' },
      controls: { buttonSize: 'medium' },
    },
  },
  // The six general-purpose palettes below were measured with `utils/contrast.ts`
  // before landing: the weakest pair is white on the sunset primary at 5.18:1.
  {
    id: 'ocean-blue',
    labelKey: 'oceanBlue',
    descriptionKey: 'oceanBlueDesc',
    overrides: {
      color: light('#1D4ED8', '#0369A1', '#0EA5E9', '#F0F7FF', '#0F172A', '#475569', '#D6E4F5'),
      shape: { borderRadius: 'medium' },
      motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'forest-green',
    labelKey: 'forestGreen',
    descriptionKey: 'forestGreenDesc',
    overrides: {
      color: light('#166534', '#15803D', '#65A30D', '#F3F8F2', '#14231A', '#4B5E52', '#D8E6D6'),
      shape: { borderRadius: 'large' },
      motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'royal-plum',
    labelKey: 'royalPlum',
    descriptionKey: 'royalPlumDesc',
    overrides: {
      color: light('#6B21A8', '#7E22CE', '#C026D3', '#FAF5FF', '#1E1033', '#5B4A6E', '#E9DDF5'),
      shape: { borderRadius: 'xl' },
      motion: { shadows: true, shadowIntensity: 'medium', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'medium' },
    },
  },
  {
    id: 'sunset-orange',
    labelKey: 'sunsetOrange',
    descriptionKey: 'sunsetOrangeDesc',
    overrides: {
      color: light('#C2410C', '#9A3412', '#F59E0B', '#FFF7ED', '#2A1A0E', '#6B5443', '#F3DFCB'),
      shape: { borderRadius: 'large' },
      motion: { shadows: true, shadowIntensity: 'medium', animations: true, animationSpeed: 'fast' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'large' },
    },
  },
  {
    id: 'mono-studio',
    labelKey: 'monoStudio',
    descriptionKey: 'monoStudioDesc',
    overrides: {
      color: light('#18181B', '#3F3F46', '#71717A', '#FAFAFA', '#09090B', '#52525B', '#E4E4E7'),
      shape: { borderRadius: 'small' },
      motion: { shadows: false, shadowIntensity: 'none', animations: true, animationSpeed: 'fast' },
      shell: { compactMode: true },
      typography: { fontFamily: 'Inter' },
      controls: { buttonSize: 'small' },
    },
  },
  {
    id: 'rose-boutique',
    labelKey: 'roseBoutique',
    descriptionKey: 'roseBoutiqueDesc',
    overrides: {
      color: light('#BE123C', '#9F1239', '#FB7185', '#FFF5F7', '#2B0F17', '#6E4B55', '#F5D9E0'),
      shape: { borderRadius: 'full' },
      motion: { shadows: true, shadowIntensity: 'light', animations: true, animationSpeed: 'normal' },
      shell: { compactMode: false },
      typography: { fontFamily: 'Georgia' },
      controls: { buttonSize: 'medium' },
    },
  },
];

export const THEME_PRESET_BY_ID: Readonly<Record<ThemePresetId, ThemePreset>> =
  Object.fromEntries(THEME_PRESETS.map((preset) => [preset.id, preset])) as Record<
    ThemePresetId,
    ThemePreset
  >;

/**
 * Merges a preset over the current tokens, group by group. Groups the preset
 * does not name pass through untouched, so applying a look never resets the
 * client's currency, business details or layout flags.
 *
 * Written as six explicit cases (not an index-access loop) so TypeScript keeps
 * the key↔value correspondence and no cast is needed.
 */
export function applyPreset(
  tokens: DesignTokens,
  preset: ThemePreset,
): DesignTokens {
  const applied: DesignTokens = { ...tokens };
  const overrides = preset.overrides;
  if (overrides.color) applied.color = { ...tokens.color, ...overrides.color };
  if (overrides.shape) applied.shape = { ...tokens.shape, ...overrides.shape };
  if (overrides.motion) applied.motion = { ...tokens.motion, ...overrides.motion };
  if (overrides.shell) applied.shell = { ...tokens.shell, ...overrides.shell };
  if (overrides.typography)
    applied.typography = { ...tokens.typography, ...overrides.typography };
  if (overrides.controls)
    applied.controls = { ...tokens.controls, ...overrides.controls };
  return applied;
}

/**
 * The panel mints ONE gestureId per preset apply and dispatches every affected
 * group (the six candidates, whether or not the preset touches them) with it,
 * so the whole look lands as a single undoable entry. Returns the groups a
 * preset actually overrides, for that dispatch list.
 */
export function presetTargetGroups(preset: ThemePreset): readonly ThemePresetGroup[] {
  return (Object.keys(preset.overrides) as ThemePresetGroup[]).filter(
    (group) => preset.overrides[group],
  );
}

/**
 * A preset the schema rejects is a programming error, not a user problem:
 * validated eagerly here so the panel never awaits a zod failure mid-flight.
 */
export function assertPresetValid(tokens: DesignTokens): DesignTokens {
  const parsed = designTokensSchema.safeParse(tokens);
  if (!parsed.success) {
    throw new Error(`[pos-builder] preset produce invalid tokens: ${parsed.error.message}`);
  }
  return parsed.data;
}

/**
 * The four main-pair contrast check over a merged palette; the Theme panel
 * trusts presets to AA-pass, and `templates.test.ts` enforces it so a future
 * colour tweak cannot ship a preset that fails on-primary text.
 */
export function assertPresetContrast(tokens: DesignTokens): void {
  const failing = themeContrastChecks(tokens).filter((pair) => !pair.passes);
  if (failing.length > 0) {
    const details = failing
      .map(
        (pair) =>
          `${pair.id} ${pair.fg} on ${pair.bg} = ${pair.ratio.toFixed(2)} (< ${AA_CONTRAST})`,
      )
      .join('; ');
    throw new Error(`[pos-builder] preset fails AA contrast: ${details}`);
  }
}